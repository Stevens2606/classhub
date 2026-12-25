package api

// Material is a learning resource (PDF, video, or article) that belongs to a course.
type Material struct {
	ID       int64  `json:"id"`
	CourseID int64  `json:"course_id"`
	Title    string `json:"title"`
	Type     string `json:"type"`
	URL      string `json:"url"`
	Position int    `json:"position"`
}

// Tryout is a timed practice exam that belongs to a course.
type Tryout struct {
	ID              int64  `json:"id"`
	CourseID        int64  `json:"course_id"`
	Title           string `json:"title"`
	DurationMinutes int    `json:"duration_minutes"`
	QuestionCount   int    `json:"question_count"`
	// MaxAttempts is how many times one student may start the tryout; 0 means no limit.
	MaxAttempts int `json:"max_attempts"`
	// PassScore is the lowest best score (0-100) that counts as passing, e.g. for a certificate.
	PassScore int `json:"pass_score"`
}

// TryoutResult is one student's standing in one tryout of a course.
type TryoutResult struct {
	TryoutID     int64 `json:"tryout_id"`
	AttemptsUsed int   `json:"attempts_used"`
	// BestScore is the best submitted score, or nil when nothing was submitted yet.
	BestScore *int `json:"best_score"`
	// Active is true while the user has an attempt that is still running (it can be resumed
	// even when every attempt is used).
	Active bool `json:"active"`
}
