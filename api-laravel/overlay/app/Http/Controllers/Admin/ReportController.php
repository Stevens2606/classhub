<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Sales report. Admin only. */
class ReportController extends Controller
{
    private const DEFAULT_DAYS = 30;
    private const TOP_COURSES = 5;

    public function sales(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        $to = isset($data['to']) ? Carbon::parse($data['to'])->endOfDay() : now()->endOfDay();
        $from = isset($data['from']) ? Carbon::parse($data['from'])->startOfDay() : $to->copy()->subDays(self::DEFAULT_DAYS - 1)->startOfDay();
        $range = [$from, $to];

        // Revenue counts payments received in the range; order counts use when the order was placed.
        $paid = Order::where('status', Order::PAID)->whereBetween('paid_at', $range);

        $statusCounts = Order::whereBetween('created_at', $range)
            ->selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $top = (clone $paid)
            ->selectRaw('course_id, count(*) as orders, sum(gross_amount) as revenue')
            ->groupBy('course_id')
            ->orderByDesc('orders')
            ->orderByDesc('revenue')
            ->limit(self::TOP_COURSES)
            ->get();
        $titles = Course::whereIn('id', $top->pluck('course_id'))->pluck('title', 'id');

        return response()->json(['data' => [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'revenue' => (int) (clone $paid)->sum('gross_amount'),
            'paid_orders' => (clone $paid)->count(),
            'orders_by_status' => [
                Order::PENDING => (int) ($statusCounts[Order::PENDING] ?? 0),
                Order::PAID => (int) ($statusCounts[Order::PAID] ?? 0),
                Order::FAILED => (int) ($statusCounts[Order::FAILED] ?? 0),
            ],
            'top_courses' => $top->map(fn ($row) => [
                'course_id' => (int) $row->course_id,
                'title' => $titles[$row->course_id] ?? null,
                'orders' => (int) $row->orders,
                'revenue' => (int) $row->revenue,
            ])->values(),
        ]]);
    }
}
