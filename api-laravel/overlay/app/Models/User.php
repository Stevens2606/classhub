<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = ['name', 'email', 'password'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    /** Course content (materials, tryouts) is only for students with a paid order. */
    public function hasPaidFor(int $courseId): bool
    {
        return Order::where('user_id', $this->id)
            ->where('course_id', $courseId)
            ->where('status', Order::PAID)
            ->exists();
    }
}
