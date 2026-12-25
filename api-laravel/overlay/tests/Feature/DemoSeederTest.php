<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\MaterialProgress;
use App\Models\Order;
use App\Models\Promo;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;
use Tests\TestCase;

class DemoSeederTest extends TestCase
{
    use RefreshDatabase;

    /** What the fake content service stores: materials and tryouts per course, questions per tryout. */
    private array $materials = [];

    private array $tryouts = [];

    private array $questions = [];

    private int $nextId = 1;

    /** When set, adding a question fails once, after this many questions were created (a crash mid-way). */
    private ?int $failAfterQuestions = null;

    private int $questionsCreated = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Sleep::fake();
        Http::fake(fn (Request $request) => $this->contentService($request));
    }

    private function contentService(Request $request)
    {
        $path = parse_url($request->url(), PHP_URL_PATH);
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);
        $course = (int) ($query['course_id'] ?? $request['course_id'] ?? 0);

        if ($request->method() === 'POST' && str_ends_with($path, '/questions') && $this->failAfterQuestions !== null
            && $this->questionsCreated >= $this->failAfterQuestions) {
            $this->failAfterQuestions = null;

            return Http::response(['error' => 'down'], 503);
        }
        if ($request->method() === 'POST' && str_ends_with($path, '/questions')) {
            $this->questionsCreated++;
        }
        if ($request->method() === 'DELETE' && preg_match('#^/courses/(\d+)/content$#', $path, $m) === 1) {
            unset($this->materials[(int) $m[1]], $this->tryouts[(int) $m[1]]);

            return Http::response(null, 204);
        }

        return match (true) {
            $request->method() === 'GET' && $path === '/materials' => Http::response(['data' => $this->materials[$course] ?? []]),
            $request->method() === 'GET' && $path === '/tryouts' => Http::response(['data' => $this->tryouts[$course] ?? []]),
            $request->method() === 'POST' && $path === '/materials' => Http::response(['data' => $this->materials[$course][] = ['id' => $this->nextId++] + $request->data()], 201),
            $request->method() === 'POST' && $path === '/tryouts' => Http::response(['data' => $this->tryouts[$course][] = ['id' => $this->nextId++] + $request->data()], 201),
            $request->method() === 'POST' && preg_match('#^/tryouts/(\d+)/questions$#', $path, $m) === 1 => Http::response(['data' => $this->questions[(int) $m[1]][] = ['id' => $this->nextId++] + $request->data()], 201),
            default => Http::response(['error' => 'not found'], 404),
        };
    }

    private function seedDemo(): void
    {
        config(['classhub.seed_demo_data' => true]);
        $this->seed(DatabaseSeeder::class);
    }

    public function test_it_seeds_one_account_per_role_and_two_students(): void
    {
        $this->seedDemo();

        foreach (DemoSeeder::ACCOUNTS as $account) {
            $user = User::where('email', $account['email'])->firstOrFail();
            $this->assertSame($account['role'], $user->role);
            $this->assertNotNull($user->email_verified_at, "{$account['email']} can log in right away");
            $this->assertTrue(Hash::check($account['password'], $user->password));
        }
        $this->assertSame(2, User::where('role', User::STUDENT)->count());
        $this->assertSame(['HEMAT25K', 'WELCOME10'], Promo::orderBy('code')->pluck('code')->all());
    }

    public function test_it_seeds_six_indonesian_courses_with_materials_and_ten_questions_each(): void
    {
        $this->seedDemo();
        $instructor = User::where('email', 'pengajar@classhub.test')->first();

        $this->assertSame(6, Course::count());
        $this->assertSame(5, Course::published()->count());
        $this->assertSame(6, Course::where('instructor_id', $instructor->id)->count());
        foreach (Course::all() as $course) {
            $this->assertCount(3, $this->materials[$course->id], $course->title);
            $this->assertCount(1, $this->tryouts[$course->id], $course->title);
            $tryout = $this->tryouts[$course->id][0];
            $this->assertCount(10, $this->questions[$tryout['id']], $course->title);
            $this->assertArrayHasKey('pass_score', $tryout);
            $this->assertArrayHasKey('max_attempts', $tryout);
            foreach ($this->questions[$tryout['id']] as $question) {
                $index = ord($question['correct_option']) - ord('A');
                $this->assertArrayHasKey($index, $question['options'], "the key of \"{$question['body']}\" is one of its options");
                $this->assertNotSame('', $question['explanation']);
            }
        }
    }

    public function test_the_first_student_already_owns_two_courses_and_has_started_one(): void
    {
        $this->seedDemo();
        $rina = User::where('email', 'siswa@classhub.test')->first();
        $andi = User::where('email', 'siswa2@classhub.test')->first();

        $this->assertSame(2, Order::where('user_id', $rina->id)->where('status', Order::PAID)->count());
        $this->assertSame(1, Order::where('user_id', $andi->id)->where('status', Order::PAID)->count());
        $this->assertSame(2, MaterialProgress::where('user_id', $rina->id)->count());
        $this->assertDatabaseHas('order_status_histories', ['to_status' => 'paid', 'from_status' => 'pending']);
    }

    public function test_running_it_again_changes_nothing(): void
    {
        $this->seedDemo();
        $counts = [User::count(), Course::count(), Order::count(), MaterialProgress::count(), $this->nextId];

        $this->seedDemo();

        $this->assertSame($counts, [User::count(), Course::count(), Order::count(), MaterialProgress::count(), $this->nextId]);
    }

    public function test_running_it_again_keeps_changes_made_in_the_admin_panel(): void
    {
        $this->seedDemo();
        $course = Course::where('title', 'like', 'Matematika%')->first();
        $course->forceFill(['price' => 99000, 'status' => Course::DRAFT, 'description' => 'Diubah admin'])->save();
        $renamed = Course::where('title', 'like', 'Fisika%')->first();
        $renamed->update(['title' => 'Fisika Kelas 10']);
        $andi = User::where('email', 'siswa2@classhub.test')->first();
        $andi->forceFill(['role' => User::INSTRUCTOR])->save();
        Order::where('user_id', $andi->id)->update(['status' => Order::REFUNDED]);
        MaterialProgress::query()->delete();

        $this->seedDemo();

        $this->assertDatabaseHas('courses', ['id' => $course->id, 'price' => 99000, 'status' => Course::DRAFT, 'description' => 'Diubah admin']);
        $this->assertSame(7, Course::count(), 'only the renamed course comes back, once');
        $this->assertSame(User::INSTRUCTOR, $andi->fresh()->role);
        $this->assertSame(0, Order::where('user_id', $andi->id)->where('status', Order::PAID)->count());
        $this->assertSame(0, MaterialProgress::count());
    }

    public function test_existing_accounts_are_left_as_they_are(): void
    {
        $own = User::factory()->create(['email' => 'admin@classhub.test', 'password' => 'my-own-password', 'role' => User::STUDENT]);

        $this->seedDemo();

        $admin = $own->fresh();
        $this->assertSame(User::STUDENT, $admin->role);
        $this->assertTrue(Hash::check('my-own-password', $admin->password));
        $this->assertSame(4, User::count());
    }

    public function test_a_course_whose_content_failed_half_way_is_cleaned_up_and_filled_on_the_next_run(): void
    {
        $this->failAfterQuestions = 13; // the second course gets 3 of its 10 questions

        $this->seedDemo();

        $second = Course::where('title', 'like', 'Fisika%')->first();
        $this->assertArrayNotHasKey($second->id, $this->materials, 'the partial content was removed');
        $this->assertCount(3, $this->materials[Course::where('title', 'like', 'Kimia%')->first()->id] ?? [], 'later courses are still filled');

        $this->seedDemo();

        $this->assertCount(3, $this->materials[$second->id]);
        $this->assertCount(10, $this->questions[$this->tryouts[$second->id][0]['id']]);
    }

    public function test_a_wrong_internal_key_stops_waiting_at_once(): void
    {
        Http::fake(fn () => Http::response(['error' => 'unauthorized'], 401));

        $this->seedDemo();

        $this->assertSame(6, Course::count());
        Sleep::assertNeverSlept();
    }

    public function test_demo_data_is_only_on_by_default_for_local_environments(): void
    {
        $cases = [
            [null, null, false], ['production', null, false], ['staging', null, false], ['Production', null, false],
            ['local', null, true], ['testing', null, true], ['local', '', true], ['local', 'false', false],
            ['production', 'true', true], ['staging', 'nonsense', false],
        ];
        foreach ($cases as [$appEnv, $flag, $expected]) {
            $this->withEnv(['APP_ENV' => $appEnv, 'SEED_DEMO_DATA' => $flag], function () use ($appEnv, $flag, $expected) {
                $config = require config_path('classhub.php');
                $this->assertSame($expected, $config['seed_demo_data'], 'APP_ENV='.var_export($appEnv, true).' SEED_DEMO_DATA='.var_export($flag, true));
            });
        }
    }

    /** Runs $callback with these environment variables (null = unset), then restores them. */
    private function withEnv(array $vars, callable $callback): void
    {
        $saved = [];
        foreach ($vars as $name => $value) {
            $saved[$name] = [$_ENV[$name] ?? null, $_SERVER[$name] ?? null, getenv($name)];
            if ($value === null) {
                unset($_ENV[$name], $_SERVER[$name]);
                putenv($name);
            } else {
                $_ENV[$name] = $_SERVER[$name] = $value;
                putenv("{$name}={$value}");
            }
        }
        try {
            $callback();
        } finally {
            foreach ($saved as $name => [$env, $server, $getenv]) {
                if ($env === null) {
                    unset($_ENV[$name]);
                } else {
                    $_ENV[$name] = $env;
                }
                if ($server === null) {
                    unset($_SERVER[$name]);
                } else {
                    $_SERVER[$name] = $server;
                }
                putenv($getenv === false ? $name : "{$name}={$getenv}");
            }
        }
    }

    public function test_without_the_content_service_accounts_and_courses_are_still_seeded(): void
    {
        Http::fake(fn () => throw new ConnectionException('down')); // replaces the stateful fake
        $this->app->resolving(DemoSeeder::class, fn (DemoSeeder $s) => $s->contentAttempts = 3);

        $this->seedDemo();

        $this->assertSame(4, User::count());
        $this->assertSame(6, Course::count());
        $this->assertSame(0, MaterialProgress::count());
        Sleep::assertSleptTimes(2);
    }

    public function test_nothing_is_seeded_in_production(): void
    {
        config(['classhub.seed_demo_data' => false]);

        $this->seed(DatabaseSeeder::class);

        $this->assertSame(0, User::count());
        $this->assertSame(0, Course::count());
        Http::assertNothingSent();
    }
}
