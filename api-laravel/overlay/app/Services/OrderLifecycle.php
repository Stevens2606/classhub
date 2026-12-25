<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\Promo;
use App\Models\RefundCase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * The only place an order's status changes. Each change locks the order row, checks that the
 * move is allowed, keeps the promo usage right and writes a history entry, all in one transaction.
 */
class OrderLifecycle
{
    public const SOURCE_CHECKOUT = 'checkout';
    public const SOURCE_MIDTRANS = 'midtrans';
    public const SOURCE_STUDENT = 'student';
    public const SOURCE_SYSTEM = 'system';
    public const SOURCE_SIMULATOR = 'simulator';
    public const SOURCE_ADMIN = 'admin';

    /**
     * Allowed moves. A paid order only moves on a refund. Orders that ended without payment can
     * still become paid, because Midtrans may report a payment that arrived just before the end.
     */
    private const TRANSITIONS = [
        Order::PENDING => [Order::PAID, Order::FAILED, Order::EXPIRED, Order::CANCELLED],
        Order::PAID => [Order::REFUNDED],
        Order::FAILED => [Order::PAID],
        Order::EXPIRED => [Order::PAID],
        Order::CANCELLED => [Order::PAID],
        Order::REFUNDED => [],
    ];

    /** Ending without payment gives the promo use back; a late payment takes it again. */
    private const RELEASES_PROMO = [Order::FAILED, Order::EXPIRED, Order::CANCELLED];

    /** Writes the first history entry of a new order. */
    public function opened(Order $order, string $source = self::SOURCE_CHECKOUT): void
    {
        $this->record($order, null, $order->status, $source);
    }

    /**
     * Moves the order to $to if that is allowed from its current (locked) status.
     * Returns the fresh order and whether the status changed.
     *
     * @return array{0: Order, 1: bool}
     */
    public function transition(Order $order, string $to, string $source, array $notification = []): array
    {
        return DB::transaction(function () use ($order, $to, $source, $notification) {
            $locked = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
            $from = $locked->status;
            $allowed = in_array($to, self::TRANSITIONS[$from] ?? [], true);

            if ($allowed) {
                $this->openRefundCaseForDuplicatePayment($locked, $from, $to);
                $locked->status = $to;
                if ($to === Order::PAID) {
                    $locked->paid_at = now();
                }
                $locked->save();
                $this->adjustPromo($locked, $from, $to);
            }

            // Midtrans notifications are kept even when they change nothing (retries, late news).
            if ($allowed || $source === self::SOURCE_MIDTRANS) {
                $this->record($locked, $from, $locked->status, $source, $notification);
            }

            return [$locked, $allowed];
        });
    }

    /**
     * A late payment for an order that had already ended (expired/cancelled/failed) is honored,
     * because the money was really received. If the student meanwhile bought the course with
     * another order, they have paid twice: a refund case is opened for an admin (and logged).
     */
    private function openRefundCaseForDuplicatePayment(Order $order, string $from, string $to): void
    {
        if ($to !== Order::PAID || $from === Order::PENDING) {
            return;
        }
        $otherPaid = Order::where('user_id', $order->user_id)
            ->where('course_id', $order->course_id)
            ->where('status', Order::PAID)
            ->whereKeyNot($order->id)
            ->first(['id', 'order_code']);
        if ($otherPaid === null) {
            return;
        }
        // One case per order: a retried notification cannot open a second one.
        RefundCase::firstOrCreate(['order_id' => $order->id], [
            'duplicate_of_order_id' => $otherPaid->id,
            'user_id' => $order->user_id,
            'course_id' => $order->course_id,
            'amount' => $order->gross_amount,
        ]);
        Log::warning("Duplicate payment: order {$order->order_code} was paid late, but {$otherPaid->order_code} already paid for the same course. A refund case was opened.");
    }

    /**
     * A late payment takes its promo use again even if the promo has meanwhile been used up by
     * others (used_count may then exceed max_uses): the customer has paid that price already.
     */
    private function adjustPromo(Order $order, string $from, string $to): void
    {
        if ($order->promo_id === null) {
            return;
        }
        $released = fn (string $status) => in_array($status, self::RELEASES_PROMO, true);

        if (! $released($from) && $released($to)) {
            Promo::whereKey($order->promo_id)->where('used_count', '>', 0)->decrement('used_count');
        } elseif ($released($from) && ! $released($to)) {
            Promo::whereKey($order->promo_id)->increment('used_count');
        }
    }

    private function record(Order $order, ?string $from, string $to, string $source, array $notification = []): void
    {
        OrderStatusHistory::create([
            'order_id' => $order->id,
            'from_status' => $from,
            'to_status' => $to,
            'source' => $source,
            'transaction_status' => isset($notification['transaction_status']) ? mb_substr((string) $notification['transaction_status'], 0, 30) : null,
            'fraud_status' => isset($notification['fraud_status']) ? mb_substr((string) $notification['fraud_status'], 0, 30) : null,
        ]);
    }
}
