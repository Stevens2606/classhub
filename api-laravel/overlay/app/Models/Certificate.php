<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Certificate extends Model
{
    /** No 0/O or 1/I, so a code read aloud or typed from paper is not misread. */
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    protected $fillable = ['code', 'user_id', 'course_id', 'student_name', 'course_title', 'score', 'issued_at'];

    protected $casts = ['issued_at' => 'datetime', 'score' => 'integer'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    /** CERT-XXXX-XXXX, unique. */
    public static function newCode(): string
    {
        do {
            $part = fn () => implode('', array_map(
                fn () => self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)],
                range(1, 4),
            ));
            $code = 'CERT-'.$part().'-'.$part();
        } while (self::where('code', $code)->exists());

        return $code;
    }

    /** A certificate stays valid while the student still owns the course (not refunded). */
    public function isValid(): bool
    {
        return $this->user !== null && $this->user->hasPaidFor($this->course_id);
    }

    public function present(): array
    {
        return [
            'code' => $this->code,
            'student_name' => $this->student_name,
            'course_title' => $this->course_title,
            'course_id' => $this->course_id,
            'score' => $this->score,
            'issued_at' => $this->issued_at,
            'valid' => $this->isValid(),
        ];
    }
}
