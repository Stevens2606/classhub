package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// fakeStore is an in-memory Store. Its attempt methods apply the same shared rules
// (CheckAnswerable, FinishTime, Grade) as the PostgreSQL store.
type fakeStore struct {
	materials []Material
	tryouts   []Tryout
	questions []Question
	attempts  []*Attempt
	answers   map[int64]map[int64]string
	pingErr   error
}

func (f *fakeStore) Ping(context.Context) error { return f.pingErr }

func (f *fakeStore) ListMaterials(_ context.Context, courseID int64) ([]Material, error) {
	var out []Material
	for _, m := range f.materials {
		if m.CourseID == courseID {
			out = append(out, m)
		}
	}
	return out, nil
}

func (f *fakeStore) CreateMaterial(_ context.Context, m *Material) error {
	m.ID = int64(len(f.materials) + 1)
	f.materials = append(f.materials, *m)
	return nil
}

func (f *fakeStore) ListTryouts(_ context.Context, courseID int64) ([]Tryout, error) {
	var out []Tryout
	for _, t := range f.tryouts {
		if t.CourseID == courseID {
			out = append(out, t)
		}
	}
	return out, nil
}

func (f *fakeStore) CreateTryout(_ context.Context, t *Tryout) error {
	t.ID = int64(len(f.tryouts) + 1)
	f.tryouts = append(f.tryouts, *t)
	return nil
}

const testKey = "secret-key"

