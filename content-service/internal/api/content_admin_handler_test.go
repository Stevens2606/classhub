package api

import (
	"encoding/json"
	"net/http"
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

func TestQuestionsAreLockedOnceStudentsStarted(t *testing.T) {
	f := newTryoutFixture(t)
	f.start(t, 7)

	q := `{"body":"Baru?","options":["1","2","3","4"],"correct_option":"A"}`
	for _, rt := range [][3]string{
		{"POST", "/tryouts/1/questions", q},
		{"PUT", "/tryouts/1/questions/1", q},
		{"DELETE", "/tryouts/1/questions/1", ""},
	} {
		rec := do(f.h, rt[0], rt[1], rt[2], true)
		if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "can no longer be changed") {
			t.Errorf("%s %s after an attempt: got %d %s, want 409", rt[0], rt[1], rec.Code, rec.Body.String())
		}
	}
	if len(f.store.questions) != 4 || f.store.questions[0].CorrectOption != "A" {
		t.Fatalf("questions must be unchanged, got %+v", f.store.questions)
	}
}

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
