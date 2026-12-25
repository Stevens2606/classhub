<?php

namespace App\Http\Controllers;

use App\Models\Course;
use App\Models\Order;
use App\Models\User;
use App\Services\MidtransService;
use App\Services\OrderLifecycle;
use App\Services\PricingService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class OrderController extends Controller
{
    public function __construct(private readonly OrderLifecycle $lifecycle)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $orders = Order::with('course:id,title')
            ->where('user_id', $request->user()->id)
            ->latest()
            ->latest('id')
            ->get()
            ->map(fn (Order $order) => $this->present($order));

        return response()->json(['data' => $orders]);
    }

    public function show(Request $request, Order $order): JsonResponse
    {
        abort_unless($order->user_id === $request->user()->id, 404);
        $order->load(['course:id,title', 'histories']);

        return response()->json(['data' => $this->present($order) + [
            'history' => $order->histories->map(fn ($h) => [
                'status' => $h->to_status,
                'source' => $h->source,
                'at' => $h->created_at,
            ])->values(),
        ]]);
    }

    public function store(Request $request, PricingService $pricing, MidtransService $midtrans): JsonResponse
    {
        $data = $request->validate([
            'course_id' => 'required|integer|exists:courses,id',
            'promo_code' => 'nullable|string|max:50',
        ]);

        $user = $request->user();
        $course = Course::published()->findOrFail($data['course_id']);

        try {
            // Everything below commits together: if the payment gateway call fails,
            // the order and the promo usage are rolled back.
            $result = DB::transaction(function () use ($data, $user, $course, $pricing, $midtrans) {
                // Locking the student's row makes two checkouts of the same student run one
                // after the other, so the checks below cannot both pass.
                User::whereKey($user->id)->lockForUpdate()->first();

                if ($blocked = $this->purchaseBlocked($user, $course)) {
                    return $blocked;
                }

                $promo = $pricing->resolvePromo($data['promo_code'] ?? null, lock: true);
                $quote = $pricing->quote($course, $promo);

                $order = Order::create([
                    'order_code' => 'CH-'.Str::upper(Str::random(10)),
                    'user_id' => $user->id,
                    'course_id' => $course->id,
                    'promo_id' => $promo?->id,
                    'original_amount' => $quote['original'],
                    'discount_amount' => $quote['discount'],
                    'gross_amount' => $quote['total'],
                    'status' => Order::PENDING,
                    'expires_at' => now()->addHours(Order::PAYMENT_WINDOW_HOURS),
                ]);
                $promo?->increment('used_count');
                $this->lifecycle->opened($order);

                if ($quote['total'] === 0) {
                    // Fully discounted: nothing to pay.
                    [$order] = $this->lifecycle->transition($order, Order::PAID, OrderLifecycle::SOURCE_CHECKOUT);

                    return $order;
                }

                if ($midtrans->isConfigured()) {
                    $snap = $midtrans->createSnap($order, $user, $course);
                    $order->update(['snap_token' => $snap['token'], 'redirect_url' => $snap['redirect_url']]);
                }

                return $order;
            });
        } catch (ConnectionException|RequestException $e) {
            Log::error('Midtrans request failed: '.$e->getMessage());

            return response()->json(['message' => 'The payment service is unavailable. Please try again.'], 502);
        }

        if ($result instanceof JsonResponse) {
            return $result;
        }

        return response()->json([
            'data' => $this->present($result->load('course:id,title')),
            'payment_configured' => $midtrans->isConfigured(),
        ], 201);
    }

    /** A student may cancel their own order while it waits for payment. */
    public function cancel(Request $request, Order $order, MidtransService $midtrans): JsonResponse
    {
        abort_unless($order->user_id === $request->user()->id, 404);

        [$order, $changed] = $this->lifecycle->transition($order, Order::CANCELLED, OrderLifecycle::SOURCE_STUDENT);
        if (! $changed) {
            return response()->json(['message' => 'Only an order that is waiting for payment can be cancelled.'], 409);
        }
        $midtrans->cancel($order);

        return response()->json(['data' => $this->present($order->load('course:id,title'))]);
    }

    /** Local development only: pretends Midtrans reported a successful payment. */
    public function simulatePaid(Request $request, Order $order): JsonResponse
    {
        abort_unless($order->user_id === $request->user()->id, 404);
        if ($order->status === Order::PENDING && ! $order->isOverdue()) {
            [$order] = $this->lifecycle->transition($order, Order::PAID, OrderLifecycle::SOURCE_SIMULATOR);
        }

        return response()->json(['data' => $this->present($order->fresh()->load('course:id,title'))]);
    }

    /**
     * A student cannot buy a course they already own, nor start a second checkout while an
     * order for it still waits for payment. A pending order whose time ran out is expired here
     * instead of blocking (the scheduled job may not have reached it yet).
     */
    private function purchaseBlocked(User $user, Course $course): ?JsonResponse
    {
        if ($user->hasPaidFor($course->id)) {
            return response()->json(['message' => 'You are already enrolled in this course.'], 409);
        }

        $pending = Order::where('user_id', $user->id)
            ->where('course_id', $course->id)
            ->where('status', Order::PENDING)
            ->get();
        foreach ($pending as $order) {
            if ($order->isOverdue()) {
                // A payment notification may have arrived since the list was read: the transition
                // re-reads the order under its lock, and only an order that really expired is skipped.
                [$order, $changed] = $this->lifecycle->transition($order, Order::EXPIRED, OrderLifecycle::SOURCE_SYSTEM);
                if ($changed) {
                    continue; // it really expired
                }
                if ($order->status === Order::PAID) {
                    return response()->json(['message' => 'You are already enrolled in this course.'], 409);
                }
                if ($order->status !== Order::PENDING) {
                    continue; // it ended in another way meanwhile (cancelled, failed)
                }
            }

            return response()->json([
                'message' => 'You already have an order for this course that is waiting for payment.',
                'order_code' => $order->order_code,
            ], 409);
        }

        return null;
    }

    private function present(Order $order): array
    {
        return [
            'order_code' => $order->order_code,
            'course' => $order->course?->only(['id', 'title']),
            'original_amount' => $order->original_amount,
            'discount_amount' => $order->discount_amount,
            'gross_amount' => $order->gross_amount,
            'status' => $order->status,
            'snap_token' => $order->snap_token,
            'redirect_url' => $order->redirect_url,
            'paid_at' => $order->paid_at,
            'expires_at' => $order->expires_at,
            'created_at' => $order->created_at,
        ];
    }
}
