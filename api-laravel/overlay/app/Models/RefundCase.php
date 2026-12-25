<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RefundCase extends Model
{
    public const OPEN = 'open';
    public const RESOLVED = 'resolved';

    protected $fillable = ['order_id', 'duplicate_of_order_id', 'user_id', 'course_id', 'amount', 'status', 'note'];

    protected $attributes = ['status' => self::OPEN];

    protected $casts = ['resolved_at' => 'datetime'];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function duplicateOf(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'duplicate_of_order_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }
}
