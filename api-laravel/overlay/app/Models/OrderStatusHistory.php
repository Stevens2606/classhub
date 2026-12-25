<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class OrderStatusHistory extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['order_id', 'from_status', 'to_status', 'source', 'transaction_status', 'fraud_status'];

    protected $casts = ['created_at' => 'datetime'];
}
