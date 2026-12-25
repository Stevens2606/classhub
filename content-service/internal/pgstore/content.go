package pgstore

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/Stevens2606/classhub/content-service/internal/api"
)

// Content management used by the admin and instructor panel of the main API.

// notFoundIfNoRows turns "nothing was updated or deleted" into api.ErrNotFound.
func notFoundIfNoRows(res sql.Result, err error, what string) error {
	if err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	if n == 0 {
		return api.ErrNotFound
	}
	return nil
}

func (s *Store) UpdateMaterial(ctx context.Context, m *api.Material) error {
	res, err := s.db.ExecContext(ctx,
		`UPDATE materials SET title = $3, type = $4, url = $5, position = $6 WHERE id = $1 AND course_id = $2`,
		m.ID, m.CourseID, m.Title, m.Type, m.URL, m.Position)
	return notFoundIfNoRows(res, err, "update material")
}

func (s *Store) DeleteMaterial(ctx context.Context, id, courseID int64) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM materials WHERE id = $1 AND course_id = $2`, id, courseID)
	return notFoundIfNoRows(res, err, "delete material")
}

func (s *Store) UpdateTryout(ctx context.Context, t *api.Tryout) error {
	err := s.db.QueryRowContext(ctx,
		`UPDATE tryouts SET title = $3, duration_minutes = $4, max_attempts = $5, pass_score = $6
		 WHERE id = $1 AND course_id = $2 RETURNING question_count`,
		t.ID, t.CourseID, t.Title, t.DurationMinutes, t.MaxAttempts, t.PassScore).Scan(&t.QuestionCount)
	if errors.Is(err, sql.ErrNoRows) {
		return api.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("update tryout %d: %w", t.ID, err)
	}
	return nil
}

// Locking rule for tryouts: writers (question edits, deletes) take the tryout row FOR UPDATE,
// StartAttempt takes it FOR SHARE. The lock is always its own statement and the check that
// follows is a second statement: in READ COMMITTED a statement that waited for a lock still
// reads its old snapshot, while the next statement sees what the other transaction committed.

// lockTryout locks the tryout row (optionally only within one course) for writing.
func lockTryout(ctx context.Context, tx *sql.Tx, id, courseID int64) error {
	query, args := `SELECT id FROM tryouts WHERE id = $1 FOR UPDATE`, []any{id}
	if courseID > 0 {
		query, args = `SELECT id FROM tryouts WHERE id = $1 AND course_id = $2 FOR UPDATE`, []any{id, courseID}
	}
	var got int64
	err := tx.QueryRowContext(ctx, query, args...).Scan(&got)
	if errors.Is(err, sql.ErrNoRows) {
		return api.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock tryout %d: %w", id, err)
	}
	return nil
}

func tryoutHasAttempts(ctx context.Context, tx *sql.Tx, id int64) (bool, error) {
	var has bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM attempts WHERE tryout_id = $1)`, id).Scan(&has); err != nil {
		return false, fmt.Errorf("check attempts of tryout %d: %w", id, err)
	}
	return has, nil
}

// lockQuestionsForEdit locks the tryout and refuses once a student has started it.
func lockQuestionsForEdit(ctx context.Context, tx *sql.Tx, tryoutID int64) error {
	if err := lockTryout(ctx, tx, tryoutID, 0); err != nil {
		return err
	}
	has, err := tryoutHasAttempts(ctx, tx, tryoutID)
	if err != nil {
		return err
	}
	if has {
		return api.ErrQuestionsLocked
	}
	return nil
}

func (s *Store) DeleteTryout(ctx context.Context, id, courseID int64) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		if err := lockTryout(ctx, tx, id, courseID); err != nil {
			return err
		}
		has, err := tryoutHasAttempts(ctx, tx, id)
		if err != nil {
			return err
		}
		if has {
			return api.ErrTryoutHasAttempts
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM tryouts WHERE id = $1`, id); err != nil {
			return fmt.Errorf("delete tryout %d: %w", id, err)
		}
		return nil
	})
}

func (s *Store) DeleteCourseContent(ctx context.Context, courseID int64) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		// Lock every tryout of the course (in id order, so two deletes cannot deadlock),
		// then check for attempts in a separate statement.
		rows, err := tx.QueryContext(ctx, `SELECT id FROM tryouts WHERE course_id = $1 ORDER BY id FOR UPDATE`, courseID)
		if err != nil {
			return fmt.Errorf("lock tryouts of course %d: %w", courseID, err)
		}
		if err := rows.Close(); err != nil {
			return fmt.Errorf("lock tryouts of course %d: %w", courseID, err)
		}
		var has bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM attempts a JOIN tryouts t ON t.id = a.tryout_id WHERE t.course_id = $1)`,
			courseID).Scan(&has); err != nil {
			return fmt.Errorf("check attempts of course %d: %w", courseID, err)
		}
		if has {
			return api.ErrTryoutHasAttempts
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM tryouts WHERE course_id = $1`, courseID); err != nil {
			return fmt.Errorf("delete tryouts of course %d: %w", courseID, err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM materials WHERE course_id = $1`, courseID); err != nil {
			return fmt.Errorf("delete materials of course %d: %w", courseID, err)
		}
		return nil
	})
}

