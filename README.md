# Vault — catatan keuangan pribadi (GitHub Pages + Supabase gratis)

Login cukup **username + password**. Setelah masuk ada 5 halaman (sidebar di desktop, tab bawah di HP):

| Halaman | Isi |
|---|---|
| **Ringkasan** | KPI bulan ini, arus kas 6 bulan, sorotan, progres target, transaksi terakhir |
| **Transaksi** | Daftar dengan filter jenis/sumber, pencarian, ubah/hapus, ekspor CSV. Tambah lewat tombol *Transaksi* |
| **Analisis** | Skor kesehatan (Python), pola 50/30/20, pecahan per sumber/aset, kategori, tanya analis |
| **Perencana** | Isi penghasilan & pengeluaran per hari/minggu/bulan, lihat tabungan per hari/minggu/bulan/tahun dan proyeksi 1–5 tahun |
| **Target** | Target seperti rumah: harga, dana terkumpul, kenaikan harga/tahun, tabungan dari Perencana atau manual. Hasilnya berapa lama tercapai, plus skenario dan kebutuhan tabungan per hari |

**Input nominal** memakai format Indonesia: ketik `20000` otomatis jadi `20.000`; desimal pakai koma (`1.500,50`).

Target dan pengaturan Perencana juga disimpan terenkripsi di tabel `entries` yang sama, jadi **`schema.sql` tidak perlu diubah**.

## Setup

### 1. Supabase
1. Buat proyek di supabase.com (free tier).
2. **Authentication → Sign In / Providers → Email**: matikan **Confirm email**.
3. **SQL Editor**: paste isi `schema.sql` → Run. (Kalau sebelumnya sudah pernah dijalankan dengan versi 2FA, jalankan ulang file ini untuk memperbarui policy.)
4. **Project Settings → API**: salin *Project URL* dan *anon public key* ke `js/config.js`.

### 2. GitHub Pages
1. Buat repo **public** (Pages akun gratis butuh repo public; isinya hanya kode, data ada di Supabase dalam bentuk terenkripsi).
2. Upload semua file → Settings → Pages → Branch `main` / root.

### 3. Buat akun (sekali, di komputermu)
1. `python3 tools/setup_user.py`, lalu isi username, password, dan *service_role key* (Project Settings → API). Key ini jangan disimpan di file atau repo.
2. Matikan **Allow new users to sign up** di Supabase. Halaman web tidak punya fitur daftar.

## Sumber dan kode aset
- **Sumber / instrumen**: Gaji, Usaha, Saham, Forex, Crypto, Lainnya.
- **Kode aset** (opsional): misalnya `BBCA`, `XAUUSD`, `BTC`. Huruf dan angka, titik, strip, atau garis miring, maksimal 12 karakter.
- Untuk trading, *pemasukan* = uang masuk (hasil jual, dividen, profit), *pengeluaran* = uang keluar (modal beli, biaya). Net per aset = masuk − keluar.
- Transaksi lama tanpa sumber otomatis masuk ke "Lainnya".

## Analisis Python
`py/analisa.py` jalan di browser lewat Pyodide (file ada di `vendor/pyodide`, tanpa CDN). Isinya prakiraan akhir bulan, tren, dana darurat, deteksi transaksi janggal, pola 50/30/20, dan skor kesehatan. Data tetap di perangkatmu.

## Keamanan
| Ancaman | Perlindungan |
|---|---|
| Orang lain membuka web | Tanpa login tidak ada data. Pendaftaran ditutup. `noindex` dan `robots.txt`. |
| Database bocor / admin Supabase mengintip | Semua transaksi dienkripsi **AES-256-GCM di browser**. Kunci berasal dari PBKDF2-SHA512 (600k iterasi) dan tidak pernah dikirim. Password asli tidak dikirim ke server. |
| SQL injection | Tidak ada SQL dari browser. Akses lewat PostgREST (parameterized), validasi input, dan CHECK constraint di DB. |
| Data user lain | Row Level Security per `user_id`. Role `anon` tidak punya akses tabel. |
| XSS | CSP ketat (`script-src 'self'`, tanpa inline script), semua teks lewat `textContent`, tanpa library pihak ketiga. |
| Clickjacking | Frame-buster JS. |
| Brute force | Backoff di klien dan rate limit bawaan Supabase Auth. |
| Layar ditinggal | Auto-kunci 10 menit. Sesi dan kunci hanya di memori (refresh halaman = login lagi). |

## Batasan jujur
- **Tanpa 2FA**, keamanan bergantung pada kekuatan password. Pakai password panjang (minimal 12 karakter, acak). Password yang lemah bisa ditebak dengan cara offline terhadap data yang ada di server, meski isinya terenkripsi.
- **Lupa password = data hilang** (harga dari enkripsi end-to-end). Ekspor CSV secara berkala.
- Ganti password belum didukung (butuh enkripsi ulang semua data).
- GitHub Pages tidak bisa set header HTTP, jadi CSP lewat `<meta>` dan frame-ancestors tidak bisa dipaksa server.
- Tidak ada sistem yang kebal 100%. Kalau perangkatmu kena malware atau keylogger, enkripsi tidak membantu.
- Analis AI adalah aturan dan statistik yang jalan di perangkatmu. Tidak ada API key dan tidak ada data yang dikirim ke pihak ketiga.
