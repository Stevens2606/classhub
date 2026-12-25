<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesContentService;
use App\Models\Certificate;
use App\Models\Course;
use App\Services\CourseProgress;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CertificateController extends Controller
{
    use HandlesContentService;

    public function __construct(private readonly CourseProgress $progress)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $certificates = Certificate::with('user')
            ->where('user_id', $request->user()->id)
            ->latest('issued_at')
            ->get()
            ->map(fn (Certificate $c) => $c->present());

        return response()->json(['data' => $certificates]);
    }

    /**
     * Issues the certificate once the course is completed (see CourseProgress), or returns the
     * one already issued. 422 with the progress when the student is not there yet.
     */
    public function claim(Request $request, Course $course): JsonResponse
    {
        $user = $request->user();
        if (! $user->hasPaidFor($course->id)) {
            return response()->json(['message' => 'Enroll in this course to access its content.'], 403);
        }
        $existing = Certificate::where('user_id', $user->id)->where('course_id', $course->id)->first();
        if ($existing) {
            return response()->json(['data' => $existing->present()]);
        }

        return $this->guardContent(function () use ($user, $course) {
            $progress = $this->progress->for($user, $course);
            if (! $progress['certificate_eligible']) {
                return response()->json([
                    'message' => 'Finish every material and pass every tryout of this course first.',
                    'progress' => $progress,
                ], 422);
            }

            try {
                $certificate = Certificate::create([
                    'code' => Certificate::newCode(),
                    'user_id' => $user->id,
                    'course_id' => $course->id,
                    'student_name' => $user->name,
                    'course_title' => $course->title,
                    'score' => CourseProgress::averageScore($progress),
                    'issued_at' => now(),
                ]);
            } catch (UniqueConstraintViolationException) {
                // A parallel claim won the race: return that certificate.
                $certificate = Certificate::where('user_id', $user->id)->where('course_id', $course->id)->firstOrFail();

                return response()->json(['data' => $certificate->present()]);
            }

            return response()->json(['data' => $certificate->present()], 201);
        }, 'Course content is temporarily unavailable. Please try again later.');
    }

    /** Public: anyone holding the code can check that the certificate is real. */
    public function show(string $code): JsonResponse
    {
        $certificate = Certificate::with('user')->where('code', strtoupper($code))->first();
        if (! $certificate) {
            return response()->json(['message' => 'Certificate not found.'], 404);
        }

        return response()->json(['data' => $certificate->present()]);
    }
}
