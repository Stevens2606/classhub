package api

import (
	"net/http"
	"strconv"
)

// Handlers used by the main API's admin and instructor panel to edit course content.
// Every change names the course (or tryout) it belongs to, and the store refuses to touch
// a row that belongs to another one, so the main API's ownership check cannot be bypassed
// by mixing ids.

func (h *Handler) updateMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := idFromPath(w, r)
	if !ok {
		return
	}
	var in Material
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	in.ID = id
	if msg := normalizeMaterial(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if err := h.store.UpdateMaterial(r.Context(), &in); err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": in})
}

func (h *Handler) deleteMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := idFromPath(w, r)
	if !ok {
		return
	}
	courseID, ok := courseIDFromQuery(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteMaterial(r.Context(), id, courseID); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteCourseContent is called by the main API just before it deletes a course.
func (h *Handler) deleteCourseContent(w http.ResponseWriter, r *http.Request) {
	courseID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteCourseContent(r.Context(), courseID); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// courseResults gives one student's attempts and best score per tryout of a course.
func (h *Handler) courseResults(w http.ResponseWriter, r *http.Request) {
	courseID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	userID, err := strconv.ParseInt(r.URL.Query().Get("user_id"), 10, 64)
	if err != nil || userID <= 0 {
		writeError(w, http.StatusBadRequest, "user_id query parameter is required")
		return
	}
	results, err := h.store.CourseResults(r.Context(), courseID, userID)
	if err != nil {
		serverError(w, err)
		return
	}
	if results == nil {
		results = []TryoutResult{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": results})
}

func (h *Handler) updateTryout(w http.ResponseWriter, r *http.Request) {
	id, ok := idFromPath(w, r)
	if !ok {
		return
	}
	in, err := decodeTryout(w, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	in.ID = id
	if msg := normalizeTryout(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	// question_count is not editable here: it follows the questions.
	if err := h.store.UpdateTryout(r.Context(), &in); err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": in})
}

func (h *Handler) deleteTryout(w http.ResponseWriter, r *http.Request) {
	id, ok := idFromPath(w, r)
	if !ok {
		return
	}
	courseID, ok := courseIDFromQuery(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteTryout(r.Context(), id, courseID); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// listQuestions returns the questions WITH their answer keys. Only the main API calls it,
// and it only exposes the result to the course's instructor or an admin.
func (h *Handler) listQuestions(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	if _, err := h.store.GetTryout(r.Context(), tryoutID); err != nil {
		storeError(w, err)
		return
	}
	items, err := h.store.ListQuestions(r.Context(), tryoutID)
	if err != nil {
		serverError(w, err)
		return
	}
	if items == nil {
		items = []Question{}
	}
	locked, err := h.store.TryoutHasAttempts(r.Context(), tryoutID)
	if err != nil {
		serverError(w, err)
		return
	}
	// locked: students have taken the tryout, so only text and explanation stay editable.
	writeJSON(w, http.StatusOK, map[string]any{"data": items, "locked": locked})
}

func (h *Handler) updateQuestion(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	questionID, ok := pathID(w, r, "qid")
	if !ok {
		return
	}
	var in Question
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	in.ID, in.TryoutID = questionID, tryoutID
	if msg := normalizeQuestion(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if err := h.store.UpdateQuestion(r.Context(), &in); err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": in})
}

func (h *Handler) deleteQuestion(w http.ResponseWriter, r *http.Request) {
	tryoutID, ok := idFromPath(w, r)
	if !ok {
		return
	}
	questionID, ok := pathID(w, r, "qid")
	if !ok {
		return
	}
	if err := h.store.DeleteQuestion(r.Context(), tryoutID, questionID); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func pathID(w http.ResponseWriter, r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not found")
		return 0, false
	}
	return id, true
}
