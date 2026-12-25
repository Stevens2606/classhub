<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    public const STUDENT = 'student';
    public const INSTRUCTOR = 'instructor';
    public const ADMIN = 'admin';
    public const ROLES = [self::STUDENT, self::INSTRUCTOR, self::ADMIN];

    // role is deliberately not fillable: nobody can choose a role while registering.
    protected $fillable = ['name', 'email', 'password'];

    protected $attributes = ['role' => self::STUDENT];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function hasRole(string ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    public function isAdmin(): bool
    {
        return $this->role === self::ADMIN;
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
