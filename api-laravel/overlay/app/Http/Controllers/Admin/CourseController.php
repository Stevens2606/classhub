<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Concerns\HandlesContentService;
use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Order;
use App\Models\User;
use App\Services\ContentServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Course management for admins (every course) and instructors (their own courses only).
 */
class CourseController extends Controller
{
    use HandlesContentService;

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $courses = Course::with('instructor:id,name')
            ->withCount(['orders as paid_orders_count' => fn ($q) => $q->where('status', Order::PAID)])
            ->when(! $user->isAdmin(), fn ($q) => $q->where('instructor_id', $user->id))
            ->latest('id')
            ->get()
            ->map(fn (Course $course) => $this->present($course));

        return response()->json(['data' => $courses]);
    }

    public function show(Course $course): JsonResponse
    {
        Gate::authorize('manage', $course);

        return response()->json(['data' => $this->present($this->withDetails($course))]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $user = $request->user();

        $course = new Course($data);
        // Instructors always own what they create; an admin may assign an instructor.
        $course->instructor_id = $user->isAdmin() ? ($data['instructor_id'] ?? null) : $user->id;
        $course->save();

        return response()->json(['data' => $this->present($this->withDetails($course))], 201);
    }

    public function update(Request $request, Course $course): JsonResponse
    {
        Gate::authorize('manage', $course);
        $data = $this->validated($request, $course);

        $course->fill($data);
        if ($request->user()->isAdmin() && array_key_exists('instructor_id', $data)) {
            $course->instructor_id = $data['instructor_id'];
        }
        $course->save();

        return response()->json(['data' => $this->present($this->withDetails($course))]);
    }

    /**
     * A course that someone has ordered is never deleted (set it to draft instead).
     * Its materials and tryouts are removed from the content service first, in one transaction
     * there; if that fails, nothing is removed and the course stays.
     */
    public function destroy(Course $course, ContentServiceClient $content): JsonResponse
    {
        Gate::authorize('manage', $course);

        if ($course->orders()->exists()) {
            return response()->json([
                'message' => 'This course already has orders. Set it to draft to hide it instead.',
            ], 409);
        }

        return $this->guardContent(function () use ($course, $content) {
            $content->deleteCourseContent($course->id);
            $course->delete();

            return response()->json(null, 204);
        }, 'Course content could not be removed right now. Please try again later.');
    }

    private function validated(Request $request, ?Course $course = null): array
    {
        $required = $course ? 'sometimes' : 'required';

        return $request->validate([
            'title' => [$required, 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:5000'],
            'price' => [$required, 'integer', 'min:0', 'max:100000000'],
            'thumbnail_url' => ['nullable', 'string', 'max:500', 'url:http,https'],
            'status' => [$required, Rule::in(Course::STATUSES)],
            'instructor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('role', User::INSTRUCTOR)],
        ]);
    }

    private function withDetails(Course $course): Course
    {
        return $course->load('instructor:id,name')
            ->loadCount(['orders as paid_orders_count' => fn ($q) => $q->where('status', Order::PAID)]);
    }

    private function present(Course $course): array
    {
        return [
            'id' => $course->id,
            'title' => $course->title,
            'description' => $course->description,
            'price' => $course->price,
            'thumbnail_url' => $course->thumbnail_url,
            'status' => $course->status,
            'instructor' => $course->instructor?->only(['id', 'name']),
            'paid_orders_count' => (int) $course->paid_orders_count,
            'created_at' => $course->created_at,
            'updated_at' => $course->updated_at,
        ];
    }
}
