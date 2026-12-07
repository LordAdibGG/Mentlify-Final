<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PasswordResetNotification extends Notification
{
    public function __construct(public string $token, public string $email)
    {
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = rtrim((string) config('mentlify.frontend_url'), '/').'/reset-password?token='.$this->token.'&email='.urlencode($this->email);

        return (new MailMessage)
            ->subject('Atur ulang kata sandi Mentlify')
            ->line('Kami menerima permintaan untuk mengatur ulang kata sandi akunmu.')
            ->action('Atur Ulang Kata Sandi', $url)
            ->line('Tautan berlaku 60 menit. Kalau bukan kamu yang meminta, abaikan e-mail ini.');
    }
}
