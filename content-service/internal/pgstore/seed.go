package pgstore

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/Stevens2606/classhub/content-service/internal/api"
)

const demoTryoutTitle = "Algebra practice tryout"

// demoQuestions belong to the demo tryout of course 1 (Mathematics Fundamentals).
var demoQuestions = []api.Question{
	{Body: "What is the value of x if 2x + 3 = 11?", Options: []string{"3", "4", "5", "7"}, CorrectOption: "B",
		Explanation: "Subtract 3 from both sides: 2x = 8, then divide by 2: x = 4."},
	{Body: "Simplify 3(x + 2) - x.", Options: []string{"2x + 2", "2x + 6", "4x + 6", "3x + 2"}, CorrectOption: "B",
		Explanation: "3(x + 2) = 3x + 6, and 3x + 6 - x = 2x + 6."},
	{Body: "What is the slope of the line y = -2x + 5?", Options: []string{"5", "2", "-2", "-5"}, CorrectOption: "C",
		Explanation: "In y = mx + b the slope is m, so the slope is -2."},
	{Body: "Solve the system x + y = 10 and x - y = 2. What is x?", Options: []string{"4", "5", "6", "8"}, CorrectOption: "C",
		Explanation: "Adding the equations gives 2x = 12, so x = 6 (and y = 4)."},
	{Body: "Which value of x makes x² - 9 = 0 true and positive?", Options: []string{"1", "3", "9", "81"}, CorrectOption: "B",
		Explanation: "x² = 9 gives x = 3 or x = -3; the positive one is 3."},
	{Body: "Factor x² + 5x + 6.", Options: []string{"(x + 1)(x + 6)", "(x + 2)(x + 3)", "(x - 2)(x - 3)", "(x + 5)(x + 1)"}, CorrectOption: "B",
		Explanation: "2 and 3 multiply to 6 and add up to 5, so x² + 5x + 6 = (x + 2)(x + 3)."},
	{Body: "If f(x) = 3x - 1, what is f(4)?", Options: []string{"7", "11", "12", "13"}, CorrectOption: "B",
		Explanation: "f(4) = 3 · 4 - 1 = 12 - 1 = 11."},
	{Body: "Solve 5 - 2x > 1.", Options: []string{"x > 2", "x < 2", "x > -2", "x < -2"}, CorrectOption: "B",
		Explanation: "-2x > -4. Dividing by a negative number flips the sign: x < 2."},
	{Body: "What is 2³ · 2²?", Options: []string{"2⁵", "2⁶", "4⁵", "4⁶", "2¹"}, CorrectOption: "A",
		Explanation: "Same base, so add the exponents: 2³ · 2² = 2⁵ = 32."},
	{Body: "A shop sells pens for Rp 3.000 each. Andi pays Rp 20.000 and gets Rp 2.000 change. How many pens did he buy?",
		Options: []string{"4", "5", "6", "7"}, CorrectOption: "C",
		Explanation: "He spent 20.000 - 2.000 = 18.000, and 18.000 / 3.000 = 6 pens."},
}

// seedDemoTryout adds a tryout with 10 questions for course 1, once.
func (s *Store) seedDemoTryout(ctx context.Context) error {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM tryouts WHERE title = $1)`, demoTryoutTitle).Scan(&exists); err != nil {
		return fmt.Errorf("check demo tryout: %w", err)
	}
	if exists {
		return nil
	}
	return s.withTx(ctx, func(tx *sql.Tx) error {
		var tryoutID int64
		err := tx.QueryRowContext(ctx,
			`INSERT INTO tryouts (course_id, title, duration_minutes, question_count, pass_score) VALUES (1, $1, 15, $2, 70) RETURNING id`,
			demoTryoutTitle, len(demoQuestions)).Scan(&tryoutID)
		if err != nil {
			return fmt.Errorf("insert demo tryout: %w", err)
		}
		for i, q := range demoQuestions {
			q.TryoutID, q.Position = tryoutID, i+1
			if err := createQuestion(ctx, tx, &q); err != nil {
				return fmt.Errorf("insert demo question %d: %w", i+1, err)
			}
		}
		return nil
	})
}
