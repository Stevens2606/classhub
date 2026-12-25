package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"
)

func TestAttemptLimitReached(t *testing.T) {
	cases := []struct {
		max, used int
		want      bool
	}{
		{0, 0, false}, {0, 99, false}, // 0 means no limit
		{1, 0, false}, {1, 1, true},
		{3, 2, false}, {3, 3, true}, {3, 4, true},
	}
	for _, c := range cases {
		if got := AttemptLimitReached(c.max, c.used); got != c.want {
			t.Errorf("AttemptLimitReached(%d, %d) = %v, want %v", c.max, c.used, got, c.want)
		}
	}
}

func (f tryoutFixture) submit(t *testing.T, attemptID int64) {
	t.Helper()
	if rec := do(f.h, "POST", fmt.Sprintf("/attempts/%d/submit", attemptID), "", true); rec.Code != http.StatusOK {
		t.Fatalf("submit: got %d %s", rec.Code, rec.Body.String())
	}
}

func TestStartAttemptRespectsMaxAttempts(t *testing.T) {
	f := newTryoutFixture(t)
	f.store.tryouts[0].MaxAttempts = 2

	first := f.start(t, 7)
	// A running attempt is resumed, which does not use up another attempt.
	if rec := do(f.h, "POST", "/tryouts/1/attempts", `{"user_id":7}`, true); rec.Code != http.StatusOK {
		t.Fatalf("resume: got %d, want 200", rec.Code)
	}
	f.submit(t, first)
	f.submit(t, f.start(t, 7))

	rec := do(f.h, "POST", "/tryouts/1/attempts", `{"user_id":7}`, true)
	if rec.Code != http.StatusConflict || !json.Valid(rec.Body.Bytes()) {
		t.Fatalf("third attempt: got %d %s, want 409", rec.Code, rec.Body.String())
	}
	// The limit is per student.
	f.start(t, 8)
}

func TestAnExpiredAttemptCountsTowardTheLimitAndIsGraded(t *testing.T) {
	f := newTryoutFixture(t)
	f.store.tryouts[0].MaxAttempts = 1
	id := f.start(t, 7)
	f.answer(id, 1, "A")

	f.clock.t = f.clock.t.Add(31 * time.Minute)
	if rec := do(f.h, "POST", "/tryouts/1/attempts", `{"user_id":7}`, true); rec.Code != http.StatusConflict {
		t.Fatalf("start after the only attempt expired: got %d, want 409", rec.Code)
	}
	if a := f.store.attempts[0]; a.SubmittedAt == nil || a.Score == nil || *a.Score != 25 {
		t.Fatalf("expired attempt should be closed and graded, got %+v", a)
	}
}

func TestAMissingPassScoreDefaultsTo70(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	rec := do(h, "POST", "/tryouts", `{"course_id":2,"title":"Midterm","duration_minutes":90}`, true)
	var created struct {
		Data Tryout `json:"data"`
	}
	if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &created) != nil || created.Data.PassScore != DefaultPassScore {
		t.Fatalf("create without pass_score: got %d %s", rec.Code, rec.Body.String())
	}
	rec = do(h, "PUT", "/tryouts/1", `{"course_id":2,"title":"Midterm","duration_minutes":90,"pass_score":0}`, true)
	if json.Unmarshal(rec.Body.Bytes(), &created) != nil || created.Data.PassScore != 0 {
		t.Fatalf("an explicit 0 is kept: got %s", rec.Body.String())
	}
}

func TestTryoutSettingsValidation(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	ok := `{"course_id":2,"title":"Midterm","duration_minutes":90,"max_attempts":3,"pass_score":75}`
	rec := do(h, "POST", "/tryouts", ok, true)
	var created struct {
		Data Tryout `json:"data"`
	}
	if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &created) != nil ||
		created.Data.MaxAttempts != 3 || created.Data.PassScore != 75 {
		t.Fatalf("create with settings: got %d %s", rec.Code, rec.Body.String())
	}
	for name, body := range map[string]string{
		"negative max":  `{"course_id":2,"title":"X","duration_minutes":9,"max_attempts":-1,"pass_score":70}`,
		"max too high":  `{"course_id":2,"title":"X","duration_minutes":9,"max_attempts":21,"pass_score":70}`,
		"pass over 100": `{"course_id":2,"title":"X","duration_minutes":9,"max_attempts":0,"pass_score":101}`,
		"negative pass": `{"course_id":2,"title":"X","duration_minutes":9,"max_attempts":0,"pass_score":-5}`,
	} {
		if rec := do(h, "POST", "/tryouts", body, true); rec.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s: got %d, want 422", name, rec.Code)
		}
	}
	upd := `{"course_id":2,"title":"Midterm","duration_minutes":60,"max_attempts":1,"pass_score":80}`
	rec = do(h, "PUT", "/tryouts/1", upd, true)
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &created) != nil ||
		created.Data.MaxAttempts != 1 || created.Data.PassScore != 80 {
		t.Fatalf("update settings: got %d %s", rec.Code, rec.Body.String())
	}
}

func TestCourseResults(t *testing.T) {
	f := newTryoutFixture(t)
	f.store.tryouts = append(f.store.tryouts, Tryout{ID: 2, CourseID: 1, Title: "Empty"}, Tryout{ID: 3, CourseID: 9, Title: "Other course"})
	low := f.start(t, 7)
	f.answer(low, 1, "A")
	f.submit(t, low)
	high := f.start(t, 7)
	for q, o := range map[int64]string{1: "A", 2: "B", 3: "C"} {
		f.answer(high, q, o)
	}
	f.submit(t, high)
	f.start(t, 7)  // running: counts as used, no score yet
	f.start(t, 99) // someone else

	if rec := do(f.h, "GET", "/courses/1/results?user_id=7", "", false); rec.Code != http.StatusUnauthorized {
		t.Fatalf("without key: got %d, want 401", rec.Code)
	}
	if rec := do(f.h, "GET", "/courses/1/results", "", true); rec.Code != http.StatusBadRequest {
		t.Fatalf("without user_id: got %d, want 400", rec.Code)
	}
	rec := do(f.h, "GET", "/courses/1/results?user_id=7", "", true)
	var out struct {
		Data []TryoutResult `json:"data"`
	}
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &out) != nil {
		t.Fatalf("results: got %d %s", rec.Code, rec.Body.String())
	}
	if len(out.Data) != 2 {
		t.Fatalf("want the 2 tryouts of course 1, got %+v", out.Data)
	}
	if r := out.Data[0]; r.TryoutID != 1 || r.AttemptsUsed != 3 || r.BestScore == nil || *r.BestScore != 75 || !r.Active {
		t.Fatalf("tryout 1: got %+v", r)
	}
	if r := out.Data[1]; r.TryoutID != 2 || r.AttemptsUsed != 0 || r.BestScore != nil || r.Active {
		t.Fatalf("tryout 2: got %+v", r)
	}
	if rec := do(f.h, "GET", "/courses/5/results?user_id=7", "", true); rec.Body.String() != "{\"data\":[]}\n" {
		t.Fatalf("course without tryouts: got %s", rec.Body.String())
	}
}
