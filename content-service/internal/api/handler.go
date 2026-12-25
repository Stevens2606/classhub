// Package api contains the HTTP layer of the content service.
package api

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
)

var validMaterialTypes = map[string]bool{"pdf": true, "video": true, "article": true}

// Handler wires routes to the store.
type Handler struct {
	store Store
	key   string
	now   func() time.Time // replaced in tests to control the tryout timer
}

// New builds the router. Every route except /healthz requires the X-Internal-Key header,
// because this service is only meant to be called by the main API, never by end users.
func New(store Store, internalKey string) http.Handler {
	return newRouter(&Handler{store: store, key: internalKey, now: func() time.Time { return time.Now().UTC() }})
}

func newRouter(h *Handler) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", h.health)
	mux.Handle("GET /materials", h.auth(http.HandlerFunc(h.listMaterials)))
	mux.Handle("POST /materials", h.auth(http.HandlerFunc(h.createMaterial)))
	mux.Handle("PUT /materials/{id}", h.auth(http.HandlerFunc(h.updateMaterial)))
	mux.Handle("DELETE /materials/{id}", h.auth(http.HandlerFunc(h.deleteMaterial)))
	mux.Handle("DELETE /courses/{id}/content", h.auth(http.HandlerFunc(h.deleteCourseContent)))
	mux.Handle("GET /tryouts", h.auth(http.HandlerFunc(h.listTryouts)))
	mux.Handle("POST /tryouts", h.auth(http.HandlerFunc(h.createTryout)))
	mux.Handle("GET /tryouts/{id}", h.auth(http.HandlerFunc(h.getTryout)))
	mux.Handle("PUT /tryouts/{id}", h.auth(http.HandlerFunc(h.updateTryout)))
	mux.Handle("DELETE /tryouts/{id}", h.auth(http.HandlerFunc(h.deleteTryout)))
	mux.Handle("GET /tryouts/{id}/questions", h.auth(http.HandlerFunc(h.listQuestions)))
	mux.Handle("POST /tryouts/{id}/questions", h.auth(http.HandlerFunc(h.createQuestion)))
	mux.Handle("PUT /tryouts/{id}/questions/{qid}", h.auth(http.HandlerFunc(h.updateQuestion)))
	mux.Handle("DELETE /tryouts/{id}/questions/{qid}", h.auth(http.HandlerFunc(h.deleteQuestion)))
	mux.Handle("POST /tryouts/{id}/attempts", h.auth(http.HandlerFunc(h.startAttempt)))
	mux.Handle("GET /tryouts/{id}/leaderboard", h.auth(http.HandlerFunc(h.leaderboard)))
	mux.Handle("GET /courses/{id}/results", h.auth(http.HandlerFunc(h.courseResults)))
	mux.Handle("GET /attempts/{id}", h.auth(http.HandlerFunc(h.showAttempt)))
	mux.Handle("PUT /attempts/{id}/answers", h.auth(http.HandlerFunc(h.saveAnswer)))
	mux.Handle("POST /attempts/{id}/submit", h.auth(http.HandlerFunc(h.submitAttempt)))
	return logRequests(mux)
}

func (h *Handler) auth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("X-Internal-Key")
		if h.key == "" || subtle.ConstantTimeCompare([]byte(got), []byte(h.key)) != 1 {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) health(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Ping(r.Context()); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database unreachable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (h *Handler) listMaterials(w http.ResponseWriter, r *http.Request) {
	courseID, ok := courseIDFromQuery(w, r)
	if !ok {
		return
	}
	items, err := h.store.ListMaterials(r.Context(), courseID)
	if err != nil {
		serverError(w, err)
		return
	}
	if items == nil {
		items = []Material{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) createMaterial(w http.ResponseWriter, r *http.Request) {
	var in Material
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if msg := normalizeMaterial(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if err := h.store.CreateMaterial(r.Context(), &in); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"data": in})
}

// normalizeMaterial trims the input and returns a validation message, or "" when it is valid.
func normalizeMaterial(m *Material) string {
	m.Title = strings.TrimSpace(m.Title)
	switch {
	case m.CourseID <= 0:
		return "course_id must be a positive number"
	case m.Title == "" || len(m.Title) > 200:
		return "title is required (max 200 characters)"
	case !validMaterialTypes[m.Type]:
		return "type must be one of: pdf, video, article"
	case !strings.HasPrefix(m.URL, "http://") && !strings.HasPrefix(m.URL, "https://"):
		return "url must start with http:// or https://"
	case m.Position < 0:
		return "position must not be negative"
	}
	return ""
}

func (h *Handler) listTryouts(w http.ResponseWriter, r *http.Request) {
	courseID, ok := courseIDFromQuery(w, r)
	if !ok {
		return
	}
	items, err := h.store.ListTryouts(r.Context(), courseID)
	if err != nil {
		serverError(w, err)
		return
	}
	if items == nil {
		items = []Tryout{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

// decodeTryout reads a tryout body; a missing pass_score becomes DefaultPassScore, not 0
// (which would let every attempt pass).
func decodeTryout(w http.ResponseWriter, r *http.Request) (Tryout, error) {
	var in struct {
		Tryout
		PassScore *int `json:"pass_score"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return Tryout{}, err
	}
	t := in.Tryout
	t.PassScore = DefaultPassScore
	if in.PassScore != nil {
		t.PassScore = *in.PassScore
	}
	return t, nil
}

func (h *Handler) createTryout(w http.ResponseWriter, r *http.Request) {
	in, err := decodeTryout(w, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if msg := normalizeTryout(&in); msg != "" {
		writeError(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if err := h.store.CreateTryout(r.Context(), &in); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"data": in})
}

// normalizeTryout trims the input and returns a validation message, or "" when it is valid.
// question_count may be 0 for a new tryout: it follows the real questions once they are added.
func normalizeTryout(t *Tryout) string {
	t.Title = strings.TrimSpace(t.Title)
	switch {
	case t.CourseID <= 0:
		return "course_id must be a positive number"
	case t.Title == "" || len(t.Title) > 200:
		return "title is required (max 200 characters)"
	case t.DurationMinutes < 1 || t.DurationMinutes > 300:
		return "duration_minutes must be between 1 and 300"
	case t.QuestionCount < 0 || t.QuestionCount > 200:
		return "question_count must be between 0 and 200"
	case t.MaxAttempts < 0 || t.MaxAttempts > MaxAttemptsLimit:
		return fmt.Sprintf("max_attempts must be between 0 (no limit) and %d", MaxAttemptsLimit)
	case t.PassScore < 0 || t.PassScore > 100:
		return "pass_score must be between 0 and 100"
	}
	return ""
}

func courseIDFromQuery(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.URL.Query().Get("course_id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "course_id query parameter is required")
		return 0, false
	}
	return id, true
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(dst)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("write response: %v", err)
	}
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func serverError(w http.ResponseWriter, err error) {
	log.Printf("internal error: %v", err)
	writeError(w, http.StatusInternalServerError, "internal server error")
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		log.Printf("%s %s", r.Method, r.URL.Path)
		next.ServeHTTP(w, r)
	})
}
