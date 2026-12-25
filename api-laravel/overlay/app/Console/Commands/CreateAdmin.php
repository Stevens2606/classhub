<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/**
 * Creates the first admin account (or promotes an existing account).
 *   php artisan classhub:create-admin admin@example.com --name="Admin ClassHub"
 * The password is asked interactively unless --password is given (for scripts).
 */
class CreateAdmin extends Command
{
    protected $signature = 'classhub:create-admin
                            {email : Email address of the admin}
                            {--name=Administrator : Display name for a new account}
                            {--password= : Password for a new account (asked if omitted)}';

    protected $description = 'Create an admin account, or give an existing account the admin role';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        if (Validator::make(['email' => $email], ['email' => 'required|email|max:255'])->fails()) {
            $this->error('Please give a valid email address.');

            return self::FAILURE;
        }

        $user = User::where('email', $email)->first();
        if ($user) {
            $user->forceFill(['role' => User::ADMIN, 'email_verified_at' => $user->email_verified_at ?? now()])->save();
            $this->info("{$email} is now an admin.");

            return self::SUCCESS;
        }

        $password = (string) ($this->option('password') ?? $this->secret('Password (min. 8 characters)'));
        if (strlen($password) < 8) {
            $this->error('The password must be at least 8 characters.');

            return self::FAILURE;
        }

        $user = User::create(['name' => (string) $this->option('name'), 'email' => $email, 'password' => $password]);
        $user->forceFill(['role' => User::ADMIN, 'email_verified_at' => now()])->save();
        $this->info("Admin account {$email} created.");

        return self::SUCCESS;
    }
}
