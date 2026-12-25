package pgstore

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/lib/pq"

	"github.com/Stevens2606/classhub/content-service/internal/api"
)

const pqForeignKeyViolation = "23503"

func (s *Store) GetTryout(ctx context.Context, id int64) (api.Tryout, error) {
	var t api.Tryout
	err := s.db.QueryRowContext(ctx,
		`SELECT id, course_id, title, duration_minutes, question_count, max_attempts, pass_score FROM tryouts WHERE id = $1`, id).
		Scan(&t.ID, &t.CourseID, &t.Title, &t.DurationMinutes, &t.QuestionCount, &t.MaxAttempts, &t.PassScore)
	if errors.Is(err, sql.ErrNoRows) {
		return t, api.ErrNotFound
	}
	if err != nil {
		return t, fmt.Errorf("get tryout %d: %w", id, err)
	}
	return t, nil
}

func (s *Store) CreateQuestion(ctx context.Context, q *api.Question) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		if err := lockQuestionsForEdit(ctx, tx, q.TryoutID); err != nil {
			return err
		}
		return createQuestion(ctx, tx, q)
	})
}

// queryRower is satisfied by both *sql.DB and *sql.Tx.
type queryRower interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func createQuestion(ctx context.Context, db queryRower, q *api.Question) error {
	options, err := json.Marshal(q.Options)
	if err != nil {
		return fmt.Errorf("encode options: %w", err)
	}
	err = db.QueryRowContext(ctx,
		`INSERT INTO questions (tryout_id, body, options, correct_option, explanation, position)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		q.TryoutID, q.Body, options, q.CorrectOption, q.Explanation, q.Position).Scan(&q.ID)
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == pqForeignKeyViolation {
		return api.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("create question: %w", err)
	}
	return syncQuestionCount(ctx, db, q.TryoutID)
}

// StartAttempt runs in one transaction. The partial unique index uq_attempts_one_active is
// what really guarantees one active attempt: if two requests race, the second INSERT does
// nothing and that request returns the attempt the first one created.
func (s *Store) StartAttempt(ctx context.Context, tryoutID, userID int64, now time.Time) (int64, bool, error) {
	var id int64
	var resumed, limitReached bool
	err := s.withTx(ctx, func(tx *sql.Tx) error {
		// The share lock waits for a running question edit or tryout delete (they lock the row
		// FOR UPDATE) and keeps the tryout from being deleted until this attempt is committed.
		// The count is a separate statement so it sees what such an edit committed.
		// Serializes starts of the same user in the same tryout, so the attempt count below
		// cannot be read by two starts at once (one could insert after the other's attempt
		// was already submitted, which the unique index would no longer stop).
		if _, err := tx.ExecContext(ctx,
			`SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 0))`, tryoutID, userID); err != nil {
			return fmt.Errorf("lock user attempts: %w", err)
		}
		var duration, maxAttempts, questions, used int
		err := tx.QueryRowContext(ctx,
			`SELECT duration_minutes, max_attempts FROM tryouts WHERE id = $1 FOR SHARE`, tryoutID).Scan(&duration, &maxAttempts)
		if errors.Is(err, sql.ErrNoRows) {
			return api.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load tryout: %w", err)
		}
		if err := tx.QueryRowContext(ctx,
			`SELECT count(*) FROM questions WHERE tryout_id = $1`, tryoutID).Scan(&questions); err != nil {
			return fmt.Errorf("count questions: %w", err)
		}
		if questions == 0 {
			return api.ErrNoQuestions
		}

		active, found, err := activeAttempt(ctx, tx, tryoutID, userID)
		if err != nil {
			return err
		}
		if found {
			if api.CheckAnswerable(active, duration, now) == nil {
				id, resumed = active.ID, true
				return nil
			}
			// The old attempt ran out of time without a submit: grade what was answered.
			if err := gradeAndClose(ctx, tx, active, api.FinishTime(active, duration, now)); err != nil {
				return err
			}
		}

		// Counted after the advisory lock, in its own statement, so it includes what a
		// previous start of this user committed.
		if err := tx.QueryRowContext(ctx,
			`SELECT count(*) FROM attempts WHERE tryout_id = $1 AND user_id = $2`, tryoutID, userID).Scan(&used); err != nil {
			return fmt.Errorf("count attempts: %w", err)
		}
		if api.AttemptLimitReached(maxAttempts, used) {
			limitReached = true // commit, so an expired attempt closed above stays graded
			return nil
		}

		err = tx.QueryRowContext(ctx,
			`INSERT INTO attempts (tryout_id, user_id, started_at) VALUES ($1, $2, $3)
			 ON CONFLICT (tryout_id, user_id) WHERE submitted_at IS NULL DO NOTHING
			 RETURNING id`, tryoutID, userID, now).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			// A concurrent request created the active attempt first; return that one.
			active, found, err = activeAttempt(ctx, tx, tryoutID, userID)
			if err != nil {
				return err
			}
			if !found {
				return errors.New("active attempt vanished after insert conflict")
			}
			id, resumed = active.ID, true
			return nil
		}
		if err != nil {
			return fmt.Errorf("insert attempt: %w", err)
		}
		return nil
	})
	if err == nil && limitReached {
		return 0, false, api.ErrAttemptLimit
	}
	return id, resumed, err
}

func activeAttempt(ctx context.Context, tx *sql.Tx, tryoutID, userID int64) (api.Attempt, bool, error) {
	a := api.Attempt{TryoutID: tryoutID, UserID: userID}
	err := tx.QueryRowContext(ctx,
		`SELECT id, started_at FROM attempts
		 WHERE tryout_id = $1 AND user_id = $2 AND submitted_at IS NULL FOR UPDATE`,
		tryoutID, userID).Scan(&a.ID, &a.StartedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return a, false, nil
	}
	if err != nil {
		return a, false, fmt.Errorf("load active attempt: %w", err)
	}
	return a, true, nil
}

// lockAttempt loads an attempt with a row lock, so saving answers and submitting never interleave.
func lockAttempt(ctx context.Context, tx *sql.Tx, id int64) (api.Attempt, int, error) {
	var a api.Attempt
	var duration int
	var submittedAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT a.id, a.tryout_id, a.user_id, a.started_at, a.submitted_at, t.duration_minutes
		 FROM attempts a JOIN tryouts t ON t.id = a.tryout_id
		 WHERE a.id = $1 FOR UPDATE OF a`, id).
		Scan(&a.ID, &a.TryoutID, &a.UserID, &a.StartedAt, &submittedAt, &duration)
	if errors.Is(err, sql.ErrNoRows) {
		return a, 0, api.ErrNotFound
	}
	if err != nil {
		return a, 0, fmt.Errorf("lock attempt %d: %w", id, err)
	}
	if submittedAt.Valid {
		a.SubmittedAt = &submittedAt.Time
	}
	return a, duration, nil
}

