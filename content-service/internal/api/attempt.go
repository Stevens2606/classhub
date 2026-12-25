package api

import (
	"errors"
	"math"
	"strings"
	"time"
)

// Errors returned by the store. The handlers turn them into HTTP status codes.
var (
	ErrNotFound         = errors.New("not found")
	ErrNoQuestions      = errors.New("tryout has no questions yet")
	ErrAttemptSubmitted = errors.New("attempt is already submitted")
	ErrAttemptExpired   = errors.New("time is up for this attempt")
	ErrInvalidAnswer    = errors.New("question is not part of this tryout or the option does not exist")
	// ErrTryoutHasAttempts protects students' results: a tryout someone has taken cannot be deleted.
	ErrTryoutHasAttempts = errors.New("tryout already has attempts and cannot be deleted")
	// ErrQuestionsLocked keeps scores comparable: once someone has started a tryout, its
	// questions and answer keys no longer change.
	ErrQuestionsLocked = errors.New("tryout already has attempts; its questions can no longer be changed")
	// ErrAnswerKeyLocked is returned when an edit of a taken tryout touches more than the text.
	ErrAnswerKeyLocked = errors.New("tryout already has attempts; only the question text and explanation can be changed")
	// ErrAttemptLimit is returned when a student has used every attempt the instructor allowed.
	ErrAttemptLimit = errors.New("no attempts left for this tryout")
)

// MaxAttemptsLimit is the highest per-student attempt limit an instructor can set.
const MaxAttemptsLimit = 20

// DefaultPassScore is used when a tryout is created or updated without a pass_score.
const DefaultPassScore = 70

// AttemptLimitReached says whether a student who has started used attempts may not start
// another one. maxAttempts 0 means no limit. A running attempt can always be resumed.
func AttemptLimitReached(maxAttempts, used int) bool {
	return maxAttempts > 0 && used >= maxAttempts
}

const (
	minOptions = 4
	maxOptions = 5
)

// Question is a multiple choice question with its answer key.
// It is never sent to a student as is: see publicQuestion and reviewQuestion in the handlers.
type Question struct {
	ID            int64    `json:"id"`
	TryoutID      int64    `json:"tryout_id"`
	Body          string   `json:"body"`
	Options       []string `json:"options"`
	CorrectOption string   `json:"correct_option"`
	Explanation   string   `json:"explanation"`
	Position      int      `json:"position"`
}

// OnlyTextChanged reports whether next differs from current at most in the question text and
// the explanation. Those may still be fixed after students took the tryout; the options, the
// answer key and the order may not, because they decide (and explain) past scores.
func OnlyTextChanged(current, next Question) bool {
	if current.CorrectOption != next.CorrectOption || current.Position != next.Position ||
		len(current.Options) != len(next.Options) {
		return false
	}
	for i := range current.Options {
		if current.Options[i] != next.Options[i] {
			return false
		}
	}
	return true
}

// Attempt is one student's run through a tryout.
type Attempt struct {
	ID           int64
	TryoutID     int64
	UserID       int64
	StartedAt    time.Time
	SubmittedAt  *time.Time
	Score        *int
	CorrectCount int
}

// AttemptDetail is everything needed to show an attempt: the attempt, its tryout,
// the questions (with answer keys) and the student's answers keyed by question id.
type AttemptDetail struct {
	Attempt   Attempt
	Tryout    Tryout
	Questions []Question
	Answers   map[int64]string
}

// LeaderboardEntry is the best submitted score of one user in a tryout.
type LeaderboardEntry struct {
	UserID       int64     `json:"user_id"`
	Score        int       `json:"score"`
	CorrectCount int       `json:"correct_count"`
	SubmittedAt  time.Time `json:"submitted_at"`
}

// OptionLetter turns an option index (0, 1, ...) into its letter (A, B, ...).
func OptionLetter(i int) string { return string(rune('A' + i)) }

// OptionIndex turns a letter into an option index. It accepts lower case.
func OptionIndex(letter string) (int, bool) {
	letter = strings.ToUpper(strings.TrimSpace(letter))
	if len(letter) != 1 || letter[0] < 'A' || letter[0] >= 'A'+maxOptions {
		return 0, false
	}
	return int(letter[0] - 'A'), true
}

// Deadline is the moment an attempt stops accepting answers.
func Deadline(startedAt time.Time, durationMinutes int) time.Time {
	return startedAt.Add(time.Duration(durationMinutes) * time.Minute)
}

// CheckAnswerable says whether an attempt may still receive answers at time now.
func CheckAnswerable(a Attempt, durationMinutes int, now time.Time) error {
	if a.SubmittedAt != nil {
		return ErrAttemptSubmitted
	}
	if !now.Before(Deadline(a.StartedAt, durationMinutes)) {
		return ErrAttemptExpired
	}
	return nil
}

// FinishTime is the submitted_at to record: a late submit counts as handed in at the deadline.
func FinishTime(a Attempt, durationMinutes int, now time.Time) time.Time {
	if deadline := Deadline(a.StartedAt, durationMinutes); now.After(deadline) {
		return deadline
	}
	return now
}

// Grade counts correct answers and scores them 0-100. Unanswered questions count as wrong.
func Grade(questions []Question, answers map[int64]string) (correct, score int) {
	if len(questions) == 0 {
		return 0, 0
	}
	for _, q := range questions {
		if chosen, ok := answers[q.ID]; ok && chosen == q.CorrectOption {
			correct++
		}
	}
	score = int(math.Round(float64(correct) * 100 / float64(len(questions))))
	return correct, score
}