func do(h http.Handler, method, path, body string, withKey bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if withKey {
		req.Header.Set("X-Internal-Key", testKey)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHealth(t *testing.T) {
	ok := New(&fakeStore{}, testKey)
	if rec := do(ok, "GET", "/healthz", "", false); rec.Code != http.StatusOK {
		t.Fatalf("healthz: got %d, want 200", rec.Code)
	}
	down := New(&fakeStore{pingErr: errors.New("db down")}, testKey)
	if rec := do(down, "GET", "/healthz", "", false); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("healthz with db down: got %d, want 503", rec.Code)
	}
}

func TestRequiresInternalKey(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	if rec := do(h, "GET", "/materials?course_id=1", "", false); rec.Code != http.StatusUnauthorized {
		t.Fatalf("without key: got %d, want 401", rec.Code)
	}
	// A server started without a key must reject everything instead of allowing everyone.
	open := New(&fakeStore{}, "")
	if rec := do(open, "GET", "/materials?course_id=1", "", true); rec.Code != http.StatusUnauthorized {
		t.Fatalf("empty server key: got %d, want 401", rec.Code)
	}
}

func TestListMaterialsValidation(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	for _, path := range []string{"/materials", "/materials?course_id=abc", "/materials?course_id=0"} {
		if rec := do(h, "GET", path, "", true); rec.Code != http.StatusBadRequest {
			t.Fatalf("%s: got %d, want 400", path, rec.Code)
		}
	}
}

func TestListMaterialsEmptyIsArray(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	rec := do(h, "GET", "/materials?course_id=9", "", true)
	if rec.Code != http.StatusOK {
		t.Fatalf("got %d, want 200", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"data":[]`) {
		t.Fatalf("expected empty array, got %s", rec.Body.String())
	}
}

func TestCreateAndListMaterial(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	body := `{"course_id":1,"title":"Intro","type":"pdf","url":"https://example.com/a.pdf","position":1}`
	if rec := do(h, "POST", "/materials", body, true); rec.Code != http.StatusCreated {
		t.Fatalf("create: got %d (%s), want 201", rec.Code, rec.Body.String())
	}
	rec := do(h, "GET", "/materials?course_id=1", "", true)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Intro") {
		t.Fatalf("list: got %d %s", rec.Code, rec.Body.String())
	}
}

func TestCreateMaterialRejectsBadInput(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	cases := map[string]string{
		"missing title": `{"course_id":1,"title":" ","type":"pdf","url":"https://x.io"}`,
		"bad type":      `{"course_id":1,"title":"A","type":"exe","url":"https://x.io"}`,
		"bad url":       `{"course_id":1,"title":"A","type":"pdf","url":"ftp://x.io"}`,
		"bad course":    `{"course_id":0,"title":"A","type":"pdf","url":"https://x.io"}`,
	}
	for name, body := range cases {
		if rec := do(h, "POST", "/materials", body, true); rec.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s: got %d, want 422", name, rec.Code)
		}
	}
	if rec := do(h, "POST", "/materials", `{"unknown":1}`, true); rec.Code != http.StatusBadRequest {
		t.Errorf("unknown field: got %d, want 400", rec.Code)
	}
}

func TestCreateAndListTryout(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	body := `{"course_id":2,"title":"Midterm","duration_minutes":90,"question_count":40}`
	if rec := do(h, "POST", "/tryouts", body, true); rec.Code != http.StatusCreated {
		t.Fatalf("create: got %d (%s), want 201", rec.Code, rec.Body.String())
	}
	rec := do(h, "GET", "/tryouts?course_id=2", "", true)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Midterm") {
		t.Fatalf("list: got %d %s", rec.Code, rec.Body.String())
	}
	bad := `{"course_id":2,"title":"X","duration_minutes":0,"question_count":10}`
	if rec := do(h, "POST", "/tryouts", bad, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("bad duration: got %d, want 422", rec.Code)
	}
}

func (f *fakeStore) GetTryout(_ context.Context, id int64) (Tryout, error) {
	for _, t := range f.tryouts {
		if t.ID == id {
			return t, nil
		}
	}
	return Tryout{}, ErrNotFound
}

func (f *fakeStore) hasAttempts(tryoutID int64) bool {
	for _, a := range f.attempts {
		if a.TryoutID == tryoutID {
			return true
		}
	}
	return false
}

func (f *fakeStore) CreateQuestion(ctx context.Context, q *Question) error {
	if _, err := f.GetTryout(ctx, q.TryoutID); err != nil {
		return err
	}
	if f.hasAttempts(q.TryoutID) {
		return ErrQuestionsLocked
	}
	q.ID = int64(len(f.questions) + 1)
	f.questions = append(f.questions, *q)
	f.syncCount(q.TryoutID)
	return nil
}

func (f *fakeStore) syncCount(tryoutID int64) {
	for i := range f.tryouts {
		if f.tryouts[i].ID == tryoutID {
			f.tryouts[i].QuestionCount = len(f.tryoutQuestions(tryoutID))
		}
	}
}

func (f *fakeStore) UpdateMaterial(_ context.Context, m *Material) error {
	for i := range f.materials {
		if f.materials[i].ID == m.ID && f.materials[i].CourseID == m.CourseID {
			f.materials[i] = *m
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) DeleteMaterial(_ context.Context, id, courseID int64) error {
	for i, m := range f.materials {
		if m.ID == id && m.CourseID == courseID {
			f.materials = append(f.materials[:i], f.materials[i+1:]...)
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) UpdateTryout(_ context.Context, t *Tryout) error {
	for i := range f.tryouts {
		if f.tryouts[i].ID == t.ID && f.tryouts[i].CourseID == t.CourseID {
			f.tryouts[i].Title, f.tryouts[i].DurationMinutes = t.Title, t.DurationMinutes
			f.tryouts[i].MaxAttempts, f.tryouts[i].PassScore = t.MaxAttempts, t.PassScore
			t.QuestionCount = f.tryouts[i].QuestionCount
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) DeleteTryout(_ context.Context, id, courseID int64) error {
	for i, t := range f.tryouts {
		if t.ID != id || t.CourseID != courseID {
			continue
		}
		for _, a := range f.attempts {
			if a.TryoutID == id {
				return ErrTryoutHasAttempts
			}
		}
		f.tryouts = append(f.tryouts[:i], f.tryouts[i+1:]...)
		return nil
	}
	return ErrNotFound
}

func (f *fakeStore) DeleteCourseContent(_ context.Context, courseID int64) error {
	var keepTryouts []Tryout
	for _, t := range f.tryouts {
		if t.CourseID != courseID {
			keepTryouts = append(keepTryouts, t)
		} else if f.hasAttempts(t.ID) {
			return ErrTryoutHasAttempts
		}
	}
	var keepMaterials []Material
	for _, m := range f.materials {
		if m.CourseID != courseID {
			keepMaterials = append(keepMaterials, m)
		}
	}
	f.tryouts, f.materials = keepTryouts, keepMaterials
	return nil
}

func (f *fakeStore) ListQuestions(_ context.Context, tryoutID int64) ([]Question, error) {
	return f.tryoutQuestions(tryoutID), nil
}

func (f *fakeStore) TryoutHasAttempts(_ context.Context, tryoutID int64) (bool, error) {
	return f.hasAttempts(tryoutID), nil
}

func (f *fakeStore) UpdateQuestion(_ context.Context, q *Question) error {
	for i := range f.questions {
		if f.questions[i].ID == q.ID && f.questions[i].TryoutID == q.TryoutID {
			if f.hasAttempts(q.TryoutID) && !OnlyTextChanged(f.questions[i], *q) {
				return ErrAnswerKeyLocked
			}
			f.questions[i] = *q
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) DeleteQuestion(_ context.Context, tryoutID, id int64) error {
	if f.hasAttempts(tryoutID) {
		return ErrQuestionsLocked
	}
	for i, q := range f.questions {
		if q.ID == id && q.TryoutID == tryoutID {
			f.questions = append(f.questions[:i], f.questions[i+1:]...)
			f.syncCount(tryoutID)
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) tryoutQuestions(tryoutID int64) []Question {
	var out []Question
	for _, q := range f.questions {
		if q.TryoutID == tryoutID {
			out = append(out, q)
		}
	}
	return out
}

func (f *fakeStore) attempt(id int64) (*Attempt, Tryout, error) {
	for _, a := range f.attempts {
		if a.ID == id {
			t, err := f.GetTryout(context.Background(), a.TryoutID)
			return a, t, err
		}
	}
	return nil, Tryout{}, ErrNotFound
}

func (f *fakeStore) close(a *Attempt, finishedAt time.Time) {
	correct, score := Grade(f.tryoutQuestions(a.TryoutID), f.answers[a.ID])
	a.SubmittedAt, a.Score, a.CorrectCount = &finishedAt, &score, correct
}

func (f *fakeStore) StartAttempt(ctx context.Context, tryoutID, userID int64, now time.Time) (int64, bool, error) {
	t, err := f.GetTryout(ctx, tryoutID)
	if err != nil {
		return 0, false, err
	}
	if len(f.tryoutQuestions(tryoutID)) == 0 {
		return 0, false, ErrNoQuestions
	}
	for _, a := range f.attempts {
		if a.TryoutID != tryoutID || a.UserID != userID || a.SubmittedAt != nil {
			continue
		}
		if CheckAnswerable(*a, t.DurationMinutes, now) == nil {
			return a.ID, true, nil
		}
		f.close(a, FinishTime(*a, t.DurationMinutes, now))
	}
	used := 0
	for _, a := range f.attempts {
		if a.TryoutID == tryoutID && a.UserID == userID {
			used++
		}
	}
	if AttemptLimitReached(t.MaxAttempts, used) {
		return 0, false, ErrAttemptLimit
	}
	a := &Attempt{ID: int64(len(f.attempts) + 1), TryoutID: tryoutID, UserID: userID, StartedAt: now}
	f.attempts = append(f.attempts, a)
	return a.ID, false, nil
}

func (f *fakeStore) CourseResults(_ context.Context, courseID, userID int64) ([]TryoutResult, error) {
	var out []TryoutResult
	for _, t := range f.tryouts {
		if t.CourseID != courseID {
			continue
		}
		r := TryoutResult{TryoutID: t.ID}
		for _, a := range f.attempts {
			if a.TryoutID != t.ID || a.UserID != userID {
				continue
			}
			r.AttemptsUsed++
			r.Active = r.Active || a.SubmittedAt == nil
			if a.Score != nil && (r.BestScore == nil || *a.Score > *r.BestScore) {
				score := *a.Score
				r.BestScore = &score
			}
		}
		out = append(out, r)
	}
	return out, nil
}

func (f *fakeStore) GetAttempt(_ context.Context, id int64) (AttemptDetail, error) {
	a, t, err := f.attempt(id)
	if err != nil {
		return AttemptDetail{}, err
	}
	answers := map[int64]string{}
	for k, v := range f.answers[id] {
		answers[k] = v
	}
	return AttemptDetail{Attempt: *a, Tryout: t, Questions: f.tryoutQuestions(t.ID), Answers: answers}, nil
}

func (f *fakeStore) SaveAnswer(_ context.Context, attemptID, questionID int64, option string, now time.Time) error {
	a, t, err := f.attempt(attemptID)
	if err != nil {
		return err
	}
	if err := CheckAnswerable(*a, t.DurationMinutes, now); err != nil {
		return err
	}
	for _, q := range f.tryoutQuestions(t.ID) {
		if idx, _ := OptionIndex(option); q.ID == questionID && idx < len(q.Options) {
			if f.answers == nil {
				f.answers = map[int64]map[int64]string{}
			}
			if f.answers[attemptID] == nil {
				f.answers[attemptID] = map[int64]string{}
			}
			f.answers[attemptID][questionID] = option
			return nil
		}
	}
	return ErrInvalidAnswer
}

func (f *fakeStore) SubmitAttempt(_ context.Context, attemptID int64, now time.Time) error {
	a, t, err := f.attempt(attemptID)
	if err != nil {
		return err
	}
	if a.SubmittedAt == nil {
		f.close(a, FinishTime(*a, t.DurationMinutes, now))
	}
	return nil
}

func (f *fakeStore) Leaderboard(_ context.Context, tryoutID int64, limit int) ([]LeaderboardEntry, error) {
	best := map[int64]LeaderboardEntry{}
	for _, a := range f.attempts {
		if a.TryoutID != tryoutID || a.SubmittedAt == nil {
			continue
		}
		if cur, ok := best[a.UserID]; !ok || *a.Score > cur.Score {
			best[a.UserID] = LeaderboardEntry{UserID: a.UserID, Score: *a.Score, CorrectCount: a.CorrectCount, SubmittedAt: *a.SubmittedAt}
		}
	}
	var out []LeaderboardEntry
	for _, e := range best {
		out = append(out, e)
	}
	sortLeaderboard(out)
	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

func sortLeaderboard(e []LeaderboardEntry) {
	for i := 1; i < len(e); i++ {
		for j := i; j > 0 && (e[j].Score > e[j-1].Score || (e[j].Score == e[j-1].Score && e[j].UserID < e[j-1].UserID)); j-- {
			e[j], e[j-1] = e[j-1], e[j]
		}
	}
}

// --- tryout attempts ---

// clock is a controllable time source for the tryout timer.
type clock struct{ t time.Time }

func (c *clock) now() time.Time { return c.t }

// tryoutFixture is a handler with one 30 minute tryout (id 1) holding four questions.
// The correct answers are A, B, C and D.
type tryoutFixture struct {
	h     http.Handler
	clock *clock
	store *fakeStore
}

func newTryoutFixture(t *testing.T) tryoutFixture {
	t.Helper()
	store := &fakeStore{tryouts: []Tryout{{ID: 1, CourseID: 1, Title: "Algebra", DurationMinutes: 30, QuestionCount: 4}}}
	c := &clock{t: time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC)}
	h := newRouter(&Handler{store: store, key: testKey, now: c.now})
	for i, correct := range []string{"A", "B", "C", "D"} {
		body := fmt.Sprintf(`{"body":"Question %d","options":["1","2","3","4"],"correct_option":%q,"explanation":"SECRET-EXPLANATION-%d","position":%d}`,
			i+1, correct, i+1, i+1)
		if rec := do(h, "POST", "/tryouts/1/questions", body, true); rec.Code != http.StatusCreated {
			t.Fatalf("create question %d: got %d %s", i+1, rec.Code, rec.Body.String())
		}
	}
	return tryoutFixture{h: h, clock: c, store: store}
}

func (f tryoutFixture) start(t *testing.T, userID int64) int64 {
	t.Helper()
	rec := do(f.h, "POST", "/tryouts/1/attempts", fmt.Sprintf(`{"user_id":%d}`, userID), true)
	if rec.Code != http.StatusCreated {
		t.Fatalf("start attempt: got %d %s", rec.Code, rec.Body.String())
	}
	return decodeAttempt(t, rec).ID
}

func (f tryoutFixture) answer(attemptID, questionID int64, option string) *httptest.ResponseRecorder {
	body := fmt.Sprintf(`{"question_id":%d,"chosen_option":%q}`, questionID, option)
	return do(f.h, "PUT", fmt.Sprintf("/attempts/%d/answers", attemptID), body, true)
}

type attemptResult struct {
	ID           int64  `json:"id"`
	Status       string `json:"status"`
	Score        *int   `json:"score"`
	CorrectCount *int   `json:"correct_count"`
	Questions    []struct {
		ID            int64   `json:"id"`
		ChosenOption  *string `json:"chosen_option"`
		CorrectOption string  `json:"correct_option"`
		IsCorrect     bool    `json:"is_correct"`
	} `json:"questions"`
}

func decodeAttempt(t *testing.T, rec *httptest.ResponseRecorder) attemptResult {
	t.Helper()
	var out struct {
		Data attemptResult `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode %s: %v", rec.Body.String(), err)
	}
	return out.Data
}

func assertNoAnswerKey(t *testing.T, where string, rec *httptest.ResponseRecorder) {
	t.Helper()
	for _, leak := range []string{"correct_option", "explanation", "SECRET-EXPLANATION", "is_correct"} {
		if strings.Contains(rec.Body.String(), leak) {
			t.Fatalf("%s leaks %q before submit: %s", where, leak, rec.Body.String())
		}
	}
}

func TestAnswerKeyIsHiddenUntilSubmit(t *testing.T) {
	f := newTryoutFixture(t)

	startRec := do(f.h, "POST", "/tryouts/1/attempts", `{"user_id":7}`, true)
	if startRec.Code != http.StatusCreated {
		t.Fatalf("start: got %d %s", startRec.Code, startRec.Body.String())
	}
	assertNoAnswerKey(t, "start", startRec)
	id := decodeAttempt(t, startRec).ID

	if rec := f.answer(id, 1, "A"); rec.Code != http.StatusOK {
		t.Fatalf("answer: got %d %s", rec.Code, rec.Body.String())
	}
	showRec := do(f.h, "GET", fmt.Sprintf("/attempts/%d", id), "", true)
	assertNoAnswerKey(t, "GET attempt", showRec)
	if got := decodeAttempt(t, showRec); got.Status != statusInProgress || got.Score != nil {
		t.Fatalf("before submit: status %q score %v", got.Status, got.Score)
	}

	// Even after the time is up, the key stays hidden until the attempt is submitted.
	f.clock.t = f.clock.t.Add(31 * time.Minute)
	expiredRec := do(f.h, "GET", fmt.Sprintf("/attempts/%d", id), "", true)
	assertNoAnswerKey(t, "expired attempt", expiredRec)

	submitRec := do(f.h, "POST", fmt.Sprintf("/attempts/%d/submit", id), "", true)
	if !strings.Contains(submitRec.Body.String(), "SECRET-EXPLANATION-1") || !strings.Contains(submitRec.Body.String(), `"correct_option":"A"`) {
		t.Fatalf("after submit the review must include the key: %s", submitRec.Body.String())
	}
}

func TestSubmitScoresOnTheServer(t *testing.T) {
	f := newTryoutFixture(t)
	id := f.start(t, 7)

	// Q1 right, Q2 right, Q3 wrong, Q4 unanswered: 2 of 4 = 50.
	for qid, opt := range map[int64]string{1: "A", 2: "b", 3: "A"} {
		if rec := f.answer(id, qid, opt); rec.Code != http.StatusOK {
			t.Fatalf("answer q%d: got %d %s", qid, rec.Code, rec.Body.String())
		}
	}
	// Changing an answer replaces the old one: Q3 is still wrong.
	if rec := f.answer(id, 3, "B"); rec.Code != http.StatusOK {
		t.Fatalf("change answer: got %d", rec.Code)
	}

	got := decodeAttempt(t, do(f.h, "POST", fmt.Sprintf("/attempts/%d/submit", id), "", true))
	if got.Status != statusSubmitted || got.Score == nil || *got.Score != 50 || *got.CorrectCount != 2 {
		t.Fatalf("got status %q score %v correct %v, want submitted 50 2", got.Status, got.Score, got.CorrectCount)
	}
	wantCorrect := map[int64]bool{1: true, 2: true, 3: false, 4: false}
	for _, q := range got.Questions {
		if q.IsCorrect != wantCorrect[q.ID] {
			t.Errorf("question %d: is_correct %v, want %v", q.ID, q.IsCorrect, wantCorrect[q.ID])
		}
	}
	if got.Questions[3].ChosenOption != nil {
		t.Errorf("unanswered question has chosen_option %q", *got.Questions[3].ChosenOption)
	}
}

func TestGradeRoundsToZeroToHundred(t *testing.T) {
	qs := []Question{{ID: 1, CorrectOption: "A"}, {ID: 2, CorrectOption: "B"}, {ID: 3, CorrectOption: "C"}}
	cases := []struct {
		answers     map[int64]string
		correct, sc int
	}{
		{map[int64]string{}, 0, 0},
		{map[int64]string{1: "A"}, 1, 33},
		{map[int64]string{1: "A", 2: "B"}, 2, 67},
		{map[int64]string{1: "A", 2: "B", 3: "C"}, 3, 100},
	}
	for _, c := range cases {
		if correct, score := Grade(qs, c.answers); correct != c.correct || score != c.sc {
			t.Errorf("Grade(%v) = %d, %d; want %d, %d", c.answers, correct, score, c.correct, c.sc)
		}
	}
	if correct, score := Grade(nil, nil); correct != 0 || score != 0 {
		t.Errorf("no questions: got %d, %d", correct, score)
	}
}

func TestSubmitIsIdempotent(t *testing.T) {
	f := newTryoutFixture(t)
	id := f.start(t, 7)
	f.answer(id, 1, "A")
	path := fmt.Sprintf("/attempts/%d/submit", id)

	first := do(f.h, "POST", path, "", true)
	if first.Code != http.StatusOK {
		t.Fatalf("first submit: got %d %s", first.Code, first.Body.String())
	}

	// Later, answers are refused and a second submit returns exactly the same result.
	f.clock.t = f.clock.t.Add(5 * time.Minute)
	if rec := f.answer(id, 2, "B"); rec.Code != http.StatusConflict {
		t.Fatalf("answer after submit: got %d, want 409", rec.Code)
	}
	second := do(f.h, "POST", path, "", true)
	if second.Code != http.StatusOK || second.Body.String() != first.Body.String() {
		t.Fatalf("second submit differs:\nfirst:  %s\nsecond: %s", first.Body.String(), second.Body.String())
	}
	if score := decodeAttempt(t, second).Score; *score != 25 {
		t.Fatalf("score: got %d, want 25", *score)
	}
}

func TestAnswerIsRejectedAfterTimeIsUp(t *testing.T) {
	f := newTryoutFixture(t)
	id := f.start(t, 7)

	f.clock.t = f.clock.t.Add(29*time.Minute + 59*time.Second)
	if rec := f.answer(id, 1, "A"); rec.Code != http.StatusOK {
		t.Fatalf("answer just before the deadline: got %d, want 200", rec.Code)
	}

	f.clock.t = f.clock.t.Add(time.Second) // exactly started_at + 30 minutes
	rec := f.answer(id, 2, "B")
	if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "time is up") {
		t.Fatalf("answer at the deadline: got %d %s, want 409", rec.Code, rec.Body.String())
	}

	// A late submit still grades what was saved in time, and records the deadline as submit time.
	f.clock.t = f.clock.t.Add(time.Hour)
	got := decodeAttempt(t, do(f.h, "POST", fmt.Sprintf("/attempts/%d/submit", id), "", true))
	if *got.Score != 25 || *got.CorrectCount != 1 {
		t.Fatalf("late submit: score %v correct %v, want 25 and 1", *got.Score, *got.CorrectCount)
	}
	if a := f.store.attempts[0]; !a.SubmittedAt.Equal(a.StartedAt.Add(30 * time.Minute)) {
		t.Fatalf("submitted_at %v, want the deadline", a.SubmittedAt)
	}
}

func TestOnlyOneActiveAttemptPerUser(t *testing.T) {
	f := newTryoutFixture(t)
	first := f.start(t, 7)

	again := do(f.h, "POST", "/tryouts/1/attempts", `{"user_id":7}`, true)
	if again.Code != http.StatusOK || decodeAttempt(t, again).ID != first {
		t.Fatalf("second start while active: got %d %s, want 200 with attempt %d", again.Code, again.Body.String(), first)
	}
	if other := f.start(t, 8); other == first {
		t.Fatal("another user must get their own attempt")
	}

	// After the time runs out, starting again closes the old attempt and opens a new one.
	f.clock.t = f.clock.t.Add(31 * time.Minute)
	if next := f.start(t, 7); next == first {
		t.Fatal("expected a new attempt after the old one expired")
	}
	if f.store.attempts[0].SubmittedAt == nil {
		t.Fatal("the expired attempt must be closed")
	}
}

func TestAnswerValidation(t *testing.T) {
	f := newTryoutFixture(t)
	id := f.start(t, 7)
	cases := map[string]struct {
		body string
		want int
	}{
		"bad letter":       {`{"question_id":1,"chosen_option":"Z"}`, http.StatusUnprocessableEntity},
		"option too high":  {`{"question_id":1,"chosen_option":"E"}`, http.StatusUnprocessableEntity},
		"unknown question": {`{"question_id":99,"chosen_option":"A"}`, http.StatusUnprocessableEntity},
		"missing question": {`{"chosen_option":"A"}`, http.StatusUnprocessableEntity},
		"unknown field":    {`{"question_id":1,"chosen_option":"A","score":100}`, http.StatusBadRequest},
	}
	for name, c := range cases {
		if rec := do(f.h, "PUT", fmt.Sprintf("/attempts/%d/answers", id), c.body, true); rec.Code != c.want {
			t.Errorf("%s: got %d, want %d (%s)", name, rec.Code, c.want, rec.Body.String())
		}
	}
	if rec := f.answer(404, 1, "A"); rec.Code != http.StatusNotFound {
		t.Errorf("unknown attempt: got %d, want 404", rec.Code)
	}
}

func TestCreateQuestionValidation(t *testing.T) {
	f := newTryoutFixture(t)
	cases := map[string]string{
		"three options":     `{"body":"Q","options":["1","2","3"],"correct_option":"A"}`,
		"six options":       `{"body":"Q","options":["1","2","3","4","5","6"],"correct_option":"A"}`,
		"key out of range":  `{"body":"Q","options":["1","2","3","4"],"correct_option":"E"}`,
		"empty body":        `{"body":" ","options":["1","2","3","4"],"correct_option":"A"}`,
		"empty option text": `{"body":"Q","options":["1","","3","4"],"correct_option":"A"}`,
	}
	for name, body := range cases {
		if rec := do(f.h, "POST", "/tryouts/1/questions", body, true); rec.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s: got %d, want 422", name, rec.Code)
		}
	}
	ok := `{"body":"Q","options":["1","2","3","4","5"],"correct_option":"e"}`
	if rec := do(f.h, "POST", "/tryouts/9/questions", ok, true); rec.Code != http.StatusNotFound {
		t.Errorf("unknown tryout: got %d, want 404", rec.Code)
	}
	if rec := do(f.h, "POST", "/tryouts/1/questions", ok, false); rec.Code != http.StatusUnauthorized {
		t.Errorf("without key: got %d, want 401", rec.Code)
	}
}

