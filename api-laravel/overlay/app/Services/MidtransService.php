<?php

namespace App\Services;

use App\Models\Course;
use App\Models\Order;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Thin client for the Midtrans Snap API (sandbox by default).
 */
class MidtransService
{
    public function isConfigured(): bool
    {
        return filled(config('classhub.midtrans.server_key'));
    }

    /**
     * Creates a Snap transaction and returns its token and payment page URL.
     *
     * @return array{token:string, redirect_url:string}
     *
     * @throws \Illuminate\Http\Client\RequestException
     */
    public function createSnap(Order $order, User $user, Course $course): array
    {
        $response = Http::withBasicAuth((string) config('classhub.midtrans.server_key'), '')
            ->acceptJson()
            ->timeout(10)
            ->post(config('classhub.midtrans.snap_url'), [
                'transaction_details' => [
                    'order_id' => $order->order_code,
                    'gross_amount' => $order->gross_amount,
                ],
                'item_details' => [[
                    'id' => 'course-'.$course->id,
                    'price' => $order->gross_amount,
                    'quantity' => 1,
                    'name' => mb_substr($course->title, 0, 50),
                ]],
                'customer_details' => [
                    'first_name' => $user->name,
                    'email' => $user->email,
                ],
                // The payment page closes when our own payment window does.
                'expiry' => [
                    'start_time' => $order->created_at->format('Y-m-d H:i:s O'),
                    'unit' => 'hour',
                    'duration' => Order::PAYMENT_WINDOW_HOURS,
                ],
            ])
            ->throw();

        return [
            'token' => $response->json('token'),
            'redirect_url' => $response->json('redirect_url'),
        ];
    }

    /**
     * Asks Midtrans to cancel the transaction, so the student cannot pay a cancelled order.
     * Best effort: 404 means the student never picked a payment method, so there is nothing to
     * cancel; other failures are logged. If a payment still gets through, the notification
     * marks the order paid anyway (see OrderLifecycle).
     */
    public function cancel(Order $order): void
    {
        if (! $this->isConfigured()) {
            return;
        }
        try {
            $response = Http::withBasicAuth((string) config('classhub.midtrans.server_key'), '')
                ->acceptJson()
                ->timeout(10)
                ->post(rtrim((string) config('classhub.midtrans.api_url'), '/').'/v2/'.rawurlencode($order->order_code).'/cancel');
            $code = (string) $response->json('status_code', $response->status());
            if ($response->failed() || ! in_array($code, ['200', '404', '412'], true)) {
                Log::warning("Midtrans cancel of {$order->order_code} answered {$code}.");
            }
        } catch (ConnectionException $e) {
            Log::warning("Midtrans cancel of {$order->order_code} failed: ".$e->getMessage());
        }
    }

    /** Verifies the signature Midtrans puts on every payment notification. */
    public function signatureIsValid(array $payload): bool
    {
        $serverKey = (string) config('classhub.midtrans.server_key');
        if ($serverKey === '') {
            return false;
        }

        $expected = hash('sha512',
            ($payload['order_id'] ?? '').($payload['status_code'] ?? '').($payload['gross_amount'] ?? '').$serverKey);

        return hash_equals($expected, (string) ($payload['signature_key'] ?? ''));
    }
}