func (s *Store) SaveAnswer(ctx context.Context, attemptID, questionID int64, option string, now time.Time) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		a, duration, err := lockAttempt(ctx, tx, attemptID)
		if err != nil {
			return err
		}
		if err := api.CheckAnswerable(a, duration, now); err != nil {
			return err
		}
		var optionCount int
		err = tx.QueryRowContext(ctx,
			`SELECT jsonb_array_length(options) FROM questions WHERE id = $1 AND tryout_id = $2`,
			questionID, a.TryoutID).Scan(&optionCount)
		if errors.Is(err, sql.ErrNoRows) {
			return api.ErrInvalidAnswer
		}
		if err != nil {
			return fmt.Errorf("load question: %w", err)
		}
		if idx, ok := api.OptionIndex(option); !ok || idx >= optionCount {
			return api.ErrInvalidAnswer
		}
		_, err = tx.ExecContext(ctx,
			`INSERT INTO attempt_answers (attempt_id, question_id, chosen_option) VALUES ($1, $2, $3)
			 ON CONFLICT (attempt_id, question_id) DO UPDATE SET chosen_option = EXCLUDED.chosen_option`,
			attemptID, questionID, option)
		if err != nil {
			return fmt.Errorf("save answer: %w", err)
		}
		return nil
	})
}

func (s *Store) SubmitAttempt(ctx context.Context, attemptID int64, now time.Time) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		a, duration, err := lockAttempt(ctx, tx, attemptID)
		if err != nil {
			return err
		}
		if a.SubmittedAt != nil {
			return nil // already graded: submitting again keeps the first result
		}
		return gradeAndClose(ctx, tx, a, api.FinishTime(a, duration, now))
	})
}

// gradeAndClose scores the attempt in Go (api.Grade) and records the result.
// The caller must hold the row lock on the attempt.
func gradeAndClose(ctx context.Context, tx *sql.Tx, a api.Attempt, finishedAt time.Time) error {
	questions, err := loadQuestions(ctx, tx, a.TryoutID)
	if err != nil {
		return err
	}
	answers, err := loadAnswers(ctx, tx, a.ID)
	if err != nil {
		return err
	}
	correct, score := api.Grade(questions, answers)
	_, err = tx.ExecContext(ctx,
		`UPDATE attempts SET submitted_at = $2, score = $3, correct_count = $4
		 WHERE id = $1 AND submitted_at IS NULL`, a.ID, finishedAt, score, correct)
	if err != nil {
		return fmt.Errorf("close attempt %d: %w", a.ID, err)
	}
	return nil
}

