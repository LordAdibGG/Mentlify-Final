# Panduan Setup XAMPP MySQL, Firebase, Midtrans Sandbox, & SMTP Email — Mentlify

Panduan ini menjelaskan semua hal yang perlu kamu klik/isi setelah seluruh kode Pilihan 1, 2, dan 3 terpasang di proyek `Pemrograman_Web_Mentlify-main`.

---

## 1. Menjalankan Database MySQL XAMPP

Konfigurasi `backend/.env` sudah diarahkan ke **MySQL XAMPP** (`DB_CONNECTION=mysql`, `DB_DATABASE=mentlify`).
File `backend/database/database.sqlite` tetap utuh sebagai cadangan (tidak terhapus).

1. Buka **XAMPP Control Panel**, lalu klik **Start** pada **MySQL**.
2. Jika ingin memastikan migrasi terbaru selalu terpasang:
   ```powershell
   cd "C:\Users\ASUS\.gemini\antigravity\scratch\Pemrograman_Web_Mentlify-main\backend"
   php artisan migrate
   php artisan serve
   ```
3. Di terminal terpisah untuk frontend:
   ```powershell
   cd "C:\Users\ASUS\.gemini\antigravity\scratch\Pemrograman_Web_Mentlify-main\frontend"
   npm run dev
   ```
4. *(Opsional)* Untuk menjalankan scheduler otomatis (kedaluwarsa booking, batas OTP, SLA sengketa, pengingat sesi H-1 jam) di lokal:
   ```powershell
   cd "C:\Users\ASUS\.gemini\antigravity\scratch\Pemrograman_Web_Mentlify-main\backend"
   php artisan schedule:work
   ```

> **Penting:** Jalankan `php` dari PowerShell biasa (PHP 8.5.0), jangan dari PHP 8.3 bawaan Laragon/XAMPP.

---

## 2. Langkah yang Harus Kamu Lakukan di Firebase Console

Integrasi Firebase menggunakan arsitektur **Hybrid**:
- **MySQL + Laravel** tetap menjadi sumber data utama (transaksi dompet, escrow, booking, audit log, auth).
- **Firebase** menangani **Live Chat & Notifikasi Real-Time (Firestore)**, **Push Notification Browser (FCM)**, serta opsional **Cloud Storage berkas privat terenkripsi**.

