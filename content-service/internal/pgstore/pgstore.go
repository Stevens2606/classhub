// Package pgstore is the PostgreSQL implementation of api.Store.
package pgstore

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	_ "github.com/lib/pq" // PostgreSQL driver

	"github.com/Stevens2606/classhub/content-service/internal/api"
)

// Store keeps materials and tryouts in the service's own database.
type Store struct {
	db *sql.DB
}

// Open prepares a connection pool. It does not connect yet; call WaitReady for that.
func Open(databaseURL string) (*Store, error) {
	db, err := sql.Open("postgres", databaseURL)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(30 * time.Minute)
	return &Store{db: db}, nil
}

// Close releases the connection pool.
func (s *Store) Close() error { return s.db.Close() }

// WaitReady retries until the database answers, so the service can start
// before PostgreSQL is fully up (for example under docker compose).
func (s *Store) WaitReady(ctx context.Context, attempts int, delay time.Duration) error {
	var err error
	for i := 0; i < attempts; i++ {
		if err = s.Ping(ctx); err == nil {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
	}
	return fmt.Errorf("database not ready after %d attempts: %w", attempts, err)
}

func (s *Store) Ping(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return s.db.PingContext(ctx)
}

// Migrate creates the tables if they do not exist yet.
func (s *Store) Migrate(ctx context.Context) error {
	const ddl = `
CREATE TABLE IF NOT EXISTS materials (
	id         BIGSERIAL PRIMARY KEY,
	course_id  BIGINT      NOT NULL,
	title      TEXT        NOT NULL,
	type       TEXT        NOT NULL,
	url        TEXT        NOT NULL,
	position   INT         NOT NULL DEFAULT 0,
	created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_materials_course ON materials (course_id, position);

CREATE TABLE IF NOT EXISTS tryouts (
	id               BIGSERIAL PRIMARY KEY,
	course_id        BIGINT      NOT NULL,
	title            TEXT        NOT NULL,
	duration_minutes INT         NOT NULL,
	question_count   INT         NOT NULL,
	created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tryouts_course ON tryouts (course_id);
-- 0 = no limit. Tryouts created before these settings existed keep no limit and pass at 70.
ALTER TABLE tryouts ADD COLUMN IF NOT EXISTS max_attempts INT NOT NULL DEFAULT 0 CHECK (max_attempts BETWEEN 0 AND 20);
ALTER TABLE tryouts ADD COLUMN IF NOT EXISTS pass_score INT NOT NULL DEFAULT 70 CHECK (pass_score BETWEEN 0 AND 100);

CREATE TABLE IF NOT EXISTS questions (
	id             BIGSERIAL PRIMARY KEY,
	tryout_id      BIGINT      NOT NULL REFERENCES tryouts (id) ON DELETE CASCADE,
	body           TEXT        NOT NULL,
	options        JSONB       NOT NULL CHECK (jsonb_typeof(options) = 'array'
	                                           AND jsonb_array_length(options) BETWEEN 4 AND 5),
	correct_option CHAR(1)     NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D', 'E')),
	explanation    TEXT        NOT NULL DEFAULT '',
	position       INT         NOT NULL DEFAULT 0,
	created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_questions_tryout ON questions (tryout_id, position);

CREATE TABLE IF NOT EXISTS attempts (
	id            BIGSERIAL PRIMARY KEY,
	tryout_id     BIGINT      NOT NULL REFERENCES tryouts (id) ON DELETE CASCADE,
	user_id       BIGINT      NOT NULL,
	started_at    TIMESTAMPTZ NOT NULL,
	submitted_at  TIMESTAMPTZ,
	score         INT         CHECK (score BETWEEN 0 AND 100),
	correct_count INT         NOT NULL DEFAULT 0,
	CHECK ((submitted_at IS NULL) = (score IS NULL))
);
-- At most one unsubmitted attempt per user and tryout, enforced by the database itself.
CREATE UNIQUE INDEX IF NOT EXISTS uq_attempts_one_active ON attempts (tryout_id, user_id) WHERE submitted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_attempts_leaderboard ON attempts (tryout_id, user_id, score DESC) WHERE submitted_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS attempt_answers (
	attempt_id    BIGINT  NOT NULL REFERENCES attempts (id) ON DELETE CASCADE,
	question_id   BIGINT  NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
	chosen_option CHAR(1) NOT NULL CHECK (chosen_option IN ('A', 'B', 'C', 'D', 'E')),
	PRIMARY KEY (attempt_id, question_id)
);
`
	if _, err := s.db.ExecContext(ctx, ddl); err != nil {
		return err
	}
	// Tryouts seeded by older versions claimed a question_count without having the questions.
	// The count now always follows the real questions, so correct any stale value once.
	_, err := s.db.ExecContext(ctx, `
UPDATE tryouts t SET question_count = q.n
FROM (SELECT t2.id, count(q2.id) AS n FROM tryouts t2 LEFT JOIN questions q2 ON q2.tryout_id = t2.id GROUP BY t2.id) q
WHERE q.id = t.id AND t.question_count <> q.n`)
	return err
}

// SeedIfEmpty inserts demo content for the two demo courses created by the main API's seeder,
// then the demo tryout with questions (also added to databases seeded by an older version).
func (s *Store) SeedIfEmpty(ctx context.Context) error {
	var n int
	if err := s.db.QueryRowContext(ctx, `SELECT count(*) FROM materials`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if err := s.seedMaterialsAndTryouts(ctx); err != nil {
			return err
		}
	}
	return s.seedDemoTryout(ctx)
}

func (s *Store) seedMaterialsAndTryouts(ctx context.Context) error {
	materials := []api.Material{
		{CourseID: 1, Title: "Algebra basics (PDF)", Type: "pdf", URL: "https://example.com/algebra-basics.pdf", Position: 1},
		{CourseID: 1, Title: "Linear equations walkthrough", Type: "video", URL: "https://example.com/linear-equations", Position: 2},
		{CourseID: 2, Title: "Newton's laws summary", Type: "article", URL: "https://example.com/newtons-laws", Position: 1},
	}
	for i := range materials {
		if err := s.CreateMaterial(ctx, &materials[i]); err != nil {
			return err
		}
	}
	tryouts := []api.Tryout{
		{CourseID: 1, Title: "Algebra tryout 1", DurationMinutes: 60, QuestionCount: 30, PassScore: 70},
		{CourseID: 2, Title: "Mechanics tryout 1", DurationMinutes: 90, QuestionCount: 40, PassScore: 70},
	}
	for i := range tryouts {
		if err := s.CreateTryout(ctx, &tryouts[i]); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) ListMaterials(ctx context.Context, courseID int64) ([]api.Material, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, course_id, title, type, url, position FROM materials WHERE course_id = $1 ORDER BY position, id`, courseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []api.Material
	for rows.Next() {
		var m api.Material
		if err := rows.Scan(&m.ID, &m.CourseID, &m.Title, &m.Type, &m.URL, &m.Position); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) CreateMaterial(ctx context.Context, m *api.Material) error {
	return s.db.QueryRowContext(ctx,
		`INSERT INTO materials (course_id, title, type, url, position) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		m.CourseID, m.Title, m.Type, m.URL, m.Position).Scan(&m.ID)
}

func (s *Store) ListTryouts(ctx context.Context, courseID int64) ([]api.Tryout, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, course_id, title, duration_minutes, question_count, max_attempts, pass_score
		 FROM tryouts WHERE course_id = $1 ORDER BY id`, courseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []api.Tryout
	for rows.Next() {
		var t api.Tryout
		if err := rows.Scan(&t.ID, &t.CourseID, &t.Title, &t.DurationMinutes, &t.QuestionCount, &t.MaxAttempts, &t.PassScore); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Store) CreateTryout(ctx context.Context, t *api.Tryout) error {
	return s.db.QueryRowContext(ctx,
		`INSERT INTO tryouts (course_id, title, duration_minutes, question_count, max_attempts, pass_score)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		t.CourseID, t.Title, t.DurationMinutes, t.QuestionCount, t.MaxAttempts, t.PassScore).Scan(&t.ID)
}
