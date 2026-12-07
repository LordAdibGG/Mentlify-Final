<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class VerifyEmailNotification extends Notification
{
    public function __construct(private string $url)
    {
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Verifikasi e-mail Mentlify')
            ->greeting('Halo '.$notifiable->name.'!')
            ->line('Klik tombol di bawah untuk mengaktifkan akun Mentlify kamu. Tautan berlaku 24 jam.')
            ->action('Verifikasi E-mail', $this->url)
            ->line('Jika kamu tidak merasa mendaftar, abaikan e-mail ini.');
    }
}
