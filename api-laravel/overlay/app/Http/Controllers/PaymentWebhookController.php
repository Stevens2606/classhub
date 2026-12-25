<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Services\MidtransService;
use App\Services\OrderLifecycle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentWebhookController extends Controller
{
    /** Receives Midtrans payment notifications. The signature proves the call really comes from Midtrans. */
    public function handle(Request $request, MidtransService $midtrans, OrderLifecycle $lifecycle): JsonResponse
    {
        $payload = $request->all();

        foreach (['order_id', 'status_code', 'gross_amount', 'signature_key', 'transaction_status'] as $field) {
            if (! isset($payload[$field]) || ! is_scalar($payload[$field])) {
                return response()->json(['message' => 'Invalid payload.'], 400);
            }
        }

        if (! $midtrans->signatureIsValid($payload)) {
            return response()->json(['message' => 'Invalid signature.'], 403);
        }

        $order = Order::where('order_code', $payload['order_id'])->first();
        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        if ((int) round((float) $payload['gross_amount']) !== $order->gross_amount) {
            return response()->json(['message' => 'Amount mismatch.'], 400);
        }

        // Retries and late notifications are safe: OrderLifecycle only allows forward moves
        // (a paid order changes only on a refund) and keeps every notification in the history.
        $fraud = isset($payload['fraud_status']) && is_scalar($payload['fraud_status']) ? (string) $payload['fraud_status'] : null;
        $target = $this->mapStatus((string) $payload['transaction_status'], $fraud, $order->status);
        $lifecycle->transition($order, $target ?? $order->status, OrderLifecycle::SOURCE_MIDTRANS, $payload);

        return response()->json(['message' => 'OK']);
    }

    /**
     * Midtrans transaction status -> our order status. null means "no change", for example a
     * card payment held for fraud review (capture + challenge) or a partial refund.
     */
    private function mapStatus(string $transactionStatus, ?string $fraudStatus, string $current): ?string
    {
        return match ($transactionStatus) {
            'settlement' => Order::PAID,
            'capture' => $fraudStatus === 'challenge' ? null : Order::PAID,
            'pending' => null,
            'expire' => Order::EXPIRED,
            // A cancel after a card capture voids a payment we already counted: the money goes back.
            'cancel' => $current === Order::PAID ? Order::REFUNDED : Order::CANCELLED,
            'deny', 'failure' => Order::FAILED,
            'refund' => Order::REFUNDED,
            default => null, // partial_refund, authorize and unknown statuses are only recorded
        };
    }
}
