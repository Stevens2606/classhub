<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\RefundCase;
use App\Services\OrderLifecycle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Double payments that an admin must refund by hand. Admin only. */
class RefundCaseController extends Controller
{
    private const PAGE_SIZE = 100;

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['nullable', Rule::in([RefundCase::OPEN, RefundCase::RESOLVED, 'all'])]]);
        $status = $data['status'] ?? RefundCase::OPEN;

        $cases = RefundCase::with(['order:id,order_code,paid_at', 'duplicateOf:id,order_code', 'user:id,name,email', 'course:id,title', 'resolver:id,name'])
            ->when($status !== 'all', fn ($q) => $q->where('status', $status))
            ->latest('id')
            ->limit(self::PAGE_SIZE)
            ->get()
            ->map(fn (RefundCase $case) => $this->present($case));

        return response()->json(['data' => $cases, 'open_count' => $this->openCount()]);
    }

    private function openCount(): int
    {
        return RefundCase::where('status', RefundCase::OPEN)->count();
    }

    /** For the badge in the admin menu. */
    public function count(): JsonResponse
    {
        return response()->json(['data' => ['open' => $this->openCount()]]);
    }

    /**
     * The admin refunded the payment outside ClassHub (in the Midtrans dashboard or by transfer).
     * The refunded order becomes "refunded"; the student keeps the course through the other order.
     */
    public function resolve(Request $request, RefundCase $refundCase, OrderLifecycle $lifecycle): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:500']]);

        $result = DB::transaction(function () use ($refundCase, $data, $request, $lifecycle) {
            $case = RefundCase::whereKey($refundCase->id)->lockForUpdate()->firstOrFail();
            if ($case->status === RefundCase::RESOLVED) {
                return null;
            }
            $lifecycle->transition($case->order, Order::REFUNDED, OrderLifecycle::SOURCE_ADMIN);
            $case->forceFill([
                'status' => RefundCase::RESOLVED,
                'resolved_by' => $request->user()->id,
                'resolved_at' => now(),
                'note' => $data['note'] ?? null,
            ])->save();

            return $case;
        });

        if ($result === null) {
            return response()->json(['message' => 'This refund case is already resolved.'], 409);
        }

        $result->load(['order:id,order_code,paid_at,status', 'duplicateOf:id,order_code', 'user:id,name,email', 'course:id,title', 'resolver:id,name']);

        return response()->json(['data' => $this->present($result), 'open_count' => $this->openCount()]);
    }

    private function present(RefundCase $case): array
    {
        return [
            'id' => $case->id,
            'status' => $case->status,
            'amount' => $case->amount,
            'order_code' => $case->order?->order_code,
            'paid_at' => $case->order?->paid_at,
            'duplicate_of_order_code' => $case->duplicateOf?->order_code,
            'student' => $case->user?->only(['id', 'name', 'email']),
            'course' => $case->course?->only(['id', 'title']),
            'resolved_by' => $case->resolver?->name,
            'resolved_at' => $case->resolved_at,
            'note' => $case->note,
            'created_at' => $case->created_at,
        ];
    }
}
