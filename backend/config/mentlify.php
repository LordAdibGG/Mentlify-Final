<?php

return [

    'kurs_per_koin' => 1000,

    'topup_expiry_hours' => 24,

    'promo_bonus_days' => 90,

    'packages' => [
        'P10'  => ['harga' => 10000,  'utama' => 10,  'bonus' => 0,  'label' => null],
        'P25'  => ['harga' => 25000,  'utama' => 25,  'bonus' => 2,  'label' => null],
        'P50'  => ['harga' => 50000,  'utama' => 50,  'bonus' => 5,  'label' => null],
        'P100' => ['harga' => 100000, 'utama' => 100, 'bonus' => 15, 'label' => 'Populer'],
        'P200' => ['harga' => 200000, 'utama' => 200, 'bonus' => 40, 'label' => 'Best Value'],
    ],

    'match_weights' => [
        'topik' => 0.40,
        'jadwal' => 0.30,
        'rating' => 0.20,
        'tarif' => 0.10,
    ],

    'recommendation' => [
        'horizon_days' => 14,
        'min_lead_hours' => (int) env('MENTLIFY_MIN_LEAD_HOURS', 3),
        'per_page' => 20,
        'new_mentor_reviews' => 5,
        'full_schedule_slots' => 10,
    ],

    'webhook_secret' => env('MENTLIFY_WEBHOOK_SECRET'),

    'midtrans' => [
        'enabled' => filter_var(env('MIDTRANS_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'is_production' => filter_var(env('MIDTRANS_IS_PRODUCTION', false), FILTER_VALIDATE_BOOLEAN),
        'server_key' => trim((string) env('MIDTRANS_SERVER_KEY', '')),
        'client_key' => trim((string) env('MIDTRANS_CLIENT_KEY', '')),
    ],

    'signed_url_ttl_minutes' => (int) env('MENTLIFY_SIGNED_URL_TTL_MINUTES', 5),

    'commission_percent' => 20,

    'session' => [
        'duration_minutes' => 60,
        'checkin_open_minutes' => (int) env('MENTLIFY_CHECKIN_OPEN_MINUTES', 15),
        'report_open_minutes' => 15,
        'otp_window_minutes' => (int) env('MENTLIFY_OTP_WINDOW_MINUTES', 15),
        'report_window_minutes' => (int) env('MENTLIFY_OTP_WINDOW_MINUTES', 15),
        'otp_max_attempts' => 5,
        'refund_lot_days' => 7,
    ],

    'cancellation' => [
        'full_refund_hours' => 24,
        'half_refund_hours' => 6,
        'half_refund_percent' => 50,

        'mentor_violation_hours' => 6,
    ],

    'dispute' => [
        'timezone' => 'Asia/Jakarta',
        'sla_working_days' => 3,
        'reminder_working_day' => 2,
    ],

    'review' => [
        'comment_max' => 500,
    ],

    'payout' => [
        'min_coins' => 100,
        'fee_percent' => 5,
    ],

    'frontend_url' => env('MENTLIFY_FRONTEND_URL', 'http://localhost:5173'),
    'allowed_email_domains' => array_filter(array_map('trim',
    explode(',', strtolower(env('MENTLIFY_ALLOWED_EMAIL_DOMAINS', 'umrah.ac.id'))))),

    'gamification' => [
        'xp_per_level' => 100,
        'chest_bonus_xp' => 10,
        'daily_quiz_limit' => 5,
        'xp_min' => 5,
        'xp_max' => 20,
    ],

    'missions' => [
        'profil' => ['title' => 'Lengkapi Profil, Avatar & Pilih Minat', 'xp' => 20, 'coins' => 15],
        'jadwal' => ['title' => 'Atur Jadwal Luang Mingguan', 'xp' => 20, 'coins' => 10],
        'sesi_perdana' => ['title' => 'Top-Up atau Pesan Sesi Perdana', 'xp' => 50, 'coins' => 15],
    ],

    'mentor_missions' => [
        'profil_mentor' => ['title' => 'Lengkapi Profil, Bio, Avatar & Topik Keahlian', 'xp' => 0, 'coins' => 0],
        'jadwal_mentor' => ['title' => 'Atur Jadwal Ketersediaan Mengajar', 'xp' => 0, 'coins' => 0],
        'buat_soal' => ['title' => 'Buat Minimal 1 Soal di Bank Soal', 'xp' => 0, 'coins' => 0],
    ],
];