func (s *Store) GetAttempt(ctx context.Context, id int64) (api.AttemptDetail, error) {
	var d api.AttemptDetail
	var submittedAt sql.NullTime
	var score sql.NullInt64
	a, t := &d.Attempt, &d.Tryout
	err := s.db.QueryRowContext(ctx,
		`SELECT a.id, a.tryout_id, a.user_id, a.started_at, a.submitted_at, a.score, a.correct_count,
		        t.id, t.course_id, t.title, t.duration_minutes, t.question_count
		 FROM attempts a JOIN tryouts t ON t.id = a.tryout_id WHERE a.id = $1`, id).
		Scan(&a.ID, &a.TryoutID, &a.UserID, &a.StartedAt, &submittedAt, &score, &a.CorrectCount,
			&t.ID, &t.CourseID, &t.Title, &t.DurationMinutes, &t.QuestionCount)
	if errors.Is(err, sql.ErrNoRows) {
		return d, api.ErrNotFound
	}
	if err != nil {
		return d, fmt.Errorf("get attempt %d: %w", id, err)
	}
	if submittedAt.Valid {
		a.SubmittedAt = &submittedAt.Time
	}
	if score.Valid {
		v := int(score.Int64)
		a.Score = &v
	}
	if d.Questions, err = loadQuestions(ctx, s.db, a.TryoutID); err != nil {
		return d, err
	}
	if d.Answers, err = loadAnswers(ctx, s.db, a.ID); err != nil {
		return d, err
	}
	return d, nil
}

// querier is satisfied by both *sql.DB and *sql.Tx.
type querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

func loadQuestions(ctx context.Context, db querier, tryoutID int64) ([]api.Question, error) {
	rows, err := db.QueryContext(ctx,
		`SELECT id, tryout_id, body, options, correct_option, explanation, position
		 FROM questions WHERE tryout_id = $1 ORDER BY position, id`, tryoutID)
	if err != nil {
		return nil, fmt.Errorf("load questions: %w", err)
	}
	defer rows.Close()
	var out []api.Question
	for rows.Next() {
		var q api.Question
		var options []byte
		if err := rows.Scan(&q.ID, &q.TryoutID, &q.Body, &options, &q.CorrectOption, &q.Explanation, &q.Position); err != nil {
			return nil, fmt.Errorf("scan question: %w", err)
		}
		if err := json.Unmarshal(options, &q.Options); err != nil {
			return nil, fmt.Errorf("decode options of question %d: %w", q.ID, err)
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

func loadAnswers(ctx context.Context, db querier, attemptID int64) (map[int64]string, error) {
	rows, err := db.QueryContext(ctx,
		`SELECT question_id, chosen_option FROM attempt_answers WHERE attempt_id = $1`, attemptID)
	if err != nil {
		return nil, fmt.Errorf("load answers: %w", err)
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		var qid int64
		var opt string
		if err := rows.Scan(&qid, &opt); err != nil {
			return nil, fmt.Errorf("scan answer: %w", err)
		}
		out[qid] = opt
	}
	return out, rows.Err()
}

// Leaderboard keeps each user's best attempt (earliest one on a tie), then ranks those.
func (s *Store) CourseResults(ctx context.Context, courseID, userID int64) ([]api.TryoutResult, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT t.id, count(a.id), max(a.score),
		        coalesce(bool_or(a.submitted_at IS NULL AND a.started_at + t.duration_minutes * interval '1 minute' > now()), false)
		 FROM tryouts t LEFT JOIN attempts a ON a.tryout_id = t.id AND a.user_id = $2
		 WHERE t.course_id = $1
		 GROUP BY t.id ORDER BY t.id`, courseID, userID)
	if err != nil {
		return nil, fmt.Errorf("course results: %w", err)
	}
	defer rows.Close()
	var out []api.TryoutResult
	for rows.Next() {
		var r api.TryoutResult
		var best sql.NullInt64
		if err := rows.Scan(&r.TryoutID, &r.AttemptsUsed, &best, &r.Active); err != nil {
			return nil, fmt.Errorf("scan course results: %w", err)
		}
		if best.Valid {
			score := int(best.Int64)
			r.BestScore = &score
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) Leaderboard(ctx context.Context, tryoutID int64, limit int) ([]api.LeaderboardEntry, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT user_id, score, correct_count, submitted_at FROM (
			SELECT DISTINCT ON (user_id) user_id, score, correct_count, submitted_at
			FROM attempts WHERE tryout_id = $1 AND submitted_at IS NOT NULL
			ORDER BY user_id, score DESC, submitted_at ASC
		) best
		ORDER BY score DESC, submitted_at ASC, user_id
		LIMIT $2`, tryoutID, limit)
	if err != nil {
		return nil, fmt.Errorf("leaderboard: %w", err)
	}
	defer rows.Close()
	var out []api.LeaderboardEntry
	for rows.Next() {
		var e api.LeaderboardEntry
		if err := rows.Scan(&e.UserID, &e.Score, &e.CorrectCount, &e.SubmittedAt); err != nil {
			return nil, fmt.Errorf("scan leaderboard: %w", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) withTx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback() // the original error matters more than a failed rollback
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}
