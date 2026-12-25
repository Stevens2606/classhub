package api

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

func TestContentManagementRequiresInternalKey(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	routes := [][2]string{
		{"PUT", "/materials/1"}, {"DELETE", "/materials/1?course_id=1"},
		{"PUT", "/tryouts/1"}, {"DELETE", "/tryouts/1?course_id=1"},
		{"GET", "/tryouts/1/questions"}, {"DELETE", "/courses/1/content"}, {"PUT", "/tryouts/1/questions/1"}, {"DELETE", "/tryouts/1/questions/1"},
	}
	for _, rt := range routes {
		if rec := do(h, rt[0], rt[1], "{}", false); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s without key: got %d, want 401", rt[0], rt[1], rec.Code)
		}
	}
}

func TestMaterialChangesOnlyApplyToItsOwnCourse(t *testing.T) {
	store := &fakeStore{materials: []Material{{ID: 1, CourseID: 1, Title: "Intro", Type: "pdf", URL: "https://x.io/a.pdf"}}}
	h := New(store, testKey)

	otherCourse := `{"course_id":2,"title":"Hijacked","type":"pdf","url":"https://x.io/b.pdf"}`
	if rec := do(h, "PUT", "/materials/1", otherCourse, true); rec.Code != http.StatusNotFound {
		t.Fatalf("update through another course: got %d, want 404", rec.Code)
	}
	if rec := do(h, "PUT", "/materials/1", `{"course_id":1,"title":" ","type":"pdf","url":"https://x.io"}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid update: got %d, want 422", rec.Code)
	}
	ok := `{"course_id":1,"title":"Intro v2","type":"video","url":"https://x.io/v","position":3}`
	if rec := do(h, "PUT", "/materials/1", ok, true); rec.Code != http.StatusOK || store.materials[0].Title != "Intro v2" {
		t.Fatalf("update: got %d %s", rec.Code, rec.Body.String())
	}

	if rec := do(h, "DELETE", "/materials/1", "", true); rec.Code != http.StatusBadRequest {
		t.Fatalf("delete without course_id: got %d, want 400", rec.Code)
	}
	if rec := do(h, "DELETE", "/materials/1?course_id=2", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("delete through another course: got %d, want 404", rec.Code)
	}
	if rec := do(h, "DELETE", "/materials/1?course_id=1", "", true); rec.Code != http.StatusNoContent || len(store.materials) != 0 {
		t.Fatalf("delete: got %d, %d left", rec.Code, len(store.materials))
	}
}

func TestCreateTryoutMayStartWithoutQuestions(t *testing.T) {
	h := New(&fakeStore{}, testKey)
	if rec := do(h, "POST", "/tryouts", `{"course_id":1,"title":"Baru","duration_minutes":30}`, true); rec.Code != http.StatusCreated {
		t.Fatalf("got %d %s, want 201", rec.Code, rec.Body.String())
	}
}

func TestTryoutUpdateKeepsQuestionCountAndProtectsAttempts(t *testing.T) {
	f := newTryoutFixture(t)

	rec := do(f.h, "PUT", "/tryouts/1", `{"course_id":1,"title":"Aljabar","duration_minutes":45,"question_count":99}`, true)
	var out struct{ Data Tryout }
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("update: got %d %s", rec.Code, rec.Body.String())
	}
	if out.Data.Title != "Aljabar" || out.Data.DurationMinutes != 45 || out.Data.QuestionCount != 4 {
		t.Fatalf("question_count must follow the questions, got %+v", out.Data)
	}
	if rec := do(f.h, "PUT", "/tryouts/1", `{"course_id":2,"title":"X","duration_minutes":10}`, true); rec.Code != http.StatusNotFound {
		t.Fatalf("update through another course: got %d, want 404", rec.Code)
	}

	f.start(t, 7)
	if rec := do(f.h, "DELETE", "/tryouts/1?course_id=1", "", true); rec.Code != http.StatusConflict {
		t.Fatalf("delete a tryout with attempts: got %d, want 409", rec.Code)
	}

	f.store.tryouts = append(f.store.tryouts, Tryout{ID: 2, CourseID: 1, Title: "Kosong", DurationMinutes: 10})
	if rec := do(f.h, "DELETE", "/tryouts/2?course_id=3", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("delete through another course: got %d, want 404", rec.Code)
	}
	if rec := do(f.h, "DELETE", "/tryouts/2?course_id=1", "", true); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: got %d, want 204", rec.Code)
	}
}

func TestQuestionEditorShowsKeysAndKeepsCountInSync(t *testing.T) {
	f := newTryoutFixture(t)

	rec := do(f.h, "GET", "/tryouts/1/questions", "", true)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"correct_option":"A"`) {
		t.Fatalf("editor list must include the key: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(f.h, "GET", "/tryouts/9/questions", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("unknown tryout: got %d, want 404", rec.Code)
	}

	update := `{"body":"Berapa 2 + 2?","options":["3","4","5","6"],"correct_option":"b","explanation":"2 + 2 = 4","position":1}`
	if rec := do(f.h, "PUT", "/tryouts/1/questions/1", update, true); rec.Code != http.StatusOK || f.store.questions[0].CorrectOption != "B" {
		t.Fatalf("update question: got %d %s", rec.Code, rec.Body.String())
	}
	f.store.tryouts = append(f.store.tryouts, Tryout{ID: 2, CourseID: 1, Title: "Lain", DurationMinutes: 10})
	if rec := do(f.h, "PUT", "/tryouts/2/questions/1", update, true); rec.Code != http.StatusNotFound {
		t.Fatalf("update a question through another tryout: got %d, want 404", rec.Code)
	}
	if rec := do(f.h, "PUT", "/tryouts/1/questions/1", `{"body":"Q","options":["1","2"],"correct_option":"A"}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid question: got %d, want 422", rec.Code)
	}

	if rec := do(f.h, "DELETE", "/tryouts/2/questions/2", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("delete through another tryout: got %d, want 404", rec.Code)
	}
	if rec := do(f.h, "DELETE", "/tryouts/1/questions/2", "", true); rec.Code != http.StatusNoContent {
		t.Fatalf("delete question: got %d, want 204", rec.Code)
	}
	if got := f.store.tryouts[0].QuestionCount; got != 3 {
		t.Fatalf("question_count after delete: got %d, want 3", got)
	}
}

func TestTakenTryoutLocksAddingDeletingAndTheAnswerKey(t *testing.T) {
	f := newTryoutFixture(t)
	f.start(t, 7)

	if rec := do(f.h, "GET", "/tryouts/1/questions", "", true); !strings.Contains(rec.Body.String(), `"locked":true`) {
		t.Fatalf("editor must say the tryout is locked: %s", rec.Body.String())
	}

	original := f.store.questions[0] // key A, options as in the fixture
	opts, _ := json.Marshal(original.Options)
	changed, _ := json.Marshal(append([]string{"lain"}, original.Options[1:]...))
	fifth, _ := json.Marshal(append(append([]string{}, original.Options...), "E baru"))
	cases := []struct{ name, method, path, body, want string }{
		{"add a question", "POST", "/tryouts/1/questions", `{"body":"Baru?","options":["1","2","3","4"],"correct_option":"A"}`, "can no longer be changed"},
		{"delete a question", "DELETE", "/tryouts/1/questions/1", "", "can no longer be changed"},
		{"change the key", "PUT", "/tryouts/1/questions/1", `{"body":"x","options":` + string(opts) + `,"correct_option":"B","position":` + itoa(original.Position) + `}`, "only the question text"},
		{"change an option", "PUT", "/tryouts/1/questions/1", `{"body":"x","options":` + string(changed) + `,"correct_option":"A","position":` + itoa(original.Position) + `}`, "only the question text"},
		{"add an option", "PUT", "/tryouts/1/questions/1", `{"body":"x","options":` + string(fifth) + `,"correct_option":"A","position":` + itoa(original.Position) + `}`, "only the question text"},
	}
	for _, c := range cases {
		rec := do(f.h, c.method, c.path, c.body, true)
		if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), c.want) {
			t.Errorf("%s: got %d %s, want 409 %q", c.name, rec.Code, rec.Body.String(), c.want)
		}
	}
	if len(f.store.questions) != 4 || f.store.questions[0].Body != original.Body || f.store.questions[0].CorrectOption != "A" {
		t.Fatalf("questions must be unchanged, got %+v", f.store.questions[0])
	}
}

func TestTakenTryoutStillAllowsFixingTextAndExplanation(t *testing.T) {
	f := newTryoutFixture(t)
	f.start(t, 7)
	original := f.store.questions[0]
	opts, _ := json.Marshal(original.Options)

	body := `{"body":"Teks yang sudah dibetulkan","options":` + string(opts) + `,"correct_option":"a","explanation":"Pembahasan baru","position":` + itoa(original.Position) + `}`
	rec := do(f.h, "PUT", "/tryouts/1/questions/1", body, true)
	if rec.Code != http.StatusOK {
		t.Fatalf("fixing a typo: got %d %s, want 200", rec.Code, rec.Body.String())
	}
	got := f.store.questions[0]
	if got.Body != "Teks yang sudah dibetulkan" || got.Explanation != "Pembahasan baru" || got.CorrectOption != "A" {
		t.Fatalf("text and explanation must change, key must stay: %+v", got)
	}
}

func TestOnlyTextChanged(t *testing.T) {
	base := Question{Body: "a", Options: []string{"1", "2", "3", "4"}, CorrectOption: "B", Explanation: "e", Position: 2}
	with := func(edit func(*Question)) Question {
		q := base
		q.Options = append([]string{}, base.Options...)
		edit(&q)
		return q
	}
	cases := []struct {
		name string
		next Question
		want bool
	}{
		{"same", with(func(q *Question) {}), true},
		{"body and explanation", with(func(q *Question) { q.Body, q.Explanation = "b", "f" }), true},
		{"key", with(func(q *Question) { q.CorrectOption = "C" }), false},
		{"option text", with(func(q *Question) { q.Options[3] = "5" }), false},
		{"option count", with(func(q *Question) { q.Options = append(q.Options, "5") }), false},
		{"position", with(func(q *Question) { q.Position = 3 }), false},
	}
	for _, c := range cases {
		if got := OnlyTextChanged(base, c.next); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}

func itoa(n int) string { return strconv.Itoa(n) }

func TestDeleteCourseContentIsAllOrNothing(t *testing.T) {
	store := &fakeStore{
		materials: []Material{{ID: 1, CourseID: 1}, {ID: 2, CourseID: 2}},
		tryouts:   []Tryout{{ID: 1, CourseID: 1}, {ID: 2, CourseID: 1}, {ID: 3, CourseID: 2}},
		attempts:  []*Attempt{{ID: 1, TryoutID: 2, UserID: 7}},
	}
	h := New(store, testKey)

	if rec := do(h, "DELETE", "/courses/1/content", "", true); rec.Code != http.StatusConflict {
		t.Fatalf("course with attempts: got %d, want 409", rec.Code)
	}
	if len(store.tryouts) != 3 || len(store.materials) != 2 {
		t.Fatalf("nothing may be deleted on conflict, got %d tryouts, %d materials", len(store.tryouts), len(store.materials))
	}

	store.attempts = nil
	if rec := do(h, "DELETE", "/courses/1/content", "", true); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: got %d, want 204", rec.Code)
	}
	if len(store.tryouts) != 1 || store.tryouts[0].CourseID != 2 || len(store.materials) != 1 || store.materials[0].CourseID != 2 {
		t.Fatalf("only course 1 content may go, got %+v %+v", store.tryouts, store.materials)
	}
}
