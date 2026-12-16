# E-Vote Komit

Aplikasi web e-voting anonim dan real-time menggunakan **Next.js App Router**, **Supabase** (Postgres, Auth, Storage, Realtime), dan siap di-deploy ke **Vercel**.

## Fitur Utama

1. **Bilik Suara Publik (`/`)**
   - Pemilih melihat profil kandidat, foto profil, form visi & misi, serta PDF visi misi.
   - Pemilihan berlangsung **100% anonim**: suara disimpan terpisah di tabel `votes` tanpa data pemilih maupun alamat IP.
   - **Pembatasan 1 IP = 1 Suara**: Server API route mengekstrak IP pemilih (`x-vercel-forwarded-for`, `x-real-ip`, `x-forwarded-for`) dan mencatat kunci aktif di tabel `ip_locks`.

2. **Link Publik Hasil Real-Time (`/live`)**
   - Link publik yang dapat dibagikan kepada siapa saja tanpa login.
   - Menggunakan **Supabase Realtime** untuk memperbarui grafik dan jumlah suara secara langsung saat pemilihan berjalan.

3. **Dashboard Admin (`/admin`)**
   - Login Admin terproteksi Supabase Auth & tabel `admin_users` (dengan halaman `/admin/setup` satu kali untuk membuat admin pertama).
   - **Kelola Kandidat**: Form Visi, Misi, Program Unggulan, upload **Foto Profil** (`candidate-photos`), dan upload **PDF Visi & Misi** (`candidate-pdfs`).
   - **Pantau & Lepas Kunci IP**: Admin dapat melihat daftar IP pemilih yang terkunci dan **melepaskan kunci IP** (satuan atau massal) jika ada kesalahan atau penggunaan jaringan bersama.
   - **Pengaturan Pemilihan**: Buka/tutup pemilihan, tampilkan/sembunyikan hasil live publik, aktif/nonaktifkan kunci IP, dan reset data uji coba.

## Variabel Lingkungan (`.env.local` & Vercel)

Salin `.env.example` menjadi `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://fpqsiqjuihtjviruuoha.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_WtawTyFUsVI0w_paRFU3fA_2ozb2NL2
SUPABASE_SECRET_KEY=sb_secret_...
```

> **Penting:** Ambil `SUPABASE_SECRET_KEY` (atau `service_role` key) dari **Supabase Dashboard -> Project Settings -> API Keys**, lalu masukkan ke `.env.local` dan ke **Vercel Project Settings -> Environment Variables**.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

## Deploy ke Vercel

1. Push repositori ini ke GitHub/GitLab/Bitbucket (atau gunakan `vercel --prod` setelah `vercel login`).
2. Hubungkan proyek di Vercel dan tambahkan 3 environment variables di atas.
3. Setelah live, buka `/admin/setup` untuk membuat akun Admin pertama Anda.
