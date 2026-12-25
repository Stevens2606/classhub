<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesContentService;
use App\Models\User;
use App\Services\ContentServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Taking a tryout. The Go content service stores attempts and grades them; this controller decides
 * who may do what: the user id always comes from the token, only paying students get in,
 * and an attempt is only visible to the student who started it.
 */
class TryoutController extends Controller
{
    use HandlesContentService;

    public function __construct(private readonly ContentServiceClient $content)
    {
    }

    public function start(Request $request, int $tryout): JsonResponse
    {
        return $this->guard(function () use ($request, $tryout) {
            $course = $this->content->tryout($tryout)['course_id'] ?? 0;
            if (! $request->user()->hasPaidFor((int) $course)) {
                return $this->notEnrolled();
            }

            $result = $this->content->startAttempt($tryout, $request->user()->id);

            return response()->json(['data' => $result['data']], $result['created'] ? 201 : 200);
        });
    }

    public function show(Request $request, int $attempt): JsonResponse
    {
        return $this->guard(fn () => $this->withOwnAttempt($request, $attempt,
            fn (array $data) => response()->json(['data' => $data])));
    }

    public function answer(Request $request, int $attempt): JsonResponse
    {
        $input = $request->validate([
            'question_id' => ['required', 'integer', 'min:1'],
            'chosen_option' => ['required', 'string', 'regex:/^[A-Ea-e]$/'],
        ]);

        return $this->guard(fn () => $this->withOwnAttempt($request, $attempt,
            fn () => response()->json(['data' => $this->content->saveAnswer(
                $attempt, (int) $input['question_id'], strtoupper($input['chosen_option'])
            )])));
    }

    public function submit(Request $request, int $attempt): JsonResponse
    {
        return $this->guard(fn () => $this->withOwnAttempt($request, $attempt,
            fn () => response()->json(['data' => $this->content->submitAttempt($attempt)])));
    }

    public function leaderboard(Request $request, int $tryout): JsonResponse
    {
        return $this->guard(function () use ($request, $tryout) {
            $course = $this->content->tryout($tryout)['course_id'] ?? 0;
            if (! $request->user()->hasPaidFor((int) $course)) {
                return $this->notEnrolled();
            }

            $rows = $this->content->leaderboard($tryout);
            // The content service only knows user ids; show names, never emails.
            $names = User::whereIn('id', array_column($rows, 'user_id'))->pluck('name', 'id');

            return response()->json(['data' => array_map(fn (array $row) => [
                'rank' => $row['rank'],
                'name' => $names[$row['user_id']] ?? 'Unknown student',
                'is_me' => (int) $row['user_id'] === (int) $request->user()->id,
                'score' => $row['score'],
                'correct_count' => $row['correct_count'],
                'submitted_at' => $row['submitted_at'],
            ], $rows)]);
        });
    }

    /**
     * Loads the attempt and runs $next only if it belongs to the current user and they still
     * have access to the course. Someone else's attempt answers 404, so ids cannot be probed.
     */
    private function withOwnAttempt(Request $request, int $attemptId, callable $next): JsonResponse
    {
        $attempt = $this->content->attempt($attemptId);

        if ((int) ($attempt['user_id'] ?? 0) !== (int) $request->user()->id) {
            return response()->json(['message' => 'Attempt not found.'], 404);
        }
        if (! $request->user()->hasPaidFor((int) ($attempt['course_id'] ?? 0))) {
            return $this->notEnrolled();
        }

        return $next($attempt);
    }

    private function guard(callable $action): JsonResponse
    {
        return $this->guardContent($action, 'Tryouts are temporarily unavailable. Please try again later.');
    }

    private function notEnrolled(): JsonResponse
    {
        return response()->json(['message' => 'Enroll in this course to access its content.'], 403);
    }
}