func TestStartAttemptErrors(t *testing.T) {
	f := newTryoutFixture(t)
	f.store.tryouts = append(f.store.tryouts, Tryout{ID: 2, CourseID: 1, Title: "Empty", DurationMinutes: 10})
	cases := map[string]struct {
		path, body string
		want       int
	}{
		"unknown tryout": {"/tryouts/9/attempts", `{"user_id":1}`, http.StatusNotFound},
		"no questions":   {"/tryouts/2/attempts", `{"user_id":1}`, http.StatusUnprocessableEntity},
		"no user":        {"/tryouts/1/attempts", `{}`, http.StatusUnprocessableEntity},
		"bad tryout id":  {"/tryouts/abc/attempts", `{"user_id":1}`, http.StatusNotFound},
	}
	for name, c := range cases {
		if rec := do(f.h, "POST", c.path, c.body, true); rec.Code != c.want {
			t.Errorf("%s: got %d, want %d (%s)", name, rec.Code, c.want, rec.Body.String())
		}
	}
}

func TestLeaderboardKeepsBestScorePerUser(t *testing.T) {
	f := newTryoutFixture(t)
	play := func(user int64, answers map[int64]string) {
		id := f.start(t, user)
		for q, opt := range answers {
			f.answer(id, q, opt)
		}
		do(f.h, "POST", fmt.Sprintf("/attempts/%d/submit", id), "", true)
	}
	play(1, map[int64]string{1: "A"})                         // 25
	play(1, map[int64]string{1: "A", 2: "B", 3: "C"})         // 75, user 1's best
	play(2, map[int64]string{1: "A", 2: "B", 3: "C", 4: "D"}) // 100
	f.start(t, 3)                                             // not submitted: not ranked

	rec := do(f.h, "GET", "/tryouts/1/leaderboard", "", true)
	var out struct {
		Data []leaderboardRow `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("leaderboard: got %d %s", rec.Code, rec.Body.String())
	}
	if len(out.Data) != 2 || out.Data[0].UserID != 2 || out.Data[0].Score != 100 || out.Data[0].Rank != 1 ||
		out.Data[1].UserID != 1 || out.Data[1].Score != 75 {
		t.Fatalf("unexpected leaderboard: %+v", out.Data)
	}
	if rec := do(f.h, "GET", "/tryouts/9/leaderboard", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("unknown tryout: got %d, want 404", rec.Code)
	}
}