func (s *Store) ListQuestions(ctx context.Context, tryoutID int64) ([]api.Question, error) {
	return loadQuestions(ctx, s.db, tryoutID)
}

func (s *Store) UpdateQuestion(ctx context.Context, q *api.Question) error {
	options, err := json.Marshal(q.Options)
	if err != nil {
		return fmt.Errorf("encode options: %w", err)
	}
	return s.withTx(ctx, func(tx *sql.Tx) error {
		if err := lockTryout(ctx, tx, q.TryoutID, 0); err != nil {
			return err
		}
		has, err := tryoutHasAttempts(ctx, tx, q.TryoutID)
		if err != nil {
			return err
		}
		if has {
			current, err := loadQuestion(ctx, tx, q.TryoutID, q.ID)
			if err != nil {
				return err
			}
			if !api.OnlyTextChanged(current, *q) {
				return api.ErrAnswerKeyLocked
			}
		}
		res, err := tx.ExecContext(ctx,
			`UPDATE questions SET body = $3, options = $4, correct_option = $5, explanation = $6, position = $7
			 WHERE id = $1 AND tryout_id = $2`,
			q.ID, q.TryoutID, q.Body, options, q.CorrectOption, q.Explanation, q.Position)
		return notFoundIfNoRows(res, err, "update question")
	})
}

func loadQuestion(ctx context.Context, tx *sql.Tx, tryoutID, id int64) (api.Question, error) {
	q := api.Question{ID: id, TryoutID: tryoutID}
	var options []byte
	err := tx.QueryRowContext(ctx,
		`SELECT body, options, correct_option, explanation, position FROM questions WHERE id = $1 AND tryout_id = $2`,
		id, tryoutID).Scan(&q.Body, &options, &q.CorrectOption, &q.Explanation, &q.Position)
	if errors.Is(err, sql.ErrNoRows) {
		return q, api.ErrNotFound
	}
	if err != nil {
		return q, fmt.Errorf("load question %d: %w", id, err)
	}
	if err := json.Unmarshal(options, &q.Options); err != nil {
		return q, fmt.Errorf("decode options of question %d: %w", id, err)
	}
	return q, nil
}

func (s *Store) TryoutHasAttempts(ctx context.Context, tryoutID int64) (bool, error) {
	var has bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM attempts WHERE tryout_id = $1)`, tryoutID).Scan(&has)
	if err != nil {
		return false, fmt.Errorf("check attempts of tryout %d: %w", tryoutID, err)
	}
	return has, nil
}

func (s *Store) DeleteQuestion(ctx context.Context, tryoutID, id int64) error {
	return s.withTx(ctx, func(tx *sql.Tx) error {
		if err := lockQuestionsForEdit(ctx, tx, tryoutID); err != nil {
			return err
		}
		res, err := tx.ExecContext(ctx, `DELETE FROM questions WHERE id = $1 AND tryout_id = $2`, id, tryoutID)
		if err := notFoundIfNoRows(res, err, "delete question"); err != nil {
			return err
		}
		return syncQuestionCount(ctx, tx, tryoutID)
	})
}

// syncQuestionCount keeps tryouts.question_count equal to the real number of questions.
// Callers hold the tryout row lock, so the count cannot miss a concurrent change.
func syncQuestionCount(ctx context.Context, db queryRower, tryoutID int64) error {
	var n int
	err := db.QueryRowContext(ctx,
		`UPDATE tryouts SET question_count = (SELECT count(*) FROM questions WHERE tryout_id = $1)
		 WHERE id = $1 RETURNING question_count`, tryoutID).Scan(&n)
	if err != nil {
		return fmt.Errorf("sync question count of tryout %d: %w", tryoutID, err)
	}
	return nil
}
