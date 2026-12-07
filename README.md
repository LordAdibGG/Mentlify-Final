# Mentlify

Mentlify adalah aplikasi web mentoring *peer-to-peer* untuk mahasiswa. Melalui aplikasi ini, mahasiswa dapat mendaftar sebagai **Mentee** untuk mencari mentor dan memesan sesi belajar, atau sebagai **Mentor** untuk mengelola jadwal, bank soal, serta pendapatan. Tersedia juga halaman **Admin** untuk verifikasi mentor dan pengelolaan keuangan/dispute.

Repository ini dibagi menjadi dua folder utama: `frontend/` (React + Vite) dan `backend/` (Laravel + Sanctum).

## Fitur Aplikasi

**Mentee**
- Registrasi, login, dan verifikasi email (`/login`)
- Dasbor ringkasan jadwal, misi, kuis harian, dan aktivitas (`/mentee/dasbor`)
- Pencarian mentor dan pemesanan sesi (`/mentee/cari-mentor`)
- Jadwal sesi, ruang interaksi, dan pengajuan banding (`/mentee/jadwal-sesi`)
- Pemberian rating dan ulasan (`/mentee/rating`)
- Dompet koin dan top-up (`/mentee/dompet`, `/mentee/top-up`)
- Profil dan pengaturan akun (`/mentee/profil`)

**Mentor**
- Registrasi dan pengajuan verifikasi mentor (`/onboarding`)
- Dasbor mentor (`/mentor/dasbor`)
- Pengaturan ketersediaan jadwal dan daftar sesi (`/mentor/jadwal-sesi`)
- Pengelolaan bank soal (`/mentor/bank-soal`)
- Lihat rating dari mentee (`/mentor/rating`)
- Dompet pendapatan dan pencairan dana / payout (`/mentor/dompet`, `/mentor/payout`)
- Profil dan pengaturan akun (`/mentor/profil`)

**Admin**
- Login admin (`/admin/login`)
- Verifikasi data mentor (`/admin/verifikasi-mentor`)
- Monitoring keuangan dan penyelesaian dispute (`/admin/finance`, `/admin/keuangan`)

## Teknologi yang Digunakan

- **Frontend:** React 19, Vite 8, React Router DOM v7, Tailwind CSS v3, Lucide React
- **Backend:** PHP 8.4+, Laravel 13, Laravel Sanctum (Bearer Token), MySQL / SQLite

## Cara Menjalankan di Lokal

Pastikan **PHP 8.4+**, **Composer**, **Node.js**, dan **npm** sudah terpasang.

### 1. Backend (`backend/`)
```bash
cd backend
composer install
copy .env.example .env
php artisan key:generate
php artisan migrate
php artisan db:seed --class=TopicSeeder
php artisan db:seed --class=AdminSeeder
php artisan db:seed --class=DemoSeeder
php artisan serve
```
Server API berjalan di `http://127.0.0.1:8000`.

### 2. Frontend (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```
Aplikasi berjalan di `http://localhost:5173` (permintaan `/api` diteruskan otomatis ke `http://127.0.0.1:8000`).

Perintah lainnya di `frontend/`:
- `npm run build` : mem-build aplikasi ke folder `frontend/dist/`
- `npm run preview` : melihat hasil build produksi secara lokal
- `npm run lint` : mengecek kode dengan ESLint

## Struktur Folder

- `frontend/` — Kode frontend React + Vite (`src/pages/`, `src/components/`, `src/api/`, `src/store/`)
- `backend/` — Kode backend Laravel (`app/`, `routes/api.php`, `database/migrations/`, `database/seeders/`)
