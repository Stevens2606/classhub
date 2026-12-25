<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Users and their roles. Admin only: this is how instructors are appointed. */
class UserController extends Controller
{
    private const PAGE_SIZE = 50;

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'role' => ['nullable', Rule::in(User::ROLES)],
            'search' => ['nullable', 'string', 'max:100'],
        ]);

        $users = User::query()
            ->when($data['role'] ?? null, fn ($q, $role) => $q->where('role', $role))
            ->when($data['search'] ?? null, function ($q, $search) {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $q->where(fn ($w) => $w->where('name', 'like', $like)->orWhere('email', 'like', $like));
            })
            ->orderBy('name')
            ->limit(self::PAGE_SIZE)
            ->get(['id', 'name', 'email', 'role', 'email_verified_at', 'created_at']);

        return response()->json(['data' => $users]);
    }

    public function updateRole(Request $request, User $user): JsonResponse
    {
        $data = $request->validate(['role' => ['required', Rule::in(User::ROLES)]]);

        // An admin cannot change their own role, so the last admin can never lock everyone out.
        if ($user->id === $request->user()->id) {
            return response()->json(['message' => 'You cannot change your own role.'], 409);
        }

        $user->forceFill(['role' => $data['role']])->save();

        return response()->json(['data' => $user->only(['id', 'name', 'email', 'role'])]);
    }
}
