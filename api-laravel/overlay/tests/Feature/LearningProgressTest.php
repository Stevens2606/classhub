<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class LearningProgressTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    private Course $course;

    /** Material ids the fake content service returns; a test may change it to "delete" one. */
    private array $materialIds = [11, 12, 13];

    protected function setUp(): void
    {
        parent::setUp();
        $this->course = $this->course(150000, ['title' => 'Aljabar Dasar']);
    }

    /** Three materials (ids 11, 12, 13) and one tryout (id 5, pass 70) in which the student scored $best. */
    private function fakeCourseContent(?int $best = null, int $maxAttempts = 0, int $used = 0): void
    {
        $id = $this->course->id;
        $this->fakeContent([
            'GET /materials' => fn () => Http::response(['data' => array_map(
                fn ($m) => ['id' => $m, 'course_id' => $id, 'title' => "Materi {$m}", 'type' => 'pdf', 'url' => 'https://example.com', 'position' => $m],
                $this->materialIds,
            )]),
            'GET /tryouts' => [['id' => 5, 'course_id' => $id, 'title' => 'Tryout 1', 'duration_minutes' => 30, 'question_count' => 10, 'max_attempts' => $maxAttempts, 'pass_score' => 70]],
            "GET /courses/{$id}/results" => [['tryout_id' => 5, 'attempts_used' => $used, 'best_score' => $best, 'active' => $used > 0 && $best === null]],
        ]);
    }

    private function enrolledStudent(): User
    {
        $student = User::factory()->create();
        $this->order($student, $this->course, Order::PAID);
        Sanctum::actingAs($student);

        return $student;
    }

    public function test_progress_starts_at_zero_and_lists_tryout_standing(): void
    {
        $this->enrolledStudent();
        $this->fakeCourseContent(best: null, maxAttempts: 3, used: 1);

        $this->getJson("/api/courses/{$this->course->id}/progress")
            ->assertOk()
            ->assertJsonPath('data.materials_total', 3)
            ->assertJsonPath('data.materials_done', 0)
            ->assertJsonPath('data.percent', 0)
            ->assertJsonPath('data.completed_material_ids', [])
            ->assertJsonPath('data.tryouts.0.id', 5)
            ->assertJsonPath('data.tryouts.0.attempts_left', 2)
            ->assertJsonPath('data.tryouts.0.best_score', null)
            ->assertJsonPath('data.tryouts.0.passed', false)
            ->assertJsonPath('data.tryouts.0.active', true)
            ->assertJsonPath('data.certificate_eligible', false)
            ->assertJsonPath('data.certificate', null);
    }

    public function test_marking_materials_done_raises_the_percentage(): void
    {
        $student = $this->enrolledStudent();
        $this->fakeCourseContent();
        $base = "/api/courses/{$this->course->id}/materials";

        $this->postJson("{$base}/11/complete")->assertOk()->assertJsonPath('data.percent', 33);
        $this->postJson("{$base}/11/complete")->assertOk()->assertJsonPath('data.materials_done', 1); // idempotent
        $this->postJson("{$base}/12/complete")->assertOk()->assertJsonPath('data.percent', 66);
        $this->postJson("{$base}/13/complete")->assertOk()->assertJsonPath('data.percent', 100)
            ->assertJsonPath('data.completed_material_ids', [11, 12, 13]);

        $this->deleteJson("{$base}/12/complete")->assertOk()->assertJsonPath('data.percent', 66);
        $this->assertDatabaseCount('material_progress', 2);
        $this->assertDatabaseHas('material_progress', ['user_id' => $student->id, 'course_id' => $this->course->id, 'material_id' => 11]);
    }

    public function test_a_deleted_material_no_longer_counts(): void
    {
        $this->enrolledStudent();
        $this->fakeCourseContent();
        $this->postJson("/api/courses/{$this->course->id}/materials/13/complete")->assertOk();

        $this->materialIds = [11, 12]; // 13 was deleted by the instructor

        $this->getJson("/api/courses/{$this->course->id}/progress")
            ->assertJsonPath('data.materials_done', 0)
            ->assertJsonPath('data.materials_total', 2);
    }

    public function test_a_material_of_another_course_is_refused(): void
    {
        $this->enrolledStudent();
        $this->fakeCourseContent();

        $this->postJson("/api/courses/{$this->course->id}/materials/99/complete")->assertNotFound();
        $this->assertDatabaseCount('material_progress', 0);
    }

    public function test_only_enrolled_students_have_progress(): void
    {
        $this->fakeCourseContent();
        $id = $this->course->id;

        $this->getJson("/api/courses/{$id}/progress")->assertUnauthorized();

        $student = User::factory()->create();
        $this->order($student, $this->course, Order::PENDING);
        Sanctum::actingAs($student);
        $this->getJson("/api/courses/{$id}/progress")->assertForbidden();
        $this->postJson("/api/courses/{$id}/materials/11/complete")->assertForbidden();
        $this->deleteJson("/api/courses/{$id}/materials/11/complete")->assertForbidden();

        $this->actingAsRole(User::INSTRUCTOR); // staff do not get student progress either
        $this->getJson("/api/courses/{$id}/progress")->assertForbidden();
        $this->assertDatabaseCount('material_progress', 0);
        Http::assertNothingSent();
    }

    public function test_progress_degrades_to_503_when_the_content_service_is_down(): void
    {
        $this->enrolledStudent();
        $this->fakeContent(['GET /materials' => Http::response(['error' => 'boom'], 500)]);

        $this->getJson("/api/courses/{$this->course->id}/progress")->assertStatus(503);
        $this->postJson("/api/courses/{$this->course->id}/materials/11/complete")->assertStatus(503);
    }

    public function test_the_dashboard_lists_owned_courses_with_progress(): void
    {
        $student = $this->enrolledStudent();
        $notOwned = $this->course(90000, ['title' => 'Fisika']);
        $this->order($student, $notOwned, Order::CANCELLED);
        $this->fakeCourseContent(best: 80);
        $this->postJson("/api/courses/{$this->course->id}/materials/11/complete")->assertOk();

        $this->getJson('/api/me/courses')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.course.title', 'Aljabar Dasar')
            ->assertJsonPath('data.0.progress.percent', 33)
            ->assertJsonPath('data.0.progress.tryouts_passed', 1);
    }

    public function test_the_dashboard_still_lists_courses_when_the_content_service_is_down(): void
    {
        $this->enrolledStudent();
        $this->fakeContent([]); // every call 404s / fails

        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('down'));

        $this->getJson('/api/me/courses')
            ->assertOk()
            ->assertJsonPath('data.0.course.id', $this->course->id)
            ->assertJsonPath('data.0.progress', null);
    }

    public function test_the_dashboard_needs_a_login(): void
    {
        $this->getJson('/api/me/courses')->assertUnauthorized();
    }
}
