<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Concerns\HandlesContentService;
use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Services\ContentServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Materials, tryouts and tryout questions of one course, stored in the Go content service.
 * Every action first checks that the user may manage the course; the content service then
 * refuses any material, tryout or question id that belongs to another course or tryout.
 */
class ContentController extends Controller
{
    use HandlesContentService;

    private const UNAVAILABLE = 'Course content is temporarily unavailable. Please try again later.';

    private const DEFAULT_PASS_SCORE = 70;

    private const MAX_ATTEMPTS_LIMIT = 20;

    public function __construct(private readonly ContentServiceClient $content)
    {
    }

    // ---------- materials ----------

    public function materials(Course $course): JsonResponse
    {
        return $this->forCourse($course, fn () => response()->json(['data' => $this->content->materials($course->id)]));
    }

    public function storeMaterial(Request $request, Course $course): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateMaterial($request);

        return $this->guard(fn () => response()->json(['data' => $this->content->createMaterial($course->id, $data)], 201));
    }

    public function updateMaterial(Request $request, Course $course, int $material): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateMaterial($request, update: true);

        return $this->guard(fn () => response()->json(['data' => $this->content->updateMaterial($course->id, $material, $data)]));
    }

    public function destroyMaterial(Course $course, int $material): JsonResponse
    {
        return $this->forCourse($course, function () use ($course, $material) {
            $this->content->deleteMaterial($course->id, $material);

            return response()->json(null, 204);
        });
    }

    // ---------- tryouts ----------

    public function tryouts(Course $course): JsonResponse
    {
        return $this->forCourse($course, fn () => response()->json(['data' => $this->content->tryouts($course->id)]));
    }

    public function storeTryout(Request $request, Course $course): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateTryout($request);

        return $this->guard(fn () => response()->json(['data' => $this->content->createTryout($course->id, $data)], 201));
    }

    /** max_attempts and pass_score keep their current value when the request leaves them out. */
    public function updateTryout(Request $request, Course $course, int $tryout): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateTryout($request, update: true);

        return $this->forTryout($course, $tryout, fn (array $current) => response()->json([
            'data' => $this->content->updateTryout($course->id, $tryout, $data + [
                'max_attempts' => (int) ($current['max_attempts'] ?? 0),
                'pass_score' => (int) ($current['pass_score'] ?? self::DEFAULT_PASS_SCORE),
            ]),
        ]));
    }

    public function destroyTryout(Course $course, int $tryout): JsonResponse
    {
        return $this->forCourse($course, function () use ($course, $tryout) {
            $this->content->deleteTryout($course->id, $tryout);

            return response()->json(null, 204);
        });
    }

    // ---------- questions (with answer keys) ----------

    public function questions(Course $course, int $tryout): JsonResponse
    {
        return $this->forTryout($course, $tryout, fn (array $t) => response()->json([
            'data' => ['tryout' => $t] + $this->content->questions($tryout),
        ]));
    }

    public function storeQuestion(Request $request, Course $course, int $tryout): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateQuestion($request);

        return $this->forTryout($course, $tryout,
            fn () => response()->json(['data' => $this->content->createQuestion($tryout, $data)], 201));
    }

    public function updateQuestion(Request $request, Course $course, int $tryout, int $question): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validateQuestion($request, update: true);

        return $this->forTryout($course, $tryout,
            fn () => response()->json(['data' => $this->content->updateQuestion($tryout, $question, $data)]));
    }

    public function destroyQuestion(Course $course, int $tryout, int $question): JsonResponse
    {
        return $this->forTryout($course, $tryout, function () use ($tryout, $question) {
            $this->content->deleteQuestion($tryout, $question);

            return response()->json(null, 204);
        });
    }

    // ---------- helpers ----------

    private function guard(callable $action): JsonResponse
    {
        return $this->guardContent($action, self::UNAVAILABLE);
    }

    private function forCourse(Course $course, callable $action): JsonResponse
    {
        Gate::authorize('manage', $course);

        return $this->guard($action);
    }

    /** Runs $action only if the tryout really belongs to this course (otherwise 404). */
    private function forTryout(Course $course, int $tryoutId, callable $action): JsonResponse
    {
        Gate::authorize('manage', $course);

        return $this->guard(function () use ($course, $tryoutId, $action) {
            $tryout = $this->content->tryout($tryoutId);
            if ((int) ($tryout['course_id'] ?? 0) !== $course->id) {
                return response()->json(['message' => 'Not found.'], 404);
            }

            return $action($tryout);
        });
    }

    /** An update replaces the whole row, so position is required there (it would become 0). */
    private function validateMaterial(Request $request, bool $update = false): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'type' => ['required', Rule::in(['pdf', 'video', 'article'])],
            'url' => ['required', 'string', 'max:2000', 'url:http,https'],
            'position' => [$update ? 'required' : 'sometimes', 'integer', 'min:0', 'max:10000'],
        ]);
    }

    /** max_attempts 0 means no limit. A new tryout defaults to no limit and a pass score of 70. */
    private function validateTryout(Request $request, bool $update = false): array
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'duration_minutes' => ['required', 'integer', 'min:1', 'max:300'],
            'max_attempts' => ['sometimes', 'integer', 'min:0', 'max:'.self::MAX_ATTEMPTS_LIMIT],
            'pass_score' => ['sometimes', 'integer', 'min:0', 'max:100'],
        ]);

        return $update ? $data : $data + ['max_attempts' => 0, 'pass_score' => self::DEFAULT_PASS_SCORE];
    }

    private function validateQuestion(Request $request, bool $update = false): array
    {
        $data = $request->validate([
            'body' => ['required', 'string', 'max:5000'],
            'options' => ['required', 'array', 'min:4', 'max:5'],
            'options.*' => ['required', 'string', 'max:1000'],
            'correct_option' => ['required', 'string', 'regex:/^[A-Ea-e]$/'],
            'explanation' => ['nullable', 'string', 'max:5000'],
            'position' => [$update ? 'required' : 'sometimes', 'integer', 'min:0', 'max:10000'],
        ]);

        $data['correct_option'] = strtoupper($data['correct_option']);
        if (ord($data['correct_option']) - ord('A') >= count($data['options'])) {
            abort(response()->json([
                'message' => 'The correct option must be one of the given options.',
                'errors' => ['correct_option' => ['The correct option must be one of the given options.']],
            ], 422));
        }
        $data['options'] = array_values($data['options']);
        $data['explanation'] ??= '';

        return $data;
    }
}
