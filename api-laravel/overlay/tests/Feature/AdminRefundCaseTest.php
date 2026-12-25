<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\RefundCase;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class AdminRefundCaseTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    /** A student who paid twice for one course, with the open case that results. */
    private function doublePayment(): RefundCase
    {
        $student = User::factory()->create(['name' => 'Rina Aulia']);
        $course = $this->course(150000, ['title' => 'Laravel Dasar']);
        $kept = $this->order($student, $course, Order::PAID);
        $late = $this->order($student, $course, Order::PAID);

        return RefundCase::create([
            'order_id' => $late->id, 'duplicate_of_order_id' => $kept->id,
            'user_id' => $student->id, 'course_id' => $course->id, 'amount' => 150000,
        ]);
    }

    public function test_refund_cases_are_admin_only(): void
    {
        $case = $this->doublePayment();

        foreach ([User::STUDENT, User::INSTRUCTOR] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/admin/refund-cases')->assertForbidden();
            $this->getJson('/api/admin/refund-cases/count')->assertForbidden();
            $this->postJson("/api/admin/refund-cases/{$case->id}/resolve")->assertForbidden();
        }
        $this->assertSame(RefundCase::OPEN, $case->fresh()->status);
    }

    public function test_an_admin_sees_open_cases_and_their_count(): void
    {
        $case = $this->doublePayment();
        $done = $this->doublePayment();
        $done->forceFill(['status' => RefundCase::RESOLVED])->save();
        $this->actingAsRole(User::ADMIN);

        $this->getJson('/api/admin/refund-cases/count')->assertOk()->assertJsonPath('data.open', 1);
        $this->getJson('/api/admin/refund-cases')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('open_count', 1)
            ->assertJsonPath('data.0.id', $case->id)
            ->assertJsonPath('data.0.amount', 150000)
            ->assertJsonPath('data.0.student.name', 'Rina Aulia')
            ->assertJsonPath('data.0.course.title', 'Laravel Dasar')
            ->assertJsonPath('data.0.order_code', $case->order->order_code)
            ->assertJsonPath('data.0.duplicate_of_order_code', $case->duplicateOf->order_code);
        $this->getJson('/api/admin/refund-cases?status=resolved')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $done->id);
        $this->getJson('/api/admin/refund-cases?status=all')->assertJsonCount(2, 'data');
        $this->getJson('/api/admin/refund-cases?status=weird')->assertStatus(422);
    }

    public function test_marking_a_case_refunded_closes_it_and_refunds_only_the_duplicate_order(): void
    {
        $case = $this->doublePayment();
        $admin = $this->actingAsRole(User::ADMIN);

        $this->postJson("/api/admin/refund-cases/{$case->id}/resolve", ['note' => 'Dikembalikan lewat dashboard Midtrans'])
            ->assertOk()
            ->assertJsonPath('data.status', 'resolved')
            ->assertJsonPath('data.resolved_by', $admin->name)
            ->assertJsonPath('open_count', 0);

        $case->refresh();
        $this->assertSame('Dikembalikan lewat dashboard Midtrans', $case->note);
        $this->assertNotNull($case->resolved_at);
        $this->assertSame(Order::REFUNDED, $case->order->status);
        $this->assertSame(Order::PAID, $case->duplicateOf->status);
        $this->assertTrue($case->user->hasPaidFor($case->course_id), 'the student keeps the course');
        $this->assertDatabaseHas('order_status_histories', ['order_id' => $case->order_id, 'from_status' => 'paid', 'to_status' => 'refunded', 'source' => 'admin']);
    }

    public function test_a_case_cannot_be_resolved_twice(): void
    {
        $case = $this->doublePayment();
        $this->actingAsRole(User::ADMIN);

        $this->postJson("/api/admin/refund-cases/{$case->id}/resolve")->assertOk();
        $this->postJson("/api/admin/refund-cases/{$case->id}/resolve")->assertStatus(409);
        $this->assertSame(1, $case->order->histories()->where('source', 'admin')->count());
    }

    public function test_the_note_is_validated(): void
    {
        $case = $this->doublePayment();
        $this->actingAsRole(User::ADMIN);

        $this->postJson("/api/admin/refund-cases/{$case->id}/resolve", ['note' => str_repeat('x', 501)])
            ->assertStatus(422)
            ->assertJsonValidationErrors('note');
        $this->assertSame(RefundCase::OPEN, $case->fresh()->status);
    }
}
