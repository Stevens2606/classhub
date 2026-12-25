<?php

namespace App\Console\Commands;

use App\Models\Order;
use App\Services\OrderLifecycle;
use Illuminate\Console\Command;

/**
 * Expires pending orders whose payment window has passed and gives their promo use back.
 * Scheduled every five minutes (routes/console.php). Safe to run at any time, also twice at
 * once: each order is re-checked under a row lock before it changes.
 */
class ExpirePendingOrders extends Command
{
    protected $signature = 'orders:expire';

    protected $description = 'Expire pending orders that were not paid in time';

    private const BATCH = 200;

    public function handle(OrderLifecycle $lifecycle): int
    {
        $expired = 0;
        Order::where('status', Order::PENDING)
            ->where('expires_at', '<=', now())
            ->chunkById(self::BATCH, function ($orders) use ($lifecycle, &$expired) {
                foreach ($orders as $order) {
                    [, $changed] = $lifecycle->transition($order, Order::EXPIRED, OrderLifecycle::SOURCE_SYSTEM);
                    $expired += $changed ? 1 : 0;
                }
            });

        $this->info("Expired {$expired} order(s).");

        return self::SUCCESS;
    }
}
