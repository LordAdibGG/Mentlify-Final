# Langkah 13–15 (pasang di atas langkah 9b–12)

Salin isi folder `mentlify-api` ini ke proyekmu (pilih replace), lalu:

    php artisan migrate                              # 2 migration baru
    php artisan db:seed --class=AdminSeeder          # aman diulang
    php artisan db:seed --class=HolidaySeeder        # libur nasional bertanggal tetap 2026-2027
    php artisan test                                 # 23 tes lama + 25 tes baru, semuanya harus lolos
    php artisan serve
    php artisan schedule:work                        # terminal lain: kedaluwarsa, cairkan koin, pengingat sengketa

Perlu PHP 8.4.1 atau lebih baru (sama seperti langkah sebelumnya).

## Langkah 13 — Pembatalan, refund bertingkat, pelanggaran mentor
- `POST /api/bookings/{id}/cancel {reason?}` — dipakai mentee maupun mentor, perannya dikenali dari booking.
  - Mentee: 100% kalau masih `menunggu` atau >= 24 jam sebelum sesi; 50% kalau 6 jam sampai < 24 jam; 0% kalau < 6 jam.
    Pembulatan ke bawah per jenis koin. Bagian yang tidak dikembalikan tetap di platform.
  - Mentor: hanya untuk booking `dikonfirmasi` (yang `menunggu` pakai "Tolak"). Selalu refund 100%.
    Kurang dari 6 jam sebelum sesi dicatat di `mentor_violations` (jenis `batal_mepet`).
  - Setelah sesi dimulai tidak bisa dibatalkan. Slot dilepas, jadi bisa dipesan ulang.
- `GET /api/mentor/violations` — riwayat pelanggaran mentor sendiri.
- Detail booking kini menampilkan `can_cancel`, `cancel_refund_percent` (pratinjau untuk mentee),
  `cancel_is_violation` (untuk mentor), dan `refund.percent / forfeited_main / forfeited_promo`.

## Langkah 14 — Lapor mentor tidak hadir dan SLA sengketa
- `POST /api/bookings/{id}/report-no-show {description}` — hanya mentee. Aktif dari 15 menit setelah mulai
  sampai 15 menit setelah selesai. Booking jadi `sengketa`, koin tetap tertahan.
  Boleh juga saat status `berlangsung` (mentor check-in tetapi tidak mengajar).
- SLA 3 hari kerja WIB (Senin–Jumat, di luar tabel `holidays`), jam dalam hari dipertahankan.
  Pengingat di hari kerja ke-2: dicatat sekali di AuditLog (`sengketa.pengingat`, aktor sistem) lewat
  `php artisan disputes:remind` (terjadwal tiap jam) atau saat admin membuka daftar sengketa.
  Pengiriman notifikasinya menyusul di langkah 18.
- Sengketa otomatis dari OTP terkunci (langkah 12) kini juga punya SLA.
- `GET /api/disputes`, `GET /api/disputes/{id}`, `POST /api/disputes/{id}/notes` — mentee dan mentor melihat
  sengketa mereka dan menambah klarifikasi (tidak menghentikan SLA). Orang lain mendapat 404.
- Sesi `dikonfirmasi` yang lewat 15 menit setelah selesai tanpa check-in dan tanpa laporan ditutup sebagai
  `kedaluwarsa`, refund 100%, tanpa pelanggaran.

## Langkah 15 — Admin sengketa
- `GET /api/admin/disputes` (?status=terbuka|ditinjau|diputus, ?overdue=1) dan `GET /api/admin/disputes/{id}` —
  admin sengketa dan super admin.
- `POST /api/admin/disputes/{id}/review`, `/notes` (minta klarifikasi), `/decision` — hanya `admin_sengketa`.
  Super admin, verifikator, dan keuangan mendapat 403 (akun yang memutus sengketa tidak boleh menyetujui payout).
- Putusan `decision`:
  - `refund_penuh` — mentee 100%. Kalau alasan sengketa "mentor tidak hadir", pelanggaran `tidak_hadir` dicatat.
  - `distribusi` + `mentee_percent` (1–99) — mentee dapat persen itu, sisanya ke mentor dengan komisi 20%.
  - `tolak` — seluruh escrow ke mentor dengan komisi 20%.
  - `note` (dasar pertimbangan) wajib. Putusan tercatat di AuditLog dan tidak bisa diulang (409).
- Status booking baru: `refund_sengketa`.
- Super admin mengelola tabel libur: `GET/POST/DELETE /api/admin/holidays` (tercatat di AuditLog).

## Asumsi (mudah diubah kalau salah)
1. Koin yang tidak dikembalikan saat mentee batal 50%/0% tetap di platform (belum ada dompet platform).
2. Sesi tanpa check-in dan tanpa laporan ditutup `kedaluwarsa` dengan refund 100% mentee, tanpa pelanggaran.
3. Pembagian putusan `distribusi` ditentukan admin lewat `mentee_percent`; komisi 20% hanya pada bagian mentor.
4. Pelanggaran mentor hanya dicatat dan ditampilkan. Sanksi otomatis (peringatan, tangguhkan) belum ada karena
   proposal yang kamu kirim tidak menyebut ambangnya.
5. Libur nasional yang tanggalnya berubah tiap tahun harus ditambahkan super admin lewat endpoint libur.
6. Bukti berupa unggahan tangkapan layar (di mockup frontend) belum ada; sementara berupa teks klarifikasi.

## Belum ada
Rating (16), payout (17), notifikasi (18), lupa kata sandi (19), modul opsional (20), sambung frontend (21-22).
