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

    private function request(): PendingRequest
    {
        return Http::withHeaders(['X-Internal-Key' => (string) config('classhub.content_service.key')])
            ->acceptJson()
            ->timeout(config('classhub.content_service.timeout'))
            ->baseUrl(rtrim(config('classhub.content_service.url'), '/'));
    }
}
