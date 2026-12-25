<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/**
 * Client for the Go content microservice. Only this API talks to it, using a shared internal key.
 * Every method throws ConnectionException when the service is unreachable and
 * RequestException when it answers with an error status.
 */
class ContentServiceClient
{
    public function materials(int $courseId): array
    {
        return $this->request()->get('/materials', ['course_id' => $courseId])->throw()->json('data', []);
    }

    public function tryouts(int $courseId): array
    {
        return $this->request()->get('/tryouts', ['course_id' => $courseId])->throw()->json('data', []);
    }

    /**
     * One student's attempts used and best score for every tryout of a course.
     *
     * @return list<array{tryout_id: int, attempts_used: int, best_score: int|null}>
     */
    public function courseResults(int $courseId, int $userId): array
    {
        return $this->request()->get("/courses/{$courseId}/results", ['user_id' => $userId])->throw()->json('data', []);
    }

    public function tryout(int $tryoutId): array
    {
        return $this->request()->get("/tryouts/{$tryoutId}")->throw()->json('data', []);
    }

    /**
     * Starts an attempt, or returns the user's attempt that is still running.
     *
     * @return array{data: array, created: bool}
     */
    public function startAttempt(int $tryoutId, int $userId): array
    {
        $response = $this->request()->post("/tryouts/{$tryoutId}/attempts", ['user_id' => $userId])->throw();

        return ['data' => $response->json('data', []), 'created' => $response->status() === 201];
    }

    public function attempt(int $attemptId): array
    {
        return $this->request()->get("/attempts/{$attemptId}")->throw()->json('data', []);
    }

    public function saveAnswer(int $attemptId, int $questionId, string $chosenOption): array
    {
        return $this->request()
            ->put("/attempts/{$attemptId}/answers", ['question_id' => $questionId, 'chosen_option' => $chosenOption])
            ->throw()
            ->json('data', []);
    }

    public function submitAttempt(int $attemptId): array
    {
        return $this->request()->post("/attempts/{$attemptId}/submit")->throw()->json('data', []);
    }

    public function leaderboard(int $tryoutId): array
    {
        return $this->request()->get("/tryouts/{$tryoutId}/leaderboard")->throw()->json('data', []);
    }

    // ---------- content management (admin and instructor panel) ----------

    public function createMaterial(int $courseId, array $material): array
    {
        return $this->request()->post('/materials', ['course_id' => $courseId] + $material)->throw()->json('data', []);
    }

    /** The content service refuses (404) a material that belongs to another course. */
    public function updateMaterial(int $courseId, int $materialId, array $material): array
    {
        return $this->request()->put("/materials/{$materialId}", ['course_id' => $courseId] + $material)->throw()->json('data', []);
    }

    public function deleteMaterial(int $courseId, int $materialId): void
    {
        $this->request()->delete("/materials/{$materialId}?course_id={$courseId}")->throw();
    }

    /** Removes all materials and tryouts of a course at once; 409 if a tryout was taken. */
    public function deleteCourseContent(int $courseId): void
    {
        $this->request()->delete("/courses/{$courseId}/content")->throw();
    }

    public function createTryout(int $courseId, array $tryout): array
    {
        return $this->request()->post('/tryouts', ['course_id' => $courseId, 'question_count' => 0] + $tryout)->throw()->json('data', []);
    }

    public function updateTryout(int $courseId, int $tryoutId, array $tryout): array
    {
        return $this->request()->put("/tryouts/{$tryoutId}", ['course_id' => $courseId] + $tryout)->throw()->json('data', []);
    }

    /** Answers 409 when a student has already taken the tryout. */
    public function deleteTryout(int $courseId, int $tryoutId): void
    {
        $this->request()->delete("/tryouts/{$tryoutId}?course_id={$courseId}")->throw();
    }

    /**
     * Questions WITH answer keys: only for the course's instructor or an admin.
     * locked is true once students took the tryout: then only text and explanation may change.
     *
     * @return array{questions: array, locked: bool}
     */
    public function questions(int $tryoutId): array
    {
        $response = $this->request()->get("/tryouts/{$tryoutId}/questions")->throw();

        return ['questions' => $response->json('data', []), 'locked' => (bool) $response->json('locked', false)];
    }

    public function createQuestion(int $tryoutId, array $question): array
    {
        return $this->request()->post("/tryouts/{$tryoutId}/questions", $question)->throw()->json('data', []);
    }

    public function updateQuestion(int $tryoutId, int $questionId, array $question): array
    {
        return $this->request()->put("/tryouts/{$tryoutId}/questions/{$questionId}", $question)->throw()->json('data', []);
    }

    public function deleteQuestion(int $tryoutId, int $questionId): void
    {
        $this->request()->delete("/tryouts/{$tryoutId}/questions/{$questionId}")->throw();
    }

    private function request(): PendingRequest
    {
        return Http::withHeaders(['X-Internal-Key' => (string) config('classhub.content_service.key')])
            ->acceptJson()
            ->timeout(config('classhub.content_service.timeout'))
            ->baseUrl(rtrim(config('classhub.content_service.url'), '/'));
    }
}
