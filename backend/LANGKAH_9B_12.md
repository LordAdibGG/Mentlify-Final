# Langkah 9b–12 (pasang di atas proyek yang sudah ada)

    php artisan migrate
    php artisan db:seed --class=AdminSeeder     # menambah admin_sengketa dan admin_keuangan
    php artisan test                            # 25 tes harus lolos
    php artisan serve
    php artisan schedule:work                   # terminal lain: kedaluwarsa + cairkan koin tiap menit

Perlu PHP 8.4.1 atau lebih baru (Laravel 13 di vendor memakai sintaks PHP 8.4).

Akun admin (password AdminPassw0rd): verifikator@, sengketa@, keuangan@, superadmin@ mentlify.test

## Endpoint baru
- POST /api/webhooks/topup (header X-Signature = HMAC-SHA256 isi request, kunci MENTLIFY_WEBHOOK_SECRET; saat local dipakai dev-webhook-secret)
- GET /api/admin/audit-logs, GET /api/admin/audit-logs/verify, POST /api/admin/mentors/{id}/reopen-verification (super_admin)
- GET/POST/DELETE /api/mentor/date-blocks (blokir tanggal mentor)
- GET/POST/DELETE /api/me/availabilities (jadwal luang mentee)
- POST /api/bookings, GET /api/bookings?as=mentee|mentor, GET /api/bookings/{id}
- POST /api/bookings/{id}/confirm {meeting_url}, /reject {reason}, /checkin {otp}
