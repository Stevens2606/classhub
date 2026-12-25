<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RateLimitTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_busy_tryout_session_does_not_use_up_the_profile_limit(): void
    {
        $user = User::factory()->create(['email_verified_at' => now()]);
        $headers = ['Authorization' => 'Bearer '.$user->createToken('api')->plainTextToken];

        // 30 requests in another throttled group (tryouts, 120 per minute)...
        for ($i = 0; $i < 30; $i++) {
            $this->getJson('/api/attempts/999999', $headers);
        }

        // ...still leave the profile's own 20 per minute untouched.
        $this->putJson('/api/auth/me', ['name' => 'Rina'], $headers)->assertOk();
    }

    public function test_changing_the_password_is_limited_to_ten_tries_a_minute(): void
    {
        $user = User::factory()->create(['email_verified_at' => now()]);
        $headers = ['Authorization' => 'Bearer '.$user->createToken('api')->plainTextToken];

        for ($i = 0; $i < 10; $i++) {
            $this->putJson('/api/auth/password', ['current_password' => 'salah', 'password' => 'baru12345', 'password_confirmation' => 'baru12345'], $headers)
                ->assertStatus(422);
        }
        $this->putJson('/api/auth/password', [], $headers)->assertStatus(429);
    }

    public function test_forgot_password_is_limited_per_ip(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/forgot-password', ['email' => "x{$i}@example.com"])->assertOk();
        }
        $this->postJson('/api/auth/forgot-password', ['email' => 'y@example.com'])->assertStatus(429);
    }
}
