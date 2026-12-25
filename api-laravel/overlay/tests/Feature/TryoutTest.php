<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class TryoutTest extends TestCase
{
    use CreatesCatalog;
    use RefreshDatabase;

    private const TRYOUT_ID = 5;
    private const ATTEMPT_ID = 42;

    private Course $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->course = $this->course();
    }

    private function paidStudent(): User
    {
        $student = User::factory()->create();
        $this->order($student, $this->course, 'paid');

        return $student;
    }

    private function attemptOf(User $owner, array $extra = []): array
    {
        return array_merge([
            'id' => self::ATTEMPT_ID, 'tryout_id' => self::TRYOUT_ID, 'course_id' => $this->course->id,
            'user_id' => $owner->id, 'status' => 'in_progress', 'score' => null,
            'questions' => [['id' => 1, 'body' => '2 + 2 = ?', 'options' => ['3', '4', '5', '6'], 'chosen_option' => null]],
        ], $extra);
    }

    /**
     * Fakes the content service. $routes maps "METHOD /path" to a response body (status 200)
     * or to a ready made response; anything else answers 404 like the real service.
     */
    private function fakeContent(array $routes): void
    {
        Http::fake(function (Request $request) use ($routes) {
            $key = $request->method().' '.parse_url($request->url(), PHP_URL_PATH);
            if (! array_key_exists($key, $routes)) {
                return Http::response(['error' => 'not found'], 404);
            }

            return is_array($routes[$key]) ? Http::response(['data' => $routes[$key]]) : $routes[$key];
        });
    }

    private function tryoutRoute(): array
    {
        return ['GET /tryouts/'.self::TRYOUT_ID => [
            'id' => self::TRYOUT_ID, 'course_id' => $this->course->id, 'title' => 'Algebra', 'duration_minutes' => 30,
        ]];
    }

    public function test_tryout_endpoints_require_a_login(): void
    {
        $this->postJson('/api/tryouts/5/start')->assertStatus(401);
        $this->getJson('/api/attempts/42')->assertStatus(401);
        $this->putJson('/api/attempts/42/answers')->assertStatus(401);
        $this->postJson('/api/attempts/42/submit')->assertStatus(401);
        $this->getJson('/api/tryouts/5/leaderboard')->assertStatus(401);
    }

    public function test_a_student_who_has_not_paid_gets_403_and_no_attempt_is_created(): void
    {
        $this->fakeContent($this->tryoutRoute());
        $student = User::factory()->create();
        $this->order($student, $this->course, 'pending');
        Sanctum::actingAs($student);

        $this->postJson('/api/tryouts/5/start')
            ->assertForbidden()
            ->assertJsonPath('message', 'Enroll in this course to access its content.');
        $this->getJson('/api/tryouts/5/leaderboard')->assertForbidden();

        Http::assertNotSent(fn (Request $request) => $request->method() === 'POST');
    }

    public function test_start_sends_the_user_id_from_the_token_not_from_the_request(): void
    {
        $student = $this->paidStudent();
        $this->fakeContent($this->tryoutRoute() + [
            'POST /tryouts/5/attempts' => Http::response(['data' => $this->attemptOf($student)], 201),
        ]);
        Sanctum::actingAs($student);

        $this->postJson('/api/tryouts/5/start', ['user_id' => 999999])
            ->assertCreated()
            ->assertJsonPath('data.id', self::ATTEMPT_ID)
            ->assertJsonPath('data.status', 'in_progress');

        Http::assertSent(fn (Request $request) => $request->method() === 'POST'
            && $request->hasHeader('X-Internal-Key', 'test-key')
            && $request->data() === ['user_id' => $student->id]);
    }

    public function test_resuming_a_running_attempt_answers_200(): void
    {
        $student = $this->paidStudent();
        $this->fakeContent($this->tryoutRoute() + ['POST /tryouts/5/attempts' => $this->attemptOf($student)]);
        Sanctum::actingAs($student);

        $this->postJson('/api/tryouts/5/start')->assertOk()->assertJsonPath('data.id', self::ATTEMPT_ID);
    }

    public function test_starting_an_unknown_tryout_is_404(): void
    {
        $this->fakeContent([]);
        Sanctum::actingAs($this->paidStudent());

        $this->postJson('/api/tryouts/77/start')->assertNotFound();
    }

    public function test_the_owner_can_read_answer_and_submit_their_attempt(): void
    {
        $student = $this->paidStudent();
        $this->fakeContent([
            'GET /attempts/42' => $this->attemptOf($student),
            'PUT /attempts/42/answers' => ['attempt_id' => 42, 'question_id' => 1, 'chosen_option' => 'B'],
            'POST /attempts/42/submit' => $this->attemptOf($student, ['status' => 'submitted', 'score' => 100]),
        ]);
        Sanctum::actingAs($student);

        $this->getJson('/api/attempts/42')->assertOk()->assertJsonPath('data.status', 'in_progress');
        $this->putJson('/api/attempts/42/answers', ['question_id' => 1, 'chosen_option' => 'b'])
            ->assertOk()
            ->assertJsonPath('data.chosen_option', 'B');
        $this->postJson('/api/attempts/42/submit')->assertOk()->assertJsonPath('data.score', 100);

        Http::assertSent(fn (Request $request) => $request->method() === 'PUT'
            && $request->data() === ['question_id' => 1, 'chosen_option' => 'B']);
    }

    public function test_another_student_cannot_see_or_change_someone_elses_attempt(): void
    {
        $owner = $this->paidStudent();
        $this->fakeContent([
            'GET /attempts/42' => $this->attemptOf($owner),
            'PUT /attempts/42/answers' => [],
            'POST /attempts/42/submit' => [],
        ]);
        // The intruder also paid for the course, so only ownership stops them.
        Sanctum::actingAs($this->paidStudent());

        $this->getJson('/api/attempts/42')->assertNotFound()->assertJsonMissingPath('data');
        $this->putJson('/api/attempts/42/answers', ['question_id' => 1, 'chosen_option' => 'A'])->assertNotFound();
        $this->postJson('/api/attempts/42/submit')->assertNotFound();

        Http::assertNotSent(fn (Request $request) => in_array($request->method(), ['PUT', 'POST'], true));
    }

    public function test_answer_input_is_validated_before_calling_the_content_service(): void
    {
        $this->fakeContent([]);
        Sanctum::actingAs($this->paidStudent());

        $this->putJson('/api/attempts/42/answers', ['question_id' => 'x', 'chosen_option' => 'Z'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['question_id', 'chosen_option']);

        Http::assertNothingSent();
    }

    public function test_rejections_from_the_content_service_are_passed_on(): void
    {
        $student = $this->paidStudent();
        $this->fakeContent([
            'GET /attempts/42' => $this->attemptOf($student),
            'PUT /attempts/42/answers' => Http::response(['error' => 'time is up for this attempt'], 409),
        ]);
        Sanctum::actingAs($student);

        $this->putJson('/api/attempts/42/answers', ['question_id' => 1, 'chosen_option' => 'A'])
            ->assertStatus(409)
            ->assertJsonPath('message', 'time is up for this attempt');
    }

    public function test_a_used_up_attempt_limit_is_a_409(): void
    {
        $student = $this->paidStudent();
        $this->fakeContent($this->tryoutRoute() + [
            'POST /tryouts/'.self::TRYOUT_ID.'/attempts' => Http::response(['error' => 'no attempts left for this tryout'], 409),
        ]);
        Sanctum::actingAs($student);

        $this->postJson('/api/tryouts/'.self::TRYOUT_ID.'/start')
            ->assertStatus(409)
            ->assertJsonPath('message', 'no attempts left for this tryout');
    }

    public function test_tryouts_degrade_to_503_when_the_content_service_is_down(): void
    {
        Http::fake(function () {
            throw new ConnectionException('Connection refused');
        });
        Sanctum::actingAs($this->paidStudent());

        $this->postJson('/api/tryouts/5/start')
            ->assertStatus(503)
            ->assertJsonPath('message', 'Tryouts are temporarily unavailable. Please try again later.');
        $this->getJson('/api/attempts/42')->assertStatus(503);
        $this->putJson('/api/attempts/42/answers', ['question_id' => 1, 'chosen_option' => 'A'])->assertStatus(503);
        $this->postJson('/api/attempts/42/submit')->assertStatus(503);
        $this->getJson('/api/tryouts/5/leaderboard')->assertStatus(503);

        // The rest of the platform keeps working.
        $this->getJson('/api/courses')->assertOk();
    }

    public function test_a_content_service_error_is_a_503(): void
    {
        $this->fakeContent(['GET /attempts/42' => Http::response(['error' => 'internal server error'], 500)]);
        Sanctum::actingAs($this->paidStudent());

        $this->getJson('/api/attempts/42')->assertStatus(503);
    }

    public function test_leaderboard_shows_names_instead_of_user_ids(): void
    {
        $me = $this->paidStudent();
        $rival = User::factory()->create(['name' => 'Rival Student']);
        $this->fakeContent($this->tryoutRoute() + ['GET /tryouts/5/leaderboard' => [
            ['rank' => 1, 'user_id' => $rival->id, 'score' => 90, 'correct_count' => 9, 'submitted_at' => '2026-01-10T09:20:00Z'],
            ['rank' => 2, 'user_id' => $me->id, 'score' => 70, 'correct_count' => 7, 'submitted_at' => '2026-01-10T09:25:00Z'],
        ]]);
        Sanctum::actingAs($me);

        $this->getJson('/api/tryouts/5/leaderboard')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Rival Student')
            ->assertJsonPath('data.0.is_me', false)
            ->assertJsonPath('data.1.is_me', true)
            ->assertJsonMissingPath('data.0.user_id')
            ->assertJsonMissingPath('data.0.email');
    }
}
