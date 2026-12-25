<?php

namespace App\Policies;

use App\Models\Course;
use App\Models\User;

class CoursePolicy
{
    /** Admins manage every course; instructors only the courses they own. */
    public function manage(User $user, Course $course): bool
    {
        return $user->isAdmin()
            || ($user->role === User::INSTRUCTOR && $course->instructor_id === $user->id);
    }
}
