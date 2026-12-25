<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Course extends Model
{
    public const DRAFT = 'draft';
    public const PUBLISHED = 'published';
    public const STATUSES = [self::DRAFT, self::PUBLISHED];

    // is_active is kept for older clients: it is true exactly when the course is published.
    protected $fillable = ['title', 'description', 'price', 'thumbnail_url', 'status', 'is_active'];

    protected $attributes = ['status' => self::PUBLISHED];

    protected $appends = ['is_active'];

    protected $hidden = ['instructor_id'];

    protected function isActive(): Attribute
    {
        return Attribute::make(
            get: fn () => $this->status === self::PUBLISHED,
            set: fn ($value) => ['status' => $value ? self::PUBLISHED : self::DRAFT],
        );
    }

    /** Courses students can see and buy. Drafts are only visible in the admin panel. */
    public function scopePublished(Builder $query): Builder
    {
        return $query->where('status', self::PUBLISHED);
    }

    public function instructor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'instructor_id');
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }
}
