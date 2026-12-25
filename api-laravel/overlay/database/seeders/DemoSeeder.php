<?php

namespace Database\Seeders;

use App\Models\Course;
use App\Models\MaterialProgress;
use App\Models\Order;
use App\Models\Promo;
use App\Models\User;
use App\Services\ContentServiceClient;
use App\Services\OrderLifecycle;
use Illuminate\Database\Seeder;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;
use Throwable;

/**
 * Demo data in Indonesian: four accounts (one per role, two students), six courses with
 * materials and a ten-question tryout each, two promo codes, and a student who already
 * bought two courses.
 *
 * It only adds what is missing and never changes a row that exists, so it is safe to run again
 * and keeps whatever was changed in the admin panel. The entrypoint runs it on a new database.
 */
class DemoSeeder extends Seeder
{
    /** Passwords are set only when the account is created; they are shown in the README. */
    public const ACCOUNTS = [
        'admin' => ['email' => 'admin@classhub.test', 'name' => 'Admin ClassHub', 'password' => 'admin12345', 'role' => User::ADMIN],
        'instructor' => ['email' => 'pengajar@classhub.test', 'name' => 'Budi Santoso', 'password' => 'pengajar123', 'role' => User::INSTRUCTOR],
        'student' => ['email' => 'siswa@classhub.test', 'name' => 'Rina Wulandari', 'password' => 'siswa12345', 'role' => User::STUDENT],
        'student2' => ['email' => 'siswa2@classhub.test', 'name' => 'Andi Pratama', 'password' => 'siswa12345', 'role' => User::STUDENT],
    ];

    /** The content service may still be starting when the API seeds: wait up to about a minute. */
    public int $contentAttempts = 30;

    public int $contentDelaySeconds = 2;

    public function __construct(
        private readonly ContentServiceClient $content,
        private readonly OrderLifecycle $lifecycle,
    ) {
    }

    public function run(): void
    {
        $created = [];
        $users = [];
        foreach (self::ACCOUNTS as $key => $account) {
            [$users[$key], $created[$key]] = $this->account($account);
        }
        $catalog = require __DIR__.'/data/demo_catalog.php';

        $courses = array_map(fn (array $entry) => $this->course($entry, $users['instructor']), $catalog);
        $this->promos();
        $materialIds = $this->content($catalog, $courses);

        // The students' purchases and progress are part of creating them, so a refund or a
        // cleared mark later is not undone by running the seeder again.
        if ($created['student']) {
            $this->paidOrder($users['student'], $courses[0]);
            $this->paidOrder($users['student'], $courses[2]);
            foreach (array_slice($materialIds[$courses[0]->id] ?? [], 0, 2) as $materialId) {
                MaterialProgress::create([
                    'user_id' => $users['student']->id, 'course_id' => $courses[0]->id,
                    'material_id' => $materialId, 'completed_at' => now(),
                ]);
            }
        }
        if ($created['student2']) {
            $this->paidOrder($users['student2'], $courses[1]);
        }
    }

    /** @return array{0: User, 1: bool} the account and whether it was created now */
    private function account(array $a): array
    {
        $user = User::where('email', $a['email'])->first();
        if ($user) {
            return [$user, false];
        }
        $user = User::create(['name' => $a['name'], 'email' => $a['email'], 'password' => $a['password']]);
        $user->forceFill(['role' => $a['role'], 'email_verified_at' => now()])->save();

        return [$user, true];
    }

    private function course(array $entry, User $instructor): Course
    {
        $course = Course::firstOrNew(['title' => $entry['title']]);
        if (! $course->exists) {
            $course->fill(['description' => $entry['description'], 'price' => $entry['price']]);
            $course->forceFill(['status' => $entry['status'], 'instructor_id' => $instructor->id])->save();
        }

        return $course;
    }

    private function promos(): void
    {
        Promo::firstOrCreate(['code' => 'WELCOME10'], ['type' => 'percent', 'value' => 10, 'max_uses' => 100]);
        Promo::firstOrCreate(['code' => 'HEMAT25K'], ['type' => 'fixed', 'value' => 25000, 'max_uses' => 50]);
    }

    /**
     * Adds materials, a tryout and its questions to every course that has no content yet, and
     * returns the material ids per course. Without the content service the accounts and courses
     * are still seeded; running the seeder again later adds the content.
     *
     * @return array<int, list<int>>
     */
    private function content(array $catalog, array $courses): array
    {
        if (! $this->waitForContentService($courses[0]->id)) {
            $this->warn('Demo content skipped: the content service is not reachable. Run "php artisan db:seed" again later to add it.');

            return [];
        }

        $ids = [];
        foreach ($catalog as $i => $entry) {
            $course = $courses[$i];
            try {
                $materials = $this->content->materials($course->id);
                if ($materials === [] && $this->content->tryouts($course->id) === []) {
                    $materials = $this->fill($course, $entry);
                }
                $ids[$course->id] = array_map(fn (array $m) => (int) $m['id'], $materials);
            } catch (Throwable $e) {
                $this->warn("Demo content for \"{$course->title}\" failed: {$e->getMessage()}");
            }
        }

        return $ids;
    }

    /** All or nothing: content added before a failure is removed again, so a later run starts clean. */
    private function fill(Course $course, array $entry): array
    {
        try {
            $materials = [];
            foreach ($entry['materials'] as $position => $material) {
                $materials[] = $this->content->createMaterial($course->id, $material + ['position' => $position + 1]);
            }

            $questions = $entry['tryout']['questions'];
            unset($entry['tryout']['questions']);
            $tryout = $this->content->createTryout($course->id, $entry['tryout']);
            foreach ($questions as $position => $question) {
                $this->content->createQuestion((int) $tryout['id'], $question + ['position' => $position + 1]);
            }

            return $materials;
        } catch (Throwable $e) {
            try {
                $this->content->deleteCourseContent($course->id);
            } catch (Throwable $cleanup) {
                Log::warning("Could not remove the partial demo content of course {$course->id}: {$cleanup->getMessage()}");
            }
            throw $e;
        }
    }

    /** Waits while the service cannot be reached or answers 5xx; any other answer is final. */
    private function waitForContentService(int $courseId): bool
    {
        for ($attempt = 1; $attempt <= $this->contentAttempts; $attempt++) {
            try {
                $this->content->materials($courseId);

                return true;
            } catch (RequestException $e) {
                if ($e->response->status() < 500) {
                    $this->warn("The content service refused the request ({$e->response->status()}). Check CONTENT_SERVICE_KEY.");

                    return false;
                }
            } catch (ConnectionException) {
                // Still starting: try again.
            }
            if ($attempt < $this->contentAttempts) {
                Sleep::for($this->contentDelaySeconds)->seconds();
            }
        }

        return false;
    }

    /** A paid order made the normal way (opened, then paid), so its history looks real. */
    private function paidOrder(User $student, Course $course): void
    {
        $order = Order::create([
            'order_code' => 'CH-'.Str::upper(Str::random(10)),
            'user_id' => $student->id,
            'course_id' => $course->id,
            'original_amount' => $course->price,
            'discount_amount' => 0,
            'gross_amount' => $course->price,
            'status' => Order::PENDING,
            'expires_at' => now()->addHours(Order::PAYMENT_WINDOW_HOURS),
        ]);
        $this->lifecycle->opened($order);
        $this->lifecycle->transition($order, Order::PAID, OrderLifecycle::SOURCE_SIMULATOR);
    }

    private function warn(string $message): void
    {
        Log::warning($message);
        $this->command?->warn($message);
    }
}
