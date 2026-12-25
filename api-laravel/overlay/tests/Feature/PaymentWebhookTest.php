<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

class PaymentWebhookTest extends TestCase
{
    use CreatesCatalog;
    use RefreshDatabase;

    private const SERVER_KEY = 'test-server-key';

    protected function setUp(): void
    {
        parent::setUp();
        config(['classhub.midtrans.server_key' => self::SERVER_KEY]);
    }

    private function pendingOrder(int $amount = 135000): Order
    {
        return $this->order(User::factory()->create(), $this->course(150000), Order::PENDING, $amount);
    }

    /** Builds a Midtrans-style notification, signed the way Midtrans signs it. */
    private function notification(Order $order, array $overrides = [], string $key = self::SERVER_KEY): array
    {
        $payload = array_merge([
            'order_id' => $order->order_code,
            'status_code' => '200',
            'gross_amount' => number_format($order->gross_amount, 2, '.', ''),
            'transaction_status' => 'settlement',
        ], $overrides);

        $payload['signature_key'] ??= hash('sha512',
            $payload['order_id'].$payload['status_code'].$payload['gross_amount'].$key);

        return $payload;
    }

    public function test_a_valid_settlement_marks_the_order_paid(): void
    {
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();

        $order->refresh();
        $this->assertSame(Order::PAID, $order->status);
        $this->assertNotNull($order->paid_at);
    }

