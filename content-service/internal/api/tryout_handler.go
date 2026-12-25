package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	leaderboardSize = 10
	maxBodyLength   = 5000
	maxOptionLength = 1000
)

// Attempt status values shown to clients.
const (
	statusInProgress = "in_progress"
	statusExpired    = "expired" // time is up but the attempt was not submitted yet
	statusSubmitted  = "submitted"
)

// publicQuestion is what a student sees while the attempt is running: no answer key.
type publicQuestion struct {
	ID           int64    `json:"id"`
	Body         string   `json:"body"`
	Options      []string `json:"options"`
	Position     int      `json:"position"`
	ChosenOption *string  `json:"chosen_option"`
}

// reviewQuestion is shown only after the attempt is submitted.
type reviewQuestion struct {
	publicQuestion
	CorrectOption string `json:"correct_option"`
	Explanation   string `json:"explanation"`
	IsCorrect     bool   `json:"is_correct"`
}

type attemptView struct {
	ID               int64      `json:"id"`
	TryoutID         int64      `json:"tryout_id"`
	CourseID         int64      `json:"course_id"`
	UserID           int64      `json:"user_id"`
	Title            string     `json:"title"`
	Status           string     `json:"status"`
	StartedAt        time.Time  `json:"started_at"`
	Deadline         time.Time  `json:"deadline"`
	RemainingSeconds int        `json:"remaining_seconds"`
	SubmittedAt      *time.Time `json:"submitted_at"`
	Score            *int       `json:"score"`
	CorrectCount     *int       `json:"correct_count"`
	TotalQuestions   int        `json:"total_questions"`
	Questions        any        `json:"questions"`
}

type leaderboardRow struct {
	Rank int `json:"rank"`
	LeaderboardEntry
}

func (h *Handler) getTryout(w http.ResponseWriter, r *http.Request) {
	id, ok := idFromPath(w, r)
	if !ok {
		return
	}
	t, err := h.store.GetTryout(r.Context(), id)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": t})
}

func (h *Handler) createQuestion(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	var in Question
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	in.TryoutID = tryoutID
	if msg := normalizeQuestion(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if err := h.store.CreateQuestion(r.Context(), &in); err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"data": in})
}

// normalizeQuestion trims the input and returns a validation message, or "" when it is valid.
func normalizeQuestion(q *Question) string {
	q.Body = strings.TrimSpace(q.Body)
	q.Explanation = strings.TrimSpace(q.Explanation)
	if q.Body == "" || len(q.Body) > maxBodyLength {
		return "body is required (max 5000 characters)"
	}
	if len(q.Options) < minOptions || len(q.Options) > maxOptions {
		return "options must have 4 or 5 choices"
	}
	for i, opt := range q.Options {
		q.Options[i] = strings.TrimSpace(opt)
		if q.Options[i] == "" || len(q.Options[i]) > maxOptionLength {
			return "every option must be non-empty (max 1000 characters)"
		}
	}
	idx, ok := OptionIndex(q.CorrectOption)
	if !ok || idx >= len(q.Options) {
		return "correct_option must be the letter of one of the options (A-" + OptionLetter(len(q.Options)-1) + ")"
	}
	q.CorrectOption = OptionLetter(idx)
	if len(q.Explanation) > maxBodyLength {
		return "explanation is too long (max 5000 characters)"
	}
	if q.Position < 0 {
		return "position must not be negative"
	}
	return ""
}

func (h *Handler) startAttempt(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	var in struct {
		UserID int64 `json:"user_id"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if in.UserID <= 0 {
		writeError(w, http.StatusUnprocessableEntity, "user_id must be a positive number")
		return
	}
	attemptID, resumed, err := h.store.StartAttempt(r.Context(), tryoutID, in.UserID, h.now())
	if err != nil {
		storeError(w, err)
		return
	}
	status := http.StatusCreated
	if resumed {
		status = http.StatusOK
	}
	h.writeAttempt(w, r, attemptID, status)
}

func (h *Handler) saveAnswer(w http.ResponseWriter, r *http.Request) {
	attemptID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	var in struct {
		QuestionID   int64  `json:"question_id"`
		ChosenOption string `json:"chosen_option"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	idx, valid := OptionIndex(in.ChosenOption)
	if in.QuestionID <= 0 || !valid {
		writeError(w, http.StatusUnprocessableEntity, "question_id and chosen_option (A-E) are required")
		return
	}
	option := OptionLetter(idx)
	if err := h.store.SaveAnswer(r.Context(), attemptID, in.QuestionID, option, h.now()); err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": map[string]any{
		"attempt_id": attemptID, "question_id": in.QuestionID, "chosen_option": option,
	}})
}

