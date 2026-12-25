<?php

namespace Tests\Feature;

use App\Models\Certificate;
use App\Models\Course;
use App\Models\MaterialProgress;
use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class CertificateTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    private Course $course;

    private User $student;

    protected function setUp(): void
    {
        parent::setUp();
        $this->course = $this->course(150000, ['title' => 'Aljabar Dasar']);
        $this->student = User::factory()->create(['name' => 'Rina Aulia']);
        $this->order($this->student, $this->course, Order::PAID);
        Sanctum::actingAs($this->student);
    }

    /** Two materials (1, 2) and two tryouts passing at 70 and 60, with the given best scores. */
    private function content(?int $best1, ?int $best2, bool $withTryouts = true): void
    {
        $id = $this->course->id;
        $this->fakeContent([
            'GET /materials' => [['id' => 1, 'course_id' => $id, 'title' => 'A', 'type' => 'pdf', 'url' => 'https://e.com', 'position' => 1],
                ['id' => 2, 'course_id' => $id, 'title' => 'B', 'type' => 'pdf', 'url' => 'https://e.com', 'position' => 2]],
            'GET /tryouts' => $withTryouts ? [
                ['id' => 7, 'course_id' => $id, 'title' => 'T1', 'duration_minutes' => 30, 'question_count' => 5, 'max_attempts' => 0, 'pass_score' => 70],
                ['id' => 8, 'course_id' => $id, 'title' => 'T2', 'duration_minutes' => 30, 'question_count' => 5, 'max_attempts' => 2, 'pass_score' => 60],
                // Without questions nobody can take it, so it never blocks the certificate.
                ['id' => 9, 'course_id' => $id, 'title' => 'Draft', 'duration_minutes' => 30, 'question_count' => 0, 'max_attempts' => 0, 'pass_score' => 70],
            ] : [],
            "GET /courses/{$id}/results" => $withTryouts ? [
                ['tryout_id' => 7, 'attempts_used' => 1, 'best_score' => $best1],
                ['tryout_id' => 8, 'attempts_used' => 1, 'best_score' => $best2],
            ] : [],
        ]);
    }

    private function finishMaterials(int ...$ids): void
    {
        foreach ($ids as $id) {
            MaterialProgress::create(['user_id' => $this->student->id, 'course_id' => $this->course->id, 'material_id' => $id, 'completed_at' => now()]);
        }
    }

    private function claim()
    {
        return $this->postJson("/api/courses/{$this->course->id}/certificate");
    }

    public function test_no_certificate_until_every_material_is_done(): void
    {
        $this->content(90, 90);
        $this->finishMaterials(1);

        $this->claim()->assertStatus(422)->assertJsonPath('progress.percent', 50);
        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_no_certificate_while_a_tryout_is_below_its_pass_score(): void
    {
        $this->content(90, 59); // the second tryout needs 60
        $this->finishMaterials(1, 2);

        $this->claim()->assertStatus(422)
            ->assertJsonPath('progress.tryouts_passed', 1)
            ->assertJsonCount(2, 'progress.tryouts'); // the tryout without questions is left out
    }

    public function test_no_certificate_for_a_tryout_never_submitted(): void
    {
        $this->content(90, null);
        $this->finishMaterials(1, 2);

        $this->claim()->assertStatus(422);
    }

    public function test_a_completed_course_earns_a_certificate_with_a_snapshot(): void
    {
        $this->content(70, 81); // exactly the pass score counts
        $this->finishMaterials(1, 2);

        $response = $this->claim()
            ->assertCreated()
            ->assertJsonPath('data.student_name', 'Rina Aulia')
            ->assertJsonPath('data.course_title', 'Aljabar Dasar')
            ->assertJsonPath('data.score', 76)
            ->assertJsonPath('data.valid', true);
        $code = $response->json('data.code');
        $this->assertMatchesRegularExpression('/^CERT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/', $code);

        // Claiming again returns the same certificate; renames do not change it.
        $this->student->update(['name' => 'Nama Baru']);
        $this->course->update(['title' => 'Judul Baru']);
        $this->claim()->assertOk()->assertJsonPath('data.code', $code)->assertJsonPath('data.student_name', 'Rina Aulia');
        $this->assertDatabaseCount('certificates', 1);

        $this->getJson("/api/courses/{$this->course->id}/progress")->assertJsonPath('data.certificate', $code);
        $this->getJson('/api/certificates')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.code', $code);
    }

    public function test_a_course_without_tryouts_only_needs_the_materials(): void
    {
        $this->content(null, null, withTryouts: false);
        $this->finishMaterials(1, 2);

        $this->claim()->assertCreated()->assertJsonPath('data.score', null);
    }

    public function test_only_an_enrolled_student_can_claim(): void
    {
        $this->content(90, 90);
        Sanctum::actingAs(User::factory()->create());
        $this->claim()->assertForbidden();

        $this->actingAsRole(User::ADMIN);
        $this->claim()->assertForbidden();
        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_anyone_can_verify_a_code_and_a_refund_invalidates_it(): void
    {
        $certificate = Certificate::create([
            'code' => 'CERT-ABCD-EFGH', 'user_id' => $this->student->id, 'course_id' => $this->course->id,
            'student_name' => 'Rina Aulia', 'course_title' => 'Aljabar Dasar', 'score' => 88, 'issued_at' => now(),
        ]);
        $this->app['auth']->forgetGuards();

        $this->getJson('/api/certificates/cert-abcd-efgh')
            ->assertOk()
            ->assertJsonPath('data.student_name', 'Rina Aulia')
            ->assertJsonPath('data.valid', true)
            ->assertJsonMissingPath('data.user_id');
        $this->getJson('/api/certificates/CERT-NOPE-NOPE')->assertNotFound();

        Order::where('user_id', $this->student->id)->update(['status' => Order::REFUNDED]);
        $this->getJson("/api/certificates/{$certificate->code}")->assertOk()->assertJsonPath('data.valid', false);
    }
}