### Langkah A — Buat Project & Daftarkan Web App (untuk Frontend)
1. Buka [Firebase Console](https://console.firebase.google.com) → klik **Add project** (misal nama: `mentlify-umrah`) → selesai.
2. Di halaman utama project, klik ikon **Web (`</>`)** untuk mendaftarkan aplikasi web (beri nama `Mentlify Web`, tidak perlu centang Hosting dulu).
3. Salin nilai `firebaseConfig` yang muncul, lalu tempel ke file `frontend/.env`:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```

### Langkah B — Aktifkan Cloud Firestore (untuk Live Chat & Notifikasi Real-Time)
1. Di menu kiri Firebase Console, buka **Build → Firestore Database** → klik **Create database**.
2. Pilih lokasi terdekat (misal `asia-southeast2 (Jakarta)` atau `asia-southeast1 (Singapore)`).
3. Mulai dari mode **Production** lalu masuk ke tab **Rules** dan pasang aturan minimal berikut (klien frontend hanya boleh **membaca** sinyal realtime; hanya backend Service Account yang boleh **menulis**):
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /bookings/{bookingId} {
         allow read: if true;
         allow write: if false;
       }
       match /bookings/{bookingId}/messages/{messageId} {
         allow read: if true;
         allow write: if false;
       }
       match /users/{userId}/notifications/{notifId} {
         allow read: if true;
         allow write: if false;
       }
     }
   }
   ```
   > **Catatan keamanan:** Karena dokumen yang dimirror ke Firestore hanya berisi metadata sinyal (`booking_id`, `last_message_id`, `updated_at`) untuk memicu reload data asli dari Laravel API ber-Bearer token, frontend tetap terproteksi penuh oleh autentikasi Sanctum. Jangan pernah buka `allow write: if true`.

### Langkah C — Aktifkan Push Notification Browser (Cloud Messaging / FCM)
1. Buka **Project Settings (ikon gerigi) → Cloud Messaging**.
2. Gulir ke bagian **Web configuration → Web Push certificates** → klik **Generate key pair**.
3. Salin kunci publik (**Key pair**) tersebut dan tempel ke `frontend/.env`:
   ```env
   VITE_FIREBASE_VAPID_KEY=isi_key_pair_disini
   ```
4. Setelah frontend jalan (`npm run dev`), klik ikon lonceng Notifikasi di Navbar → klik tombol **Aktifkan Push** → izinkan notifikasi browser.

### Langkah D — Unduh Service Account JSON (untuk Backend Laravel)
1. Buka **Project Settings (ikon gerigi) → Service accounts**.
2. Klik **Generate new private key** → unduh file `.json`.
3. Pindahkan dan ubah nama file tersebut ke:
   ```
   backend/storage/app/firebase-service-account.json
   ```
   *(Path ini sudah otomatis diabaikan oleh `backend/.gitignore` agar kunci rahasia tidak bocor ke Git).*
4. Buka `backend/.env` dan aktifkan Firebase:
   ```env
   FIREBASE_ENABLED=true
   FIREBASE_PROJECT_ID=isi_project_id_kamu
   FIREBASE_CREDENTIALS=storage/app/firebase-service-account.json
   FIREBASE_FCM_ENABLED=true
   FIREBASE_FIRESTORE_ENABLED=true
   ```
5. Jalankan `php artisan config:clear` lalu restart `php artisan serve`.

### Langkah E *(Opsional)* — Aktifkan Firebase Storage untuk Berkas Privat Terenkripsi
1. Di menu kiri Firebase Console, buka **Build → Storage → Get started** (pilih mode Production, aturan default `allow read, write: if false;` justru **paling aman** karena semua akses berkas tetap melewati backend Laravel Service Account + Signed URL + Audit Log!).
2. Di `backend/.env`, aktifkan:
   ```env
   FIREBASE_STORAGE_ENABLED=true
   FIREBASE_STORAGE_BUCKET=nama-project-kamu.firebasestorage.app
   ```

---

## 3. Mengaktifkan Midtrans Sandbox (Payment Gateway Nyata Tanpa Uang Asli)

1. Daftar gratis di [Midtrans Dashboard](https://dashboard.midtrans.com) lalu pastikan toggle kiri atas berada di mode **Sandbox** (bukan Production).
2. Buka **Settings → Access Keys**, salin **Server Key** (`SB-Mid-server-...`) dan **Client Key** (`SB-Mid-client-...`).
3. Tempel di `backend/.env`:
   ```env
   MIDTRANS_ENABLED=true
   MIDTRANS_IS_PRODUCTION=false
   MIDTRANS_SERVER_KEY=SB-Mid-server-xxxxxxxx
   MIDTRANS_CLIENT_KEY=SB-Mid-client-xxxxxxxx
   ```
4. Jalankan `php artisan config:clear`.
5. **Cara Uji di Localhost (Tanpa perlu ngrok!):**
   - Klik paket Top-Up → klik **Bayar via Midtrans (QRIS / VA)** → pilih Virtual Account (misal BCA VA) → salin nomor VA.
   - Buka [Midtrans Payment Simulator](https://simulator.sandbox.midtrans.com) → pilih bank yang sama → tempel nomor VA → klik **Pay**.
   - Kembali ke modal Mentlify (modal otomatis mengecek status tiap 4 detik, atau klik **Saya Sudah Bayar — Cek Status**) → saldo Koin Utama & Bonus Promo langsung masuk otomatis!
6. **Saat Deploy Online (atau pakai ngrok):**
   - Pasang **Payment Notification URL** di Midtrans Dashboard (`Settings → Configuration`) ke:
     `https://domain-kamu.com/api/webhooks/midtrans`

---

## 4. Mengaktifkan Email SMTP Sungguhan (Gmail App Password / Brevo)

Saat ini `MAIL_MAILER=log` (email ditulis ke `backend/storage/logs/laravel.log`). Supaya email verifikasi & reset password benar-benar masuk ke inbox:

1. Aktifkan **2-Step Verification** di akun Google kamu, lalu buat **App Password** di [Google App Passwords](https://myaccount.google.com/apppasswords).
2. Ubah bagian Mail di `backend/.env`:
   ```env
   MAIL_MAILER=smtp
   MAIL_HOST=smtp.gmail.com
   MAIL_PORT=587
   MAIL_USERNAME=emailkamu@gmail.com
   MAIL_PASSWORD=isi_16_digit_app_password
   MAIL_ENCRYPTION=tls
   MAIL_FROM_ADDRESS="emailkamu@gmail.com"
   MAIL_FROM_NAME="Mentlify"
   ```
3. Jalankan `php artisan config:clear`.

---

## 5. Mode Non-Demo Penuh di Frontend

Di `frontend/.env`, nilai default sekarang adalah:
```env
VITE_ENABLE_DEMO_FALLBACK=false
```
Artinya aplikasi **tidak akan diam-diam masuk ke data dummy `localStorage`** apabila backend mati — semua login, transaksi, dan data wajib berasal dari server Laravel + MySQL. Ubah ke `true` hanya jika sewaktu-waktu butuh tampilan offline tanpa backend.
