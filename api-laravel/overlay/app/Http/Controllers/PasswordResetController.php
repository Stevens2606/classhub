<?php

namespace App\Http\Controllers;

use App\Mail\PasswordResetMail;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;

/** "Forgot password": a one-time link by email, handled by Laravel's password broker. */
class PasswordResetController extends Controller
{
    public function forgot(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);

        // Only verified accounts get a link. The answer is the same in every case (unknown
        // email, unverified, or a link sent less than a minute ago), so emails cannot be probed.
        // The mail goes out after the response, so neither its time nor a mail server error
        // tells an existing account apart.
        $user = User::where('email', $data['email'])->whereNotNull('email_verified_at')->first();
        if ($user) {
            Password::sendResetLink(['email' => $user->email], function (User $user, string $token) {
                $mail = new PasswordResetMail($user, $this->resetUrl($user, $token));
                dispatch(function () use ($user, $mail) {
                    try {
                        Mail::to($user->email)->send($mail);
                    } catch (\Throwable $e) {
                        Log::error("Password reset mail for user {$user->id} failed: {$e->getMessage()}");
                    }
                })->afterResponse();
            });
        }

        return response()->json(['message' => 'If the email belongs to a verified account, a reset link was sent.']);
    }

    /** Sets the new password and signs the account out everywhere. */
    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'max:100', 'confirmed'],
        ]);

        $status = Password::reset($data, function (User $user, string $password) {
            $user->forceFill(['password' => $password])->save();
            $user->tokens()->delete();
        });

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'This reset link is invalid or has expired.'], 422);
        }

        return response()->json(['message' => 'Password reset. You can sign in with the new password.']);
    }

    private function resetUrl(User $user, string $token): string
    {
        $query = http_build_query(['token' => $token, 'email' => $user->email]);

        return rtrim((string) config('classhub.frontend_url'), '/').'#/reset-password?'.$query;
    }
}
