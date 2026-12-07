# Langkah 16–20

Zip ini hanya berisi file baru dan file yang diubah. Tidak ada `vendor`, `.env`, atau database.
Salin ke proyek yang sudah berisi langkah 1–15, pilih replace.

## Pasang

```powershell
cd D:\mentlify-fix\mentlify-api
composer dump-autoload
php artisan migrate
php artisan test
```

`migrate` menjalankan 4 migration baru (reviews, payouts, app_notifications, tabel modul opsional).
Seeder tidak berubah. Pastikan `AdminSeeder` pernah dijalankan: peran `admin_keuangan` dipakai di langkah 17.

File lama yang ikut diganti: `routes/api.php`, `config/mentlify.php`, `BookingService.php`, `DisputeService.php`
(hanya menambah pengiriman notifikasi; aturan bisnisnya tidak berubah).

## Langkah 16: ulasan dan moderasi
- `POST /api/bookings/{id}/review` (rating 1–5, komentar maks. 500). Hanya mentee pemilik sesi, hanya sesi `selesai`, satu ulasan per sesi.
- `GET /api/mentors/{id}/reviews` ulasan yang tampil (nama mentee disingkat). `GET /api/mentor/reviews` untuk mentor sendiri.
- `rating_avg` dan `rating_count` mentor dihitung ulang dari ulasan yang tampil. Di bawah 5 ulasan tetap berlabel "Mentor Baru".
- Moderasi (admin_verifikator dan super_admin): `GET /api/admin/reviews`, `POST /api/admin/reviews/{id}/hide` (catatan wajib), `POST .../restore`. Tercatat di AuditLog.

## Langkah 17: payout dan admin keuangan
- Mentor: `GET/POST /api/mentor/payouts`, `GET /api/mentor/payouts/{id}`. Minimal 100 koin, hanya saldo pendapatan (redeemable).
  1 koin = Rp1.000, biaya 5% (Rp100.000 menjadi Rp95.000). Koin ditahan saat diajukan.
- Admin keuangan: `GET /api/admin/payouts`, `GET /api/admin/payouts/{id}`, `GET /api/admin/payouts/summary`
  (super admin boleh melihat). `POST .../{id}/pay` (nomor referensi transfer wajib) dan `POST .../{id}/reject` (catatan wajib, koin kembali)
  hanya untuk `admin_keuangan`. Semuanya tercatat di AuditLog.
- `summary` menghitung komisi sesi, koin yang tidak dikembalikan saat mentee batal, biaya payout, dan antrean, dari data yang sudah ada.

## Langkah 18: notifikasi
- `GET /api/notifications` (`?unread=1`), `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`.
- Dikirim untuk: booking baru, dikonfirmasi, ditolak, dibatalkan, sesi selesai (minta ulasan), sengketa dibuka dan diputus,
  pengingat SLA ke admin sengketa, ulasan baru atau disembunyikan, payout baru, dibayar, ditolak.
- Gagal mengirim notifikasi tidak membatalkan transaksi utama.

## Langkah 19: akun
- `POST /api/password/forgot` dan `POST /api/password/reset`. Respons forgot selalu sama. Token berlaku 60 menit, sekali pakai,
  semua sesi lama dicabut. E-mail memakai mailer Laravel; di `APP_ENV=local` respons memuat `dev_reset_token`.
  Atur `MENTLIFY_FRONTEND_URL` di `.env` untuk tautan di e-mail.
- `DELETE /api/me` (kata sandi wajib). Anonimisasi, bukan hapus baris. Ditolak kalau ada sesi aktif atau payout berjalan.
  Kalau masih ada saldo, kirim `acknowledge_balance_loss: true` (saldo hangus). Akun admin tidak bisa dihapus sendiri.
- Admin verifikator dan super admin: `GET /api/admin/users`, `GET /api/admin/users/{id}`, `POST /api/admin/users/{id}/status`
  (`active`, `suspended`, `blocked`). Alasan wajib untuk tangguhkan dan blokir. Blokir dan buka blokir hanya super admin.
  Akun admin dan akun sendiri tidak bisa diubah. Token dicabut saat ditangguhkan atau diblokir.

## Langkah 20: modul opsional
- Mentor (sudah disetujui): `GET/POST/PUT/DELETE /api/mentor/question-bank`. XP soal 5–20, 4 pilihan.
- Mentee: `GET /api/gamification` (XP, level, streak), `GET /api/gamification/quiz/daily`, `POST /api/gamification/quiz/answer`,
  `GET /api/gamification/missions`, `POST /api/gamification/missions/{code}/claim`, `POST /api/gamification/missions/chest`.
- Aturan mengikuti frontend: 5 soal per hari, 100 XP per level, peti +10 XP. Streak dihitung per hari WIB.
  Selesainya misi diperiksa di server (profil = punya topik, jadwal = punya jadwal luang, sesi perdana = ada booking atau top-up).

## Asumsi (mudah diubah)
- Koin yang tidak dikembalikan saat batal tidak punya dompet platform; ringkasan keuangan menghitungnya dari data booking.
- Berkas dokumen verifikasi mentor di storage tidak dihapus saat akun dihapus.
- Akun yang ditangguhkan tetap punya booking aktif; penyelesaiannya lewat jalur sengketa. Respons status memuat `active_bookings`.
- Kode misi: `profil`, `jadwal`, `sesi_perdana` (frontend memakai id angka 1–3).