    public function test_a_wrong_signature_is_refused(): void
    {
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, [], 'some-other-key'))
            ->assertStatus(403);

        $this->assertSame(Order::PENDING, $order->fresh()->status);
    }

    public function test_every_notification_is_refused_when_no_server_key_is_configured(): void
    {
        config(['classhub.midtrans.server_key' => '']);
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, [], ''))
            ->assertStatus(403);

        $this->assertSame(Order::PENDING, $order->fresh()->status);
    }

    public function test_a_payload_with_missing_fields_is_a_bad_request(): void
    {
        $this->postJson('/api/payments/midtrans/notification', ['order_id' => 'CH-X'])->assertStatus(400);
    }

    public function test_an_unknown_order_returns_404(): void
    {
        $order = $this->pendingOrder();
        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['order_id' => 'CH-DOESNOTEXIST']))
            ->assertNotFound();
    }

    public function test_an_amount_that_does_not_match_the_order_is_refused(): void
    {
        $order = $this->pendingOrder(135000);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['gross_amount' => '1.00']))
            ->assertStatus(400);

        $this->assertSame(Order::PENDING, $order->fresh()->status);
    }

    public function test_a_retried_notification_changes_nothing(): void
    {
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();
        $firstPaidAt = $order->fresh()->paid_at;

        $this->travel(5)->minutes();
        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();

        $this->assertEquals($firstPaidAt, $order->fresh()->paid_at);
        $this->assertSame(Order::PAID, $order->fresh()->status);
    }

    public static function pendingOutcomes(): array
    {
        return [
            'settlement' => ['settlement', null, Order::PAID],
            'capture accepted' => ['capture', 'accept', Order::PAID],
            'capture without fraud status' => ['capture', null, Order::PAID],
            'capture under review' => ['capture', 'challenge', Order::PENDING],
            'pending' => ['pending', null, Order::PENDING],
            'expire' => ['expire', null, Order::EXPIRED],
            'cancel' => ['cancel', null, Order::CANCELLED],
            'deny' => ['deny', null, Order::FAILED],
            'failure' => ['failure', null, Order::FAILED],
            'refund of an unpaid order' => ['refund', null, Order::PENDING],
            'unknown status' => ['authorize', null, Order::PENDING],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('pendingOutcomes')]
    public function test_each_midtrans_status_moves_a_pending_order(string $transaction, ?string $fraud, string $expected): void
    {
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, array_filter([
            'transaction_status' => $transaction, 'fraud_status' => $fraud,
        ])))->assertOk();

        $this->assertSame($expected, $order->fresh()->status);
        // Every accepted notification is kept, whether it changed the status or not.
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $order->id, 'source' => 'midtrans', 'transaction_status' => $transaction,
            'from_status' => 'pending', 'to_status' => $expected,
        ]);
    }

    public function test_a_refund_takes_the_course_away(): void
    {
        $order = $this->pendingOrder();
        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();
        $this->assertTrue(User::find($order->user_id)->hasPaidFor($order->course_id));

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'partial_refund']))->assertOk();
        $this->assertSame(Order::PAID, $order->fresh()->status);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'refund']))->assertOk();
        $this->assertSame(Order::REFUNDED, $order->fresh()->status);
        $this->assertFalse(User::find($order->user_id)->hasPaidFor($order->course_id));
    }

    public function test_a_cancel_after_a_card_capture_is_treated_as_a_refund(): void
    {
        $order = $this->pendingOrder();
        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'capture', 'fraud_status' => 'accept']))->assertOk();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'cancel']))->assertOk();

        $this->assertSame(Order::REFUNDED, $order->fresh()->status);
        $this->assertFalse(User::find($order->user_id)->hasPaidFor($order->course_id));
    }

    public function test_a_late_payment_for_a_course_paid_again_meanwhile_is_flagged_for_refund(): void
    {
        $late = $this->pendingOrder();
        $late->update(['status' => Order::CANCELLED]);
        $this->order(User::find($late->user_id), $late->course, Order::PAID);
        \Illuminate\Support\Facades\Log::spy();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($late))->assertOk();

        $this->assertSame(Order::PAID, $late->fresh()->status);
        $this->assertDatabaseHas('refund_cases', [
            'order_id' => $late->id, 'user_id' => $late->user_id, 'course_id' => $late->course_id,
            'amount' => $late->gross_amount, 'status' => 'open',
        ]);
        // A retried notification does not open a second case.
        $this->postJson('/api/payments/midtrans/notification', $this->notification($late))->assertOk();
        $this->assertDatabaseCount('refund_cases', 1);
        \Illuminate\Support\Facades\Log::shouldHaveReceived('warning')
            ->withArgs(fn (string $message) => str_contains($message, 'Duplicate payment') && str_contains($message, $late->order_code));
    }

    public function test_a_late_payment_without_another_paid_order_opens_no_refund_case(): void
    {
        $late = $this->pendingOrder();
        $late->update(['status' => Order::EXPIRED]);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($late))->assertOk();

        $this->assertSame(Order::PAID, $late->fresh()->status);
        $this->assertDatabaseCount('refund_cases', 0);
    }

    public function test_expire_and_cancel_give_the_promo_use_back(): void
    {
        foreach (['expire', 'cancel', 'deny'] as $transaction) {
            $promo = $this->promo('P'.strtoupper($transaction), 'fixed', 15000, ['used_count' => 1]);
            $order = $this->pendingOrder();
            $order->update(['promo_id' => $promo->id]);

            $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => $transaction]))->assertOk();
            $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => $transaction]))->assertOk();

            $this->assertSame(0, $promo->fresh()->used_count, "{$transaction} must return the promo use exactly once");
        }
    }

    public function test_a_payment_that_arrives_after_the_order_expired_still_counts(): void
    {
        $promo = $this->promo('TELAT', 'fixed', 15000, ['used_count' => 1]);
        $order = $this->pendingOrder();
        $order->update(['promo_id' => $promo->id]);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'expire']))->assertOk();
        $this->assertSame(0, $promo->fresh()->used_count);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();

        $this->assertSame(Order::PAID, $order->fresh()->status);
        $this->assertSame(1, $promo->fresh()->used_count, 'the promo use is taken again');
        // (pendingOrder() inserts the order directly, so there is no checkout entry here.)
        $this->assertSame(['expired', 'paid'], $order->histories()->pluck('to_status')->all());
    }

    public function test_a_paid_order_is_never_downgraded(): void
    {
        $order = $this->pendingOrder();
        $this->postJson('/api/payments/midtrans/notification', $this->notification($order))->assertOk();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, ['transaction_status' => 'expire']))
            ->assertOk();

        $this->assertSame(Order::PAID, $order->fresh()->status);
    }

    public function test_a_card_payment_under_fraud_review_stays_pending_until_accepted(): void
    {
        $order = $this->pendingOrder();

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, [
            'transaction_status' => 'capture', 'fraud_status' => 'challenge',
        ]))->assertOk();
        $this->assertSame(Order::PENDING, $order->fresh()->status);

        $this->postJson('/api/payments/midtrans/notification', $this->notification($order, [
            'transaction_status' => 'capture', 'fraud_status' => 'accept',
        ]))->assertOk();
        $this->assertSame(Order::PAID, $order->fresh()->status);
    }
}
