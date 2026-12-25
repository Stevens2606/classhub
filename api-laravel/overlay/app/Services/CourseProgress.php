<?php

namespace App\Services;

use App\Models\Certificate;
use App\Models\Course;
use App\Models\MaterialProgress;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;

/**
 * A student's progress in one course: materials done, the best score in each tryout against
 * its pass score, and whether that earns the certificate.
 *
 * Certificate rule: every material is done and every tryout is passed (best score at least the
 * tryout's pass score). A tryout without questions cannot be taken, so it is left out.
 * A course needs at least one material or tryout to award one.
 */
class CourseProgress
{
    public function __construct(private readonly ContentServiceClient $content)
    {
    }

    /**
     * @throws ConnectionException|RequestException when the content service is unavailable
     */
    public function for(User $user, Course $course): array
    {
        $materialIds = array_map(fn (array $m) => (int) $m['id'], $this->content->materials($course->id));
        $done = MaterialProgress::where('user_id', $user->id)
            ->where('course_id', $course->id)
            ->whereIn('material_id', $materialIds) // deleted materials no longer count
            ->pluck('material_id')
            ->map(fn ($id) => (int) $id)
            ->values()
            ->all();

        $tryouts = $this->tryouts($user, $course);
        $total = count($materialIds);
        $passed = count(array_filter($tryouts, fn (array $t) => $t['passed']));
        $eligible = ($total + count($tryouts)) > 0 && count($done) === $total && $passed === count($tryouts);

        return [
            'materials_total' => $total,
            'materials_done' => count($done),
            // Rounded down, so 100 means really everything; null when there are no materials.
            'percent' => $total > 0 ? intdiv(count($done) * 100, $total) : null,
            'completed_material_ids' => $done,
            'tryouts' => $tryouts,
            'tryouts_passed' => $passed,
            'certificate_eligible' => $eligible,
            'certificate' => Certificate::where('user_id', $user->id)->where('course_id', $course->id)->value('code'),
        ];
    }

    /** The average of the best scores, for the certificate; null for a course without tryouts. */
    public static function averageScore(array $progress): ?int
    {
        $scores = array_filter(array_column($progress['tryouts'], 'best_score'), fn ($s) => $s !== null);

        return $scores ? (int) round(array_sum($scores) / count($scores)) : null;
    }

    private function tryouts(User $user, Course $course): array
    {
        $results = collect($this->content->courseResults($course->id, $user->id))->keyBy('tryout_id');

        $takeable = array_filter($this->content->tryouts($course->id), fn (array $t) => (int) ($t['question_count'] ?? 0) > 0);

        return array_values(array_map(function (array $t) use ($results) {
            $result = $results->get($t['id'], []);
            $best = isset($result['best_score']) ? (int) $result['best_score'] : null;
            $max = (int) ($t['max_attempts'] ?? 0);
            $used = (int) ($result['attempts_used'] ?? 0);
            $pass = (int) ($t['pass_score'] ?? 0);

            return [
                'id' => (int) $t['id'],
                'title' => $t['title'],
                'pass_score' => $pass,
                'max_attempts' => $max,
                'attempts_used' => $used,
                'attempts_left' => $max > 0 ? max(0, $max - $used) : null, // null = no limit
                'best_score' => $best,
                'passed' => $best !== null && $best >= $pass,
                // A running attempt can always be resumed, even when no attempts are left.
                'active' => (bool) ($result['active'] ?? false),
            ];
        }, $takeable));
    }
}
