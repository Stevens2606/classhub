<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class PasswordResetMail extends Mailable
{
    public function __construct(public User $user, public string $url)
    {
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Atur ulang kata sandi ClassHub');
    }

    public function content(): Content
    {
        return new Content(view: 'emails.password-reset', with: [
            'name' => $this->user->name,
            'minutes' => (int) config('auth.passwords.users.expire', 60),
        ]);
    }
}
