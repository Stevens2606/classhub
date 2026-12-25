<?php

namespace Tests\Feature;

use App\Mail\PasswordResetMail;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ProfileTest extends TestCase
{
    use RefreshDatabase;

    private function verifiedUser(array $attributes = []): User
    {
        return User::factory()->create($attributes + ['password' => 'lama12345', 'email_verified_at' => now()]);
    }

    private function bearer(User $user): array
    {
        return ['Authorization' => 'Bearer '.$user->createToken('api')->plainTextToken];
    }

    public function test_a_user_can_change_their_name(): void
    {
        $user = $this->verifiedUser(['name' => 'Rina']);

        $this->putJson('/api/auth/me', ['name' => '  Rina Aulia  '], $this->bearer($user))
            ->assertOk()
            ->assertJsonPath('user.name', 'Rina Aulia')
            ->assertJsonPath('user.role', 'student');
        $this->assertSame('Rina Aulia', $user->fresh()->name);
    }

    public function test_the_name_is_validated_and_the_role_cannot_be_changed(): void
    {
        $user = $this->verifiedUser(['name' => 'Rina']);
        $headers = $this->bearer($user);

        $this->putJson('/api/auth/me', ['name' => ''], $headers)->assertStatus(422)->assertJsonValidationErrors('name');
        $this->putJson('/api/auth/me', ['name' => str_repeat('a', 101)], $headers)->assertStatus(422);
        $this->putJson('/api/auth/me', ['name' => 'Rina', 'role' => 'admin', 'email' => 'x@y.z'], $headers)->assertOk();
        $this->assertSame('student', $user->fresh()->role);
        $this->assertNotSame('x@y.z', $user->fresh()->email);
    }

    public function test_profile_changes_need_a_login(): void
    {
        $this->putJson('/api/auth/me', ['name' => 'X'])->assertUnauthorized();
        $this->putJson('/api/auth/password', [])->assertUnauthorized();
    }

    public function test_changing_the_password_signs_out_other_devices_only(): void
    {
        $user = $this->verifiedUser();
        $other = $user->createToken('phone')->plainTextToken;
        $headers = $this->bearer($user);

        $this->putJson('/api/auth/password', [
            'current_password' => 'lama12345', 'password' => 'baru12345', 'password_confirmation' => 'baru12345',
        ], $headers)->assertOk();

        $this->assertTrue(Hash::check('baru12345', $user->fresh()->password));
        $this->assertSame(1, $user->tokens()->count());
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/auth/me', $headers)->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$other}"])->assertUnauthorized();
    }

    public function test_the_current_password_must_be_right(): void
    {
        $user = $this->verifiedUser();
        $headers = $this->bearer($user);

        $this->putJson('/api/auth/password', [
            'current_password' => 'salah123', 'password' => 'baru12345', 'password_confirmation' => 'baru12345',
        ], $headers)->assertStatus(422)->assertJsonValidationErrors('current_password');

        $this->putJson('/api/auth/password', [
            'current_password' => 'lama12345', 'password' => 'baru12345', 'password_confirmation' => 'lain12345',
        ], $headers)->assertStatus(422)->assertJsonValidationErrors('password');

        $this->putJson('/api/auth/password', [
            'current_password' => 'lama12345', 'password' => 'pendek', 'password_confirmation' => 'pendek',
        ], $headers)->assertStatus(422)->assertJsonValidationErrors('password');

        $this->assertTrue(Hash::check('lama12345', $user->fresh()->password));
    }

    public function test_forgot_password_mails_a_link_that_resets_the_password_once(): void
    {
        Mail::fake();
        $user = $this->verifiedUser(['email' => 'rina@example.com']);
        $user->createToken('old-device');

        $this->postJson('/api/auth/forgot-password', ['email' => 'rina@example.com'])->assertOk();

        $url = null;
        Mail::assertSent(PasswordResetMail::class, function (PasswordResetMail $mail) use (&$url) {
            $url = $mail->url;

            return $mail->hasTo('rina@example.com');
        });
        $this->assertStringContainsString('#/reset-password?', $url);
        parse_str(parse_url($url, PHP_URL_FRAGMENT) ? explode('?', parse_url($url, PHP_URL_FRAGMENT), 2)[1] : '', $query);
        $this->assertSame('rina@example.com', $query['email']);

        $reset = ['token' => $query['token'], 'email' => 'rina@example.com', 'password' => 'baru12345', 'password_confirmation' => 'baru12345'];
        $this->postJson('/api/auth/reset-password', $reset)->assertOk();
        $this->assertTrue(Hash::check('baru12345', $user->fresh()->password));
        $this->assertSame(0, $user->tokens()->count(), 'every device is signed out');

        // The link works only once.
        $this->postJson('/api/auth/reset-password', ['password' => 'lagi12345', 'password_confirmation' => 'lagi12345'] + $reset)->assertStatus(422);
        $this->postJson('/api/auth/login', ['email' => 'rina@example.com', 'password' => 'baru12345'])->assertOk();
    }

    public function test_forgot_password_answers_the_same_for_unknown_and_unverified_emails(): void
    {
        Mail::fake();
        $this->verifiedUser(['email' => 'belum@example.com', 'email_verified_at' => null]);

        $known = $this->postJson('/api/auth/forgot-password', ['email' => 'belum@example.com'])->assertOk()->json('message');
        $unknown = $this->postJson('/api/auth/forgot-password', ['email' => 'tidakada@example.com'])->assertOk()->json('message');

        $this->assertSame($known, $unknown);
        Mail::assertNothingSent();
        $this->postJson('/api/auth/forgot-password', ['email' => 'bukan-email'])->assertStatus(422);
    }

    public function test_a_failing_mail_server_still_gives_the_same_answer(): void
    {
        $this->verifiedUser(['email' => 'rina@example.com']);
        Mail::shouldReceive('to')->andThrow(new \RuntimeException('smtp down'));

        $this->postJson('/api/auth/forgot-password', ['email' => 'rina@example.com'])
            ->assertOk()
            ->assertJsonPath('message', 'If the email belongs to a verified account, a reset link was sent.');
    }

    public function test_a_wrong_reset_token_changes_nothing(): void
    {
        $user = $this->verifiedUser(['email' => 'rina@example.com']);

        $this->postJson('/api/auth/reset-password', [
            'token' => 'palsu', 'email' => 'rina@example.com', 'password' => 'baru12345', 'password_confirmation' => 'baru12345',
        ])->assertStatus(422);
        $this->assertTrue(Hash::check('lama12345', $user->fresh()->password));
    }
}
