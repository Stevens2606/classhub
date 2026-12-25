<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class AdminContentTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    private User $instructor;

    private Course $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->instructor = $this->userWithRole(User::INSTRUCTOR);
        $this->course = $this->course();
        $this->course->forceFill(['instructor_id' => $this->instructor->id])->save();
    }

    private function question(array $overrides = []): array
    {
        return array_merge([
            'body' => 'Berapa 2 + 2?',
            'options' => ['3', '4', '5', '6'],
            'correct_option' => 'b',
            'explanation' => '2 + 2 = 4',
        ], $overrides);
    }

    public function test_students_and_other_instructors_cannot_manage_content(): void
    {
        Http::fake();
        $id = $this->course->id;

        foreach ([User::STUDENT, User::INSTRUCTOR] as $role) {
            $this->actingAsRole($role);
            $this->getJson("/api/admin/courses/{$id}/materials")->assertForbidden();
            $this->postJson("/api/admin/courses/{$id}/materials", ['title' => 'X', 'type' => 'pdf', 'url' => 'https://x.io'])->assertForbidden();
            $this->deleteJson("/api/admin/courses/{$id}/tryouts/3")->assertForbidden();
            $this->getJson("/api/admin/courses/{$id}/tryouts/3/questions")->assertForbidden();
            $this->postJson("/api/admin/courses/{$id}/tryouts/3/questions", $this->question())->assertForbidden();
        }

        Http::assertNothingSent();
    }

    public function test_the_owner_can_add_and_edit_materials(): void
    {
        $this->fakeContent([
            'POST /materials' => Http::response(['data' => ['id' => 5, 'course_id' => $this->course->id]], 201),
            'PUT /materials/5' => ['id' => 5],
        ]);
        $this->actingAs($this->instructor);

        $this->postJson("/api/admin/courses/{$this->course->id}/materials", [
            'title' => 'Pengenalan', 'type' => 'video', 'url' => 'https://example.com/v', 'course_id' => 999,
        ])->assertCreated()->assertJsonPath('data.id', 5);
        $this->putJson("/api/admin/courses/{$this->course->id}/materials/5", [
            'title' => 'Pengenalan v2', 'type' => 'video', 'url' => 'https://example.com/v2',
        ])->assertStatus(422)->assertJsonValidationErrors('position');
        $this->putJson("/api/admin/courses/{$this->course->id}/materials/5", [
            'title' => 'Pengenalan v2', 'type' => 'video', 'url' => 'https://example.com/v2', 'position' => 2,
        ])->assertOk();

        // The course id always comes from the URL that was authorized, never from the body.
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['course_id'] === $this->course->id);
        Http::assertSent(fn (Request $r) => $r->method() === 'PUT' && $r['course_id'] === $this->course->id);
    }

    public function test_material_input_is_validated_before_calling_the_service(): void
    {
        Http::fake();
        $this->actingAs($this->instructor);

        $this->postJson("/api/admin/courses/{$this->course->id}/materials", ['title' => '', 'type' => 'zip', 'url' => 'ftp://x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'type', 'url']);
        Http::assertNothingSent();
    }

    public function test_an_admin_manages_any_course_and_deleting_a_taken_tryout_is_refused(): void
    {
        $this->fakeContent([
            'POST /tryouts' => Http::response(['data' => ['id' => 9, 'question_count' => 0]], 201),
            'DELETE /tryouts/9' => Http::response(['error' => 'tryout already has attempts and cannot be deleted'], 409),
        ]);
        $this->actingAsRole(User::ADMIN);

        $this->postJson("/api/admin/courses/{$this->course->id}/tryouts", ['title' => 'Tryout 1', 'duration_minutes' => 30])
            ->assertCreated();
        $this->deleteJson("/api/admin/courses/{$this->course->id}/tryouts/9")
            ->assertStatus(409)
            ->assertJsonPath('message', 'tryout already has attempts and cannot be deleted');
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['question_count'] === 0);
    }

    public function test_a_new_tryout_gets_attempt_and_pass_settings(): void
    {
        $this->fakeContent(['POST /tryouts' => Http::response(['data' => ['id' => 9]], 201)]);
        $this->actingAs($this->instructor);
        $url = "/api/admin/courses/{$this->course->id}/tryouts";

        $this->postJson($url, ['title' => 'Default', 'duration_minutes' => 30])->assertCreated();
        $this->postJson($url, ['title' => 'Ketat', 'duration_minutes' => 30, 'max_attempts' => 2, 'pass_score' => 80])->assertCreated();

        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['title'] === 'Default' && $r['max_attempts'] === 0 && $r['pass_score'] === 70);
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['title'] === 'Ketat' && $r['max_attempts'] === 2 && $r['pass_score'] === 80);
    }

    public function test_tryout_settings_are_validated(): void
    {
        Http::fake();
        $this->actingAs($this->instructor);
        $url = "/api/admin/courses/{$this->course->id}/tryouts";

        foreach ([['max_attempts' => -1], ['max_attempts' => 21], ['max_attempts' => 'dua'], ['pass_score' => 101], ['pass_score' => -1]] as $bad) {
            $this->postJson($url, ['title' => 'T', 'duration_minutes' => 30] + $bad)
                ->assertStatus(422)->assertJsonValidationErrors(array_keys($bad));
        }
        Http::assertNothingSent();
    }

    public function test_updating_a_tryout_without_settings_keeps_the_current_ones(): void
    {
        $id = $this->course->id;
        $this->fakeContent([
            'GET /tryouts/9' => ['id' => 9, 'course_id' => $id, 'title' => 'Lama', 'duration_minutes' => 30, 'max_attempts' => 3, 'pass_score' => 75],
            'PUT /tryouts/9' => fn (Request $r) => Http::response(['data' => $r->data()]),
        ]);
        $this->actingAs($this->instructor);

        $this->putJson("/api/admin/courses/{$id}/tryouts/9", ['title' => 'Baru', 'duration_minutes' => 45])
            ->assertOk()->assertJsonPath('data.max_attempts', 3)->assertJsonPath('data.pass_score', 75);
        $this->putJson("/api/admin/courses/{$id}/tryouts/9", ['title' => 'Baru', 'duration_minutes' => 45, 'max_attempts' => 0, 'pass_score' => 60])
            ->assertOk()->assertJsonPath('data.max_attempts', 0)->assertJsonPath('data.pass_score', 60);
    }

    public function test_a_tryout_of_another_course_cannot_be_updated(): void
    {
        $this->fakeContent(['GET /tryouts/9' => ['id' => 9, 'course_id' => 999, 'title' => 'X', 'duration_minutes' => 30]]);
        $this->actingAs($this->instructor);

        $this->putJson("/api/admin/courses/{$this->course->id}/tryouts/9", ['title' => 'Baru', 'duration_minutes' => 45])->assertNotFound();
        $this->assertNoContentChanges();
    }

    public function test_the_question_editor_shows_keys_only_for_a_tryout_of_this_course(): void
    {
        $this->fakeContent([
            'GET /tryouts/3' => ['id' => 3, 'course_id' => $this->course->id, 'title' => 'Aljabar'],
            'GET /tryouts/3/questions' => Http::response(['data' => [['id' => 1, 'correct_option' => 'B']], 'locked' => true]),
            'GET /tryouts/4' => ['id' => 4, 'course_id' => $this->course->id + 100],
        ]);
        $this->actingAs($this->instructor);

        $this->getJson("/api/admin/courses/{$this->course->id}/tryouts/3/questions")
            ->assertOk()
            ->assertJsonPath('data.tryout.title', 'Aljabar')
            ->assertJsonPath('data.questions.0.correct_option', 'B')
            ->assertJsonPath('data.locked', true);

        // A tryout of another course is 404, even though this instructor owns the course in the URL.
        $this->getJson("/api/admin/courses/{$this->course->id}/tryouts/4/questions")->assertNotFound();
        Http::assertNotSent(fn (Request $r) => str_contains($r->url(), '/tryouts/4/questions'));
    }

    public function test_questions_are_validated_and_sent_with_an_upper_case_key(): void
    {
        $this->fakeContent([
            'GET /tryouts/3' => ['id' => 3, 'course_id' => $this->course->id],
            'POST /tryouts/3/questions' => Http::response(['data' => ['id' => 7]], 201),
            'PUT /tryouts/3/questions/7' => ['id' => 7],
            'DELETE /tryouts/3/questions/7' => Http::response(null, 204),
        ]);
        $this->actingAs($this->instructor);
        $url = "/api/admin/courses/{$this->course->id}/tryouts/3/questions";

        $this->postJson($url, $this->question(['options' => ['1', '2']]))->assertStatus(422)->assertJsonValidationErrors('options');
        $this->postJson($url, $this->question(['correct_option' => 'E']))->assertStatus(422)->assertJsonValidationErrors('correct_option');
        $this->assertNoContentChanges();

        $this->postJson($url, $this->question())->assertCreated();
        $this->putJson("{$url}/7", $this->question(['correct_option' => 'c', 'position' => 1]))->assertOk();
        $this->deleteJson("{$url}/7")->assertNoContent();

        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['correct_option'] === 'B');
        Http::assertSent(fn (Request $r) => $r->method() === 'PUT' && $r['correct_option'] === 'C');
    }

    public function test_locked_questions_are_reported_as_a_conflict(): void
    {
        $this->fakeContent([
            'GET /tryouts/3' => ['id' => 3, 'course_id' => $this->course->id],
            'POST /tryouts/3/questions' => Http::response(['error' => 'tryout already has attempts; its questions can no longer be changed'], 409),
        ]);
        $this->actingAs($this->instructor);

        $this->postJson("/api/admin/courses/{$this->course->id}/tryouts/3/questions", $this->question())
            ->assertStatus(409)
            ->assertJsonPath('message', 'tryout already has attempts; its questions can no longer be changed');
    }

    public function test_a_taken_tryout_accepts_a_text_fix_but_not_a_new_key(): void
    {
        $this->fakeContent([
            'GET /tryouts/3' => ['id' => 3, 'course_id' => $this->course->id],
            'PUT /tryouts/3/questions/7' => function (Request $request) {
                return $request['correct_option'] === 'B'
                    ? Http::response(['data' => ['id' => 7, 'body' => $request['body']]])
                    : Http::response(['error' => 'tryout already has attempts; only the question text and explanation can be changed'], 409);
            },
        ]);
        $this->actingAs($this->instructor);
        $url = "/api/admin/courses/{$this->course->id}/tryouts/3/questions/7";

        $this->putJson($url, $this->question(['body' => 'Berapa 2 + 2 ?', 'position' => 1]))
            ->assertOk()
            ->assertJsonPath('data.body', 'Berapa 2 + 2 ?');
        $this->putJson($url, $this->question(['correct_option' => 'c', 'position' => 1]))
            ->assertStatus(409)
            ->assertJsonPath('message', 'tryout already has attempts; only the question text and explanation can be changed');
    }

    public function test_an_outage_is_a_503(): void
    {
        Http::fake(fn () => throw new ConnectionException('Connection refused'));
        $this->actingAs($this->instructor);

        $this->getJson("/api/admin/courses/{$this->course->id}/tryouts")->assertStatus(503);
    }
}