func (h *Handler) submitAttempt(w http.ResponseWriter, r *http.Request) {
	attemptID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	if err := h.store.SubmitAttempt(r.Context(), attemptID, h.now()); err != nil {
		storeError(w, err)
		return
	}
	h.writeAttempt(w, r, attemptID, http.StatusOK)
}

func (h *Handler) showAttempt(w http.ResponseWriter, r *http.Request) {
	attemptID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	h.writeAttempt(w, r, attemptID, http.StatusOK)
}

func (h *Handler) leaderboard(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	if _, err := h.store.GetTryout(r.Context(), tryoutID); err != nil {
		storeError(w, err)
		return
	}
	entries, err := h.store.Leaderboard(r.Context(), tryoutID, leaderboardSize)
	if err != nil {
		serverError(w, err)
		return
	}
	rows := make([]leaderboardRow, len(entries))
	for i, e := range entries {
		rows[i] = leaderboardRow{Rank: i + 1, LeaderboardEntry: e}
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": rows})
}

func (h *Handler) writeAttempt(w http.ResponseWriter, r *http.Request, attemptID int64, status int) {
	detail, err := h.store.GetAttempt(r.Context(), attemptID)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, status, map[string]any{"data": buildAttemptView(detail, h.now())})
}

// buildAttemptView is the only place that decides whether the answer key is shown:
// correct_option and explanation are included only once the attempt is submitted.
func buildAttemptView(d AttemptDetail, now time.Time) attemptView {
	a := d.Attempt
	deadline := Deadline(a.StartedAt, d.Tryout.DurationMinutes)
	v := attemptView{
		ID: a.ID, TryoutID: a.TryoutID, CourseID: d.Tryout.CourseID, UserID: a.UserID,
		Title: d.Tryout.Title, StartedAt: a.StartedAt, Deadline: deadline,
		SubmittedAt: a.SubmittedAt, TotalQuestions: len(d.Questions),
	}

	switch {
	case a.SubmittedAt != nil:
		v.Status = statusSubmitted
		correct := a.CorrectCount
		v.Score, v.CorrectCount = a.Score, &correct
		v.Questions = reviewQuestions(d)
		return v
	case now.Before(deadline):
		v.Status = statusInProgress
		v.RemainingSeconds = int(deadline.Sub(now).Seconds())
	default:
		v.Status = statusExpired
	}
	v.Questions = publicQuestions(d)
	return v
}

func publicQuestions(d AttemptDetail) []publicQuestion {
	out := make([]publicQuestion, len(d.Questions))
	for i, q := range d.Questions {
		out[i] = toPublic(q, d.Answers)
	}
	return out
}

func reviewQuestions(d AttemptDetail) []reviewQuestion {
	out := make([]reviewQuestion, len(d.Questions))
	for i, q := range d.Questions {
		p := toPublic(q, d.Answers)
		out[i] = reviewQuestion{
			publicQuestion: p,
			CorrectOption:  q.CorrectOption,
			Explanation:    q.Explanation,
			IsCorrect:      p.ChosenOption != nil && *p.ChosenOption == q.CorrectOption,
		}
	}
	return out
}

func toPublic(q Question, answers map[int64]string) publicQuestion {
	p := publicQuestion{ID: q.ID, Body: q.Body, Options: q.Options, Position: q.Position}
	if chosen, ok := answers[q.ID]; ok {
		p.ChosenOption = &chosen
	}
	return p
}

func idFromPath(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not found")
		return 0, false
	}
	return id, true
}

// storeError maps the store's domain errors to HTTP responses.
func storeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		writeError(w, http.StatusNotFound, "not found")
	case errors.Is(err, ErrNoQuestions), errors.Is(err, ErrInvalidAnswer):
		writeError(w, http.StatusUnprocessableEntity, err.Error())
	case errors.Is(err, ErrAttemptSubmitted), errors.Is(err, ErrAttemptExpired):
		writeError(w, http.StatusConflict, err.Error())
	default:
		serverError(w, err)
	}
}
