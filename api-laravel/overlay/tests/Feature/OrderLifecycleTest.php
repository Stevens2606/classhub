<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

/** Payment window, cancelling, expiring, and the one-open-order-per-course rule. */
class OrderLifecycleTest extends TestCase
{
    use CreatesCatalog;
    use RefreshDatabase;

    private function student(): User
    {
        return tap(User::factory()->create(), fn (User $user) => Sanctum::actingAs($user));
    }

    public function test_a_new_order_has_24_hours_to_be_paid_and_starts_its_history(): void
    {
        $this->freezeSecond();
        $course = $this->course();
        $this->student();

        $response = $this->postJson('/api/orders', ['course_id' => $course->id])->assertCreated();
        $this->assertTrue(now()->addHours(24)->equalTo(\Illuminate\Support\Carbon::parse($response->json('data.expires_at'))));
        $code = $response->json('data.order_code');

        $this->getJson("/api/orders/{$code}")
            ->assertOk()
            ->assertJsonPath('data.history.0.status', 'pending')
            ->assertJsonPath('data.history.0.source', 'checkout');
    }

    public function test_the_midtrans_payment_page_closes_with_the_payment_window(): void
    {
        config(['classhub.midtrans.server_key' => 'SB-Mid-server-test']);
        Http::fake(['app.sandbox.midtrans.com/*' => Http::response(['token' => 't', 'redirect_url' => 'https://app.sandbox.midtrans.com/x'], 201)]);
        $course = $this->course();
        $this->student();

        $this->postJson('/api/orders', ['course_id' => $course->id])->assertCreated();

        Http::assertSent(fn (Request $r) => $r['expiry']['unit'] === 'hour' && $r['expiry']['duration'] === 24);
    }

    public function test_an_open_order_blocks_a_second_checkout_for_the_same_course(): void
    {
        $course = $this->course();
        $other = $this->course(99000, ['title' => 'Kursus lain']);
        $student = $this->student();
        $open = $this->order($student, $course);

        $this->postJson('/api/orders', ['course_id' => $course->id])
            ->assertStatus(409)
            ->assertJsonPath('order_code', $open->order_code);
        $this->postJson('/api/orders', ['course_id' => $other->id])->assertCreated();
        $this->assertDatabaseCount('orders', 2);
    }

    public function test_an_overdue_order_does_not_block_and_is_expired_on_the_spot(): void
    {
        $course = $this->course();
        $promo = $this->promo('LAMA', 'fixed', 10000, ['used_count' => 1]);
        $student = $this->student();
        $old = $this->order($student, $course, Order::PENDING, null, ['promo_id' => $promo->id, 'expires_at' => now()->subMinute()]);

        $this->postJson('/api/orders', ['course_id' => $course->id])->assertCreated();

        $this->assertSame(Order::EXPIRED, $old->fresh()->status);
        $this->assertSame(0, $promo->fresh()->used_count);
    }

    public function test_a_failed_or_cancelled_order_does_not_block_buying_again(): void
    {
        $course = $this->course();
        $student = $this->student();
        $this->order($student, $course, Order::CANCELLED);
        $this->order($student, $course, Order::FAILED);

        $this->postJson('/api/orders', ['course_id' => $course->id])->assertCreated();
    }

    public function test_a_student_cancels_their_pending_order_and_the_promo_comes_back(): void
    {
        $course = $this->course();
        $promo = $this->promo('BATAL', 'percent', 10, ['used_count' => 1]);
        $student = $this->student();
        $order = $this->order($student, $course, Order::PENDING, 135000, ['promo_id' => $promo->id]);

        $this->postJson("/api/orders/{$order->order_code}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $this->assertSame(0, $promo->fresh()->used_count);
        $this->assertDatabaseHas('order_status_histories', ['order_id' => $order->id, 'to_status' => 'cancelled', 'source' => 'student']);

        // Cancelling twice is refused and does not give the promo back twice.
        $this->postJson("/api/orders/{$order->order_code}/cancel")->assertStatus(409);
        $this->assertSame(0, $promo->fresh()->used_count);
    }

    public function test_cancelling_also_cancels_the_transaction_at_midtrans(): void
    {
        config(['classhub.midtrans.server_key' => 'SB-Mid-server-test']);
        Http::fake(['api.sandbox.midtrans.com/*' => Http::response(['status_code' => '200'])]);
        $student = $this->student();
        $order = $this->order($student, $this->course());

        $this->postJson("/api/orders/{$order->order_code}/cancel")->assertOk();

        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && str_ends_with($r->url(), "/v2/{$order->order_code}/cancel"));
    }

    public function test_a_midtrans_outage_does_not_stop_the_student_from_cancelling(): void
    {
        config(['classhub.midtrans.server_key' => 'SB-Mid-server-test']);
        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('down'));
        $student = $this->student();
        $order = $this->order($student, $this->course());

        $this->postJson("/api/orders/{$order->order_code}/cancel")->assertOk();
        $this->assertSame(Order::CANCELLED, $order->fresh()->status);
    }

    public function test_only_the_owner_can_cancel_and_only_while_pending(): void
    {
        $course = $this->course();
        $theirs = $this->order(User::factory()->create(), $course);
        $student = $this->student();
        $paid = $this->order($student, $this->course(1000, ['title' => 'Lain']), Order::PAID);

        $this->postJson("/api/orders/{$theirs->order_code}/cancel")->assertNotFound();
        $this->assertSame(Order::PENDING, $theirs->fresh()->status);

        $this->postJson("/api/orders/{$paid->order_code}/cancel")->assertStatus(409);
        $this->assertSame(Order::PAID, $paid->fresh()->status);
    }

    public function test_cancelling_requires_a_login(): void
    {
        $order = $this->order(User::factory()->create(), $this->course());

        $this->postJson("/api/orders/{$order->order_code}/cancel")->assertStatus(401);
    }

    public function test_the_expiry_job_expires_only_overdue_pending_orders(): void
    {
        $course = $this->course();
        $promo = $this->promo('JOB', 'fixed', 10000, ['used_count' => 1]);
        $user = User::factory()->create();
        $overdue = $this->order($user, $course, Order::PENDING, null, ['promo_id' => $promo->id, 'expires_at' => now()->subSecond()]);
        $fresh = $this->order($user, $course, Order::PENDING, null, ['expires_at' => now()->addHour()]);
        $paid = $this->order($user, $course, Order::PAID, null, ['expires_at' => now()->subDay()]);

        $this->artisan('orders:expire')->expectsOutput('Expired 1 order(s).')->assertSuccessful();
        $this->artisan('orders:expire')->expectsOutput('Expired 0 order(s).')->assertSuccessful();

        $this->assertSame(Order::EXPIRED, $overdue->fresh()->status);
        $this->assertSame(Order::PENDING, $fresh->fresh()->status);
        $this->assertSame(Order::PAID, $paid->fresh()->status);
        $this->assertSame(0, $promo->fresh()->used_count);
        $this->assertDatabaseHas('order_status_histories', ['order_id' => $overdue->id, 'from_status' => 'pending', 'to_status' => 'expired', 'source' => 'system']);
    }

    public function test_the_expiry_job_is_scheduled_every_five_minutes(): void
    {
        $event = collect(app(Schedule::class)->events())->first(fn ($e) => str_contains((string) $e->command, 'orders:expire'));

        $this->assertNotNull($event, 'orders:expire must be scheduled');
        $this->assertSame('*/5 * * * *', $event->expression);
    }
}
