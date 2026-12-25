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
	// CreateQuestion returns ErrNotFound if q.TryoutID does not exist.
	CreateQuestion(ctx context.Context, q *Question) error
	// StartAttempt returns the user's active attempt if there is one that is still running
	// (resumed is true), otherwise closes an expired one and creates a new attempt.
	StartAttempt(ctx context.Context, tryoutID, userID int64, now time.Time) (attemptID int64, resumed bool, err error)
	GetAttempt(ctx context.Context, id int64) (AttemptDetail, error)
	// SaveAnswer stores or replaces an answer. option is an upper case letter.
	SaveAnswer(ctx context.Context, attemptID, questionID int64, option string, now time.Time) error
	// SubmitAttempt grades and closes the attempt. Submitting again changes nothing.
	SubmitAttempt(ctx context.Context, attemptID int64, now time.Time) error
	// Leaderboard returns the best submitted score per user, highest first.
	Leaderboard(ctx context.Context, tryoutID int64, limit int) ([]LeaderboardEntry, error)
}
