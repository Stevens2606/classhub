<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesContentService;
use App\Models\Course;
use App\Models\MaterialProgress;
use App\Models\Order;
use App\Services\ContentServiceClient;
use App\Services\CourseProgress;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/** A student's progress: materials marked as done, per course and on the dashboard. */
class LearningController extends Controller
{
    use HandlesContentService;

    private const UNAVAILABLE = 'Course content is temporarily unavailable. Please try again later.';

    public function __construct(
        private readonly ContentServiceClient $content,
        private readonly CourseProgress $progress,
    ) {
    }

    public function progress(Request $request, Course $course): JsonResponse
    {
        if (! $request->user()->hasPaidFor($course->id)) {
            return $this->notEnrolled();
        }

        return $this->guardContent(
            fn () => response()->json(['data' => $this->progress->for($request->user(), $course)]),
            self::UNAVAILABLE,
        );
    }

    /** Marks a material as done. Doing it twice changes nothing. */
    public function complete(Request $request, Course $course, int $material): JsonResponse
    {
        return $this->withOwnMaterial($request, $course, $material, function () use ($request, $course, $material) {
            try {
                MaterialProgress::firstOrCreate(
                    ['user_id' => $request->user()->id, 'material_id' => $material],
                    ['course_id' => $course->id, 'completed_at' => now()],
                );
            } catch (UniqueConstraintViolationException) {
                // A parallel request (double click, second tab) marked it first: same result.
            }

            return response()->json(['data' => $this->progress->for($request->user(), $course)]);
        });
    }

    public function uncomplete(Request $request, Course $course, int $material): JsonResponse
    {
        return $this->withOwnMaterial($request, $course, $material, function () use ($request, $course, $material) {
            MaterialProgress::where('user_id', $request->user()->id)->where('material_id', $material)->delete();

            return response()->json(['data' => $this->progress->for($request->user(), $course)]);
        });
    }

    /**
     * The student dashboard: every course the student owns with its progress. If the content
     * service is down, the courses are still listed, with progress null.
     */
    public function dashboard(Request $request): JsonResponse
    {
        $user = $request->user();
        $courseIds = Order::where('user_id', $user->id)->where('status', Order::PAID)->distinct()->pluck('course_id');
        $courses = Course::whereIn('id', $courseIds)->orderBy('title')->get();

        $data = $courses->map(function (Course $course) use ($user) {
            try {
                $progress = $this->progress->for($user, $course);
            } catch (ConnectionException|RequestException $e) {
                Log::warning('Content service unavailable for the dashboard: '.$e->getMessage());
                $progress = null;
            }

            return ['course' => $course->only(['id', 'title', 'description', 'thumbnail_url']), 'progress' => $progress];
        });

        return response()->json(['data' => $data]);
    }

    /** Runs $action only for an enrolled student and a material that belongs to this course. */
    private function withOwnMaterial(Request $request, Course $course, int $material, callable $action): JsonResponse
    {
        if (! $request->user()->hasPaidFor($course->id)) {
            return $this->notEnrolled();
        }

        return $this->guardContent(function () use ($course, $material, $action) {
            $ids = array_map(fn (array $m) => (int) $m['id'], $this->content->materials($course->id));
            if (! in_array($material, $ids, true)) {
                return response()->json(['message' => 'Not found.'], 404);
            }

            return $action();
        }, self::UNAVAILABLE);
    }

    private function notEnrolled(): JsonResponse
    {
        return response()->json(['message' => 'Enroll in this course to access its content.'], 403);
    }
}
