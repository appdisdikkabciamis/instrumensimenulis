# Instrumen Pemantauan SiMenulis SD Tahun 2026

Aplikasi web formulir pemantauan progres penyelesaian Bantuan Pemerintah Sarana Keterampilan Menulis SD Tahun 2026 dengan arsitektur:

- **Frontend**: Static HTML/CSS/JS di-host gratis di **GitHub Pages**
- **Database**: **Google Sheets** (1 tabel terpadu pada `Sheet1`, berisi 354 sekolah sasaran di kolom `A:C` dan hasil isian instrumen langsung terisi di baris sekolah masing-masing pada kolom `D:M`)
- **API Backend**: **Google Apps Script Web App** (`gas/Code.gs`) — CORS-safe, verifikasi NPSN otomatis, dan anti-duplikat per sekolah menggunakan `LockService`

---

## Struktur File

```text
.
├── index.html      # Halaman utama formulir (GitHub Pages entry point)
├── dashboard.html  # Dashboard rekapitulasi progres keseluruhan sekolah (real-time)
├── config.js       # Tempat menempel URL Web App Google Apps Script (/exec)
├── .nojekyll       # Menonaktifkan proses Jekyll di GitHub Pages
├── gas/
│   └── Code.gs     # Kode backend untuk ditempel ke Google Apps Script
└── README.md       # Panduan setup & deployment ini
```

---

## Struktur Kolom di Google Sheets (`Sheet1`)

| Kolom | Header | Sumber Data |
| :---: | --- | --- |
| A | `NPSN` | Daftar sasaran (sudah ada) |
| B | `Nama Sekolah` | Daftar sasaran (sudah ada) |
| C | `Kecamatan` | Daftar sasaran (sudah ada) |
| D | `Status Pengisian` | Otomatis diisi `"Sudah Mengisi"` saat submit |
| E | `Waktu Pengiriman` | Timestamp WIB otomatis dari server |
| F | `Nama Pengisi` | Isian formulir |
| G | `Jabatan` | Isian formulir |
| H | `No. WhatsApp` | Isian formulir (format teks agar `0` tidak hilang) |
| I | `Status Belanja SIPLah` | Isian formulir |
| J | `Status Penerimaan Barang` | Isian formulir |
| K | `Status Pembayaran` | Isian formulir |
| L | `Kendala Saat Ini` | Isian formulir |
| M | `Pertanyaan untuk Sesi Diskusi` | Isian formulir (opsional, default `-`) |

---

## Langkah 1 — Pasang Google Apps Script di Google Sheets

1. Buka Google Sheets Anda: [Instrumen Pemantauan SiMenulis SD 2026](https://docs.google.com/spreadsheets/d/1cLNi-N2Mo_V5Dscsmngzq0eP_Ny-tFzaX6jxRsQzlYg/edit).
2. Klik menu **Ekstensi (Extensions) → Apps Script**.
3. Hapus semua kode bawaan di editor `Code.gs`, lalu **salin seluruh isi file [`gas/Code.gs`](gas/Code.gs)** dan tempel ke editor Apps Script.
4. Simpan proyek (**Ctrl + S**).
5. *(Opsional)* Jika ingin tab rekap statistik otomatis, reload Google Sheets lalu klik menu **SiMenulis 2026 → 2. Buat / Perbarui Sheet Rekap** (atau jalankan fungsi `buatSheetRekap` dari editor Apps Script).

---

## Langkah 2 — Deploy Google Apps Script sebagai Web App

1. Di editor Apps Script, klik tombol **Terapkan (Deploy) → Deployment baru (New deployment)**.
2. Klik ikon gerigi di samping *Pilih jenis* → pilih **Aplikasi web (Web app)**.
3. Isi pengaturan berikut:
   - **Deskripsi**: `SiMenulis SD 2026 v1`
   - **Jalankan sebagai (Execute as)**: **Saya (Me)**
   - **Yang memiliki akses (Who has access)**: **Siapa saja (Anyone)**
4. Klik **Terapkan (Deploy)**, selesaikan izin (*Review permissions → Advanced → Allow*), lalu salin **URL Aplikasi Web** yang berakhiran `/exec` (contoh: `https://script.google.com/macros/s/AKfycb.../exec`).
5. **Uji cepat**: Buka URL `/exec` tersebut di tab browser baru. Jika berhasil, tampil JSON:
   ```json
   {"ok":true,"status":"ready","service":"Instrumen Pemantauan SiMenulis SD 2026","waktu":"..."}
   ```

---

## Langkah 3 — Hubungkan URL Web App ke `config.js`

Buka file [`config.js`](config.js) dan tempel URL `/exec` Anda:

```js
window.APP_CONFIG = {
  GAS_WEBAPP_URL: "https://script.google.com/macros/s/AKfycb.../exec"
};
```

> **Catatan:** Selama `GAS_WEBAPP_URL` masih kosong (`""`), halaman otomatis berjalan dalam **Mode Simulasi Lokal** (`localStorage`). Begitu URL `/exec` diisi, banner simulasi dan chip contoh uji coba otomatis tersembunyi dan formulir langsung terhubung live ke Google Sheets.

---

## Langkah 4 — Publish ke GitHub Pages

1. Buat repository baru di GitHub (misalnya `instrumen-simenulis-2026`, visibilitas **Public**).
2. Push seluruh file di folder ini ke branch `main`:
   ```bash
   git init
   git add .
   git commit -m "Deploy Instrumen Pemantauan SiMenulis SD 2026"
   git branch -M main
   git remote add origin https://github.com/<username>/<nama-repo>.git
   git push -u origin main
   ```
3. Buka repository di GitHub → **Settings → Pages**.
4. Pada **Build and deployment**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main`, folder `/ (root)` → klik **Save**.
5. Tunggu 1–2 menit hingga tautan GitHub Pages aktif:
   - **Formulir Sekolah**: `https://<username>.github.io/<nama-repo>/`
   - **Dashboard Rekap Panitia**: `https://<username>.github.io/<nama-repo>/dashboard.html`

> **Privasi Data:** Nomor WhatsApp pengisi **tidak** dikirim ke `dashboard.html` (hanya tersimpan aman di Google Sheets Anda).

---

## Catatan Penting & Troubleshooting

- **Mengizinkan sekolah mengirim ulang (koreksi data)**: Cukup kosongkan sel kolom **`D` sampai `M`** pada baris sekolah tersebut di `Sheet1` (jangan hapus kolom `A:C`); NPSN sekolah akan otomatis terbuka kembali untuk pengiriman ulang.
- **Mengubah `Code.gs` di kemudian hari**: Klik **Terapkan → Kelola deployment → ikon pensil (Edit) → Versi baru (New version) → Terapkan** agar URL `/exec` tetap sama.
- **Error "Respons server tidak valid"**: Pastikan *Who has access* saat deploy Web App adalah **Siapa saja (Anyone)** dan URL di `config.js` berakhiran `/exec`.
