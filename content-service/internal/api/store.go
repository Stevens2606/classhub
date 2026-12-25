package api

import (
	"context"
	"time"
)

// Store is the persistence contract used by the HTTP handlers.
// The PostgreSQL implementation lives in internal/pgstore; tests use an in-memory fake.
//
// The attempt methods enforce the tryout rules atomically (one active attempt per user,
// no answers after submit or after the deadline) and return the Err* values from attempt.go.
type Store interface {
	Ping(ctx context.Context) error
	ListMaterials(ctx context.Context, courseID int64) ([]Material, error)
	CreateMaterial(ctx context.Context, m *Material) error
	ListTryouts(ctx context.Context, courseID int64) ([]Tryout, error)
	CreateTryout(ctx context.Context, t *Tryout) error

	// GetTryout returns ErrNotFound if the tryout does not exist.
	GetTryout(ctx context.Context, id int64) (Tryout, error)
	// CreateQuestion returns ErrNotFound if q.TryoutID does not exist, and ErrQuestionsLocked
	// once the tryout has attempts (as does DeleteQuestion). Adding or deleting
	// questions keeps the tryout's question_count equal to the real number of questions.
	CreateQuestion(ctx context.Context, q *Question) error
	// StartAttempt returns the user's active attempt if there is one that is still running
	// (resumed is true), otherwise closes an expired one and creates a new attempt.
	// It returns ErrAttemptLimit when the tryout's max_attempts are used up; an expired
	// attempt closed on the way stays closed (graded) even then.
	StartAttempt(ctx context.Context, tryoutID, userID int64, now time.Time) (attemptID int64, resumed bool, err error)
	GetAttempt(ctx context.Context, id int64) (AttemptDetail, error)
	// SaveAnswer stores or replaces an answer. option is an upper case letter.
	SaveAnswer(ctx context.Context, attemptID, questionID int64, option string, now time.Time) error
	// SubmitAttempt grades and closes the attempt. Submitting again changes nothing.
	SubmitAttempt(ctx context.Context, attemptID int64, now time.Time) error
	// Leaderboard returns the best submitted score per user, highest first.
	Leaderboard(ctx context.Context, tryoutID int64, limit int) ([]LeaderboardEntry, error)
	// CourseResults returns, for every tryout of the course in id order, how many attempts
	// the user started and their best submitted score.
	CourseResults(ctx context.Context, courseID, userID int64) ([]TryoutResult, error)

	// Content management. Each method returns ErrNotFound when the row does not exist or
	// belongs to another course (materials, tryouts) or tryout (questions).
	UpdateMaterial(ctx context.Context, m *Material) error
	DeleteMaterial(ctx context.Context, id, courseID int64) error
	// UpdateTryout changes title, duration, max attempts and pass score, and fills
	// t.QuestionCount from the database.
	UpdateTryout(ctx context.Context, t *Tryout) error
	// DeleteTryout returns ErrTryoutHasAttempts when a student has already started it.
	DeleteTryout(ctx context.Context, id, courseID int64) error
	ListQuestions(ctx context.Context, tryoutID int64) ([]Question, error)
	// TryoutHasAttempts tells the editor whether the questions are locked.
	TryoutHasAttempts(ctx context.Context, tryoutID int64) (bool, error)
	// UpdateQuestion returns ErrAnswerKeyLocked when the tryout has attempts and the edit
	// changes more than the text and explanation (see OnlyTextChanged).
	UpdateQuestion(ctx context.Context, q *Question) error
	DeleteQuestion(ctx context.Context, tryoutID, id int64) error
	// DeleteCourseContent removes all materials and tryouts of a course in one transaction,
	// or nothing (ErrTryoutHasAttempts) if a student has started one of its tryouts.
	DeleteCourseContent(ctx context.Context, courseID int64) error
}
