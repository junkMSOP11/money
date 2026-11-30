
# Vault — keuangan pribadi (GitHub Pages + Supabase gratis)

Halaman login hitam → username + password + konfirmasi → dashboard (pemasukan/pengeluaran, grafik, analis AI bulanan).

## Setup (±10 menit, semua gratis)

### 1. Supabase
1. Buat proyek di supabase.com (free tier).
2. **Authentication → Sign In / Providers → Email**: matikan **Confirm email**.
3. **SQL Editor**: paste isi `schema.sql` → Run.
4. **Project Settings → API**: salin *Project URL* dan *anon public key* ke `js/config.js`.

### 2. GitHub Pages
1. Buat repo **public** (Pages akun gratis butuh repo public — aman, karena isi repo hanya kode; data ada di Supabase dan terenkripsi).
2. Upload semua file di folder ini → Settings → Pages → Branch `main` / root.
3. Alamat: `https://USERNAME.github.io/NAMA-REPO/` — ini "domain rahasia"-mu. Tambahkan custom domain jika mau.

### 3. Buat akun & kunci
1. Buka web → **Pertama kali? Buat vault** → isi username, password kuat (≥12 karakter), konfirmasi.
2. Setelah masuk, **matikan pendaftaran** (Supabase: *Allow new users to sign up* = off, atau jalankan trigger Langkah 2 di `schema.sql`).

## Cara keamanannya bekerja
| Ancaman | Perlindungan |
|---|---|
| Orang lain membuka web | Halaman hanya shell kosong; tanpa login tidak ada data. Pendaftaran ditutup. `noindex` + `robots.txt`. |
| Database bocor / admin Supabase mengintip | Semua transaksi dienkripsi **AES-256-GCM di browser**; kunci dari PBKDF2-SHA512 (600k iterasi), tidak pernah dikirim. Password asli pun tidak dikirim ke server (hanya turunan terpisah). |
| SQL injection | Tidak ada SQL dari browser. Akses lewat PostgREST (parameterized) + validasi UUID/angka/tanggal + CHECK constraint di DB. |
| Data user lain / akun ilegal | Row Level Security (`FORCE`) per `user_id`; role `anon` tidak punya akses tabel. |
| XSS / script injeksi | CSP ketat (`script-src 'self'`, tanpa inline, tanpa CDN), semua teks lewat `textContent`, tanpa library pihak ketiga. |
| Clickjacking | Frame-buster JS. |
| Brute force | Backoff di klien + rate limit bawaan Supabase Auth. |
| Layar ditinggal | Auto-kunci 10 menit; sesi & kunci hanya di memori (refresh = login lagi). |

## Batasan jujur
- **Lupa password = data hilang** (itu harga enkripsi end-to-end). Ekspor CSV berkala.
- GitHub Pages tak bisa set header HTTP, jadi CSP lewat `<meta>` dan frame-ancestors tak bisa dipaksa server.
- Tidak ada sistem yang "kebal 100%". Jika perangkatmu kena malware/keylogger, enkripsi tak membantu — pakai perangkat aman.
- "AI" adalah analis statistik/aturan yang jalan di perangkatmu (privat, tanpa API key). LLM sungguhan butuh API key + server (mis. Supabase Edge Function) dan mengirim data ke pihak ketiga.
- Ganti password belum didukung (butuh enkripsi ulang semua data).
