<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    public const PENDING = 'pending';
    public const PAID = 'paid';
    public const FAILED = 'failed';       // payment denied or failed
    public const EXPIRED = 'expired';     // not paid in time
    public const CANCELLED = 'cancelled'; // cancelled by the student or at Midtrans
    public const REFUNDED = 'refunded';   // paid, then refunded: the course is no longer accessible

    public const STATUSES = [self::PENDING, self::PAID, self::FAILED, self::EXPIRED, self::CANCELLED, self::REFUNDED];

    /** How long a student has to pay a new order. */
    public const PAYMENT_WINDOW_HOURS = 24;

    protected $fillable = [
        'order_code', 'user_id', 'course_id', 'promo_id',
        'original_amount', 'discount_amount', 'gross_amount',
        'status', 'snap_token', 'redirect_url', 'paid_at', 'expires_at',
    ];

    protected $casts = ['paid_at' => 'datetime', 'expires_at' => 'datetime'];

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function promo(): BelongsTo
    {
        return $this->belongsTo(Promo::class);
    }

    public function histories(): HasMany
    {
        return $this->hasMany(OrderStatusHistory::class)->orderBy('id');
    }

    /** A pending order whose payment time has run out (the expiry job may not have run yet). */
    public function isOverdue(): bool
    {
        return $this->status === self::PENDING && $this->expires_at !== null && ! $this->expires_at->isFuture();
    }
}
