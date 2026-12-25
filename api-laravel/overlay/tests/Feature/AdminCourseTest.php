<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class AdminCourseTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    private function ownedCourse(User $instructor, array $attributes = []): Course
    {
        $course = $this->course(150000, $attributes);
        $course->forceFill(['instructor_id' => $instructor->id])->save();

        return $course;
    }

    public function test_guests_and_students_cannot_reach_the_panel(): void
    {
        $this->getJson('/api/admin/courses')->assertStatus(401);

        $this->actingAsRole(User::STUDENT);
        $this->getJson('/api/admin/courses')->assertForbidden();
        $this->postJson('/api/admin/courses', ['title' => 'X', 'price' => 1, 'status' => 'draft'])->assertForbidden();
        $this->assertDatabaseCount('courses', 0);
    }

    public function test_admin_sees_every_course_and_an_instructor_only_their_own(): void
    {
        $instructor = $this->userWithRole(User::INSTRUCTOR);
        $mine = $this->ownedCourse($instructor, ['title' => 'Kursus saya', 'status' => Course::DRAFT]);
        $this->course(100000, ['title' => 'Kursus orang lain']);

        $this->actingAsRole(User::ADMIN);
        $this->getJson('/api/admin/courses')->assertOk()->assertJsonCount(2, 'data');

        $this->actingAs($instructor);
        $this->getJson('/api/admin/courses')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $mine->id)
            ->assertJsonPath('data.0.status', 'draft')
            ->assertJsonPath('data.0.instructor.id', $instructor->id);
    }

    public function test_an_instructor_always_owns_the_courses_they_create(): void
    {
        $other = $this->userWithRole(User::INSTRUCTOR);
        $instructor = $this->actingAsRole(User::INSTRUCTOR);

        $this->postJson('/api/admin/courses', [
            'title' => 'Laravel Dasar', 'description' => 'Belajar dari nol.', 'price' => 199000,
            'thumbnail_url' => 'https://example.com/laravel.png', 'status' => 'draft', 'instructor_id' => $other->id,
        ])->assertCreated()
            ->assertJsonPath('data.instructor.id', $instructor->id)
            ->assertJsonPath('data.thumbnail_url', 'https://example.com/laravel.png');
    }

    public function test_an_admin_can_assign_an_instructor_but_only_a_real_one(): void
    {
        $instructor = $this->userWithRole(User::INSTRUCTOR);
        $student = $this->userWithRole(User::STUDENT);
        $this->actingAsRole(User::ADMIN);

        $base = ['title' => 'Go untuk Pemula', 'price' => 175000, 'status' => 'published'];
        $this->postJson('/api/admin/courses', $base + ['instructor_id' => $instructor->id])
            ->assertCreated()
            ->assertJsonPath('data.instructor.id', $instructor->id);
        $this->postJson('/api/admin/courses', $base + ['instructor_id' => $student->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors('instructor_id');
    }

    public function test_course_input_is_validated(): void
    {
        $this->actingAsRole(User::ADMIN);

        $this->postJson('/api/admin/courses', [
            'title' => '', 'price' => -5, 'status' => 'archived', 'thumbnail_url' => 'javascript:alert(1)',
        ])->assertStatus(422)->assertJsonValidationErrors(['title', 'price', 'status', 'thumbnail_url']);
    }

    public function test_an_instructor_cannot_touch_another_instructors_course(): void
    {
        $owner = $this->userWithRole(User::INSTRUCTOR);
        $course = $this->ownedCourse($owner, ['title' => 'Asli']);
        $this->actingAsRole(User::INSTRUCTOR);

        $this->getJson("/api/admin/courses/{$course->id}")->assertForbidden();
        $this->putJson("/api/admin/courses/{$course->id}", ['title' => 'Dibajak'])->assertForbidden();
        $this->deleteJson("/api/admin/courses/{$course->id}")->assertForbidden();
        $this->assertSame('Asli', $course->fresh()->title);
    }

    public function test_an_instructor_can_edit_their_course_but_not_reassign_it(): void
    {
        $instructor = $this->actingAsRole(User::INSTRUCTOR);
        $other = $this->userWithRole(User::INSTRUCTOR);
        $course = $this->ownedCourse($instructor);

        $this->putJson("/api/admin/courses/{$course->id}", ['title' => 'Judul baru', 'status' => 'draft', 'instructor_id' => $other->id])
            ->assertOk()
            ->assertJsonPath('data.title', 'Judul baru')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.instructor.id', $instructor->id);
    }

    public function test_drafts_are_hidden_from_students(): void
    {
        $draft = $this->course(100000, ['title' => 'Belum siap', 'status' => Course::DRAFT]);
        $this->course(150000, ['title' => 'Sudah terbit']);

        $this->getJson('/api/courses')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Sudah terbit')
            ->assertJsonPath('data.0.is_active', true)
            ->assertJsonMissingPath('data.0.instructor_id');
        $this->getJson("/api/courses/{$draft->id}")->assertNotFound();

        $this->actingAsRole(User::STUDENT);
        $this->postJson('/api/orders', ['course_id' => $draft->id])->assertNotFound();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_a_course_with_orders_cannot_be_deleted(): void
    {
        $course = $this->course();
        $this->order(User::factory()->create(), $course, 'pending');
        Http::fake();
        $this->actingAsRole(User::ADMIN);

        $this->deleteJson("/api/admin/courses/{$course->id}")->assertStatus(409);
        $this->assertModelExists($course);
        Http::assertNothingSent();
    }

    public function test_deleting_a_course_removes_its_content_first(): void
    {
        $course = $this->course();
        $this->fakeContent(["DELETE /courses/{$course->id}/content" => Http::response(null, 204)]);
        $this->actingAsRole(User::ADMIN);

        $this->deleteJson("/api/admin/courses/{$course->id}")->assertNoContent();
        $this->assertModelMissing($course);
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), "/courses/{$course->id}/content"));
    }

    public function test_the_course_stays_when_a_tryout_was_already_taken(): void
    {
        $course = $this->course();
        $this->fakeContent(["DELETE /courses/{$course->id}/content" => Http::response(['error' => 'tryout already has attempts and cannot be deleted'], 409)]);
        $this->actingAsRole(User::ADMIN);

        $this->deleteJson("/api/admin/courses/{$course->id}")->assertStatus(409);
        $this->assertModelExists($course);
    }

    public function test_paid_students_and_managers_can_still_open_a_draft(): void
    {
        $instructor = $this->userWithRole(User::INSTRUCTOR);
        $draft = $this->course(100000, ['status' => Course::DRAFT]);
        $draft->forceFill(['instructor_id' => $instructor->id])->save();
        $buyer = User::factory()->create();
        $this->order($buyer, $draft, \App\Models\Order::PAID);

        $this->getJson("/api/courses/{$draft->id}")->assertNotFound();
        Sanctum::actingAs(User::factory()->create());
        $this->getJson("/api/courses/{$draft->id}")->assertNotFound();

        Sanctum::actingAs($buyer);
        $this->getJson("/api/courses/{$draft->id}")->assertOk()->assertJsonPath('data.status', 'draft');

        Sanctum::actingAs($instructor);
        $this->getJson("/api/courses/{$draft->id}")->assertOk();
    }

    public function test_the_course_stays_when_its_content_cannot_be_removed(): void
    {
        $course = $this->course();
        Http::fake(fn () => throw new ConnectionException('Connection refused'));
        $this->actingAsRole(User::ADMIN);

        $this->deleteJson("/api/admin/courses/{$course->id}")->assertStatus(503);
        $this->assertModelExists($course);
    }
}
