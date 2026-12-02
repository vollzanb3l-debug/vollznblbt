<div align="center">

# 🤖 Vollzanbel Bot

**Bot WhatsApp Modular untuk Grup & Pribadi — Ringan, Stabil, Siap di Windows & Android (Termux)**

*Dibuat oleh **Vollzanbel***

[![Node.js](https://img.shields.io/badge/Node.js-LTS%20%E2%89%A518-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Baileys](https://img.shields.io/badge/WhatsApp-Baileys%206.7-25D366?style=flat-square&logo=whatsapp&logoColor=white)](https://github.com/WhiskeySockets/Baileys)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Android%20Termux-0078D6?style=flat-square)](#cara-menjalankan)
[![License](https://img.shields.io/badge/License-ISC-blue?style=flat-square)](package.json)

<br/>

[![Download ZIP](https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download%20ZIP-Vollzanbel%20Bot-2ea44f?style=for-the-badge)](https://github.com/vollzanb3l-debug/vollznblbt/archive/refs/heads/main.zip)
[![Panduan Windows](https://img.shields.io/badge/%F0%9F%92%BB%20Panduan%20Windows-0078D6?style=for-the-badge)](#1-menjalankan-di-windows-pc)
[![Panduan Termux](https://img.shields.io/badge/%F0%9F%93%B1%20Panduan%20Termux-000000?style=for-the-badge)](#2-menjalankan-di-android-termux)

[Peringatan WhatsApp](#%EF%B8%8F-peringatan-penting-risiko-banned-whatsapp) · [Fitur Utama](#-fitur-utama) · [Cara Menjalankan](#-cara-menjalankan) · [Kekurangan & Batasan](#%EF%B8%8F-kekurangan--keterbatasan) · [Struktur Proyek](#-struktur-proyek)

</div>

---

> [!CAUTION]
> ### ⚠️ Peringatan Penting: Risiko Banned WhatsApp
> Bot ini berjalan menggunakan pustaka pihak ketiga (`@whiskeysockets/baileys`) dan **bukan** WhatsApp Business API resmi dari Meta.
>
> - Penggunaan yang **berlebihan**, spam pesan/stiker, atau aktivitas otomatis yang tidak wajar **berisiko menyebabkan akun WhatsApp dibatasi hingga diblokir (banned) sementara maupun permanen**.
> - Meskipun bot ini sudah dilengkapi sistem **antrean pengiriman (jeda acak 1–3 detik)** dan **cooldown perintah**, keamanan akun tetap sepenuhnya menjadi tanggung jawab pengguna.
> - **Sangat disarankan** menggunakan **nomor WhatsApp cadangan/khusus bot**, bukan nomor pribadi utama Anda.

---

## 📦 Download & Instalasi Cepat

Klik tombol di bawah untuk mengunduh seluruh kode sumber dalam format `.zip`, lalu ekstrak di PC atau HP Anda:

👉 **[Download Vollzanbel Bot (.ZIP)](https://github.com/vollzanb3l-debug/vollznblbt/archive/refs/heads/main.zip)**

Atau clone langsung melalui Git:
```bash
git clone https://github.com/vollzanb3l-debug/vollznblbt.git
cd vollznblbt
```

---

## 🚀 Cara Menjalankan

### 1. Menjalankan di Windows (PC)

**Prasyarat:**
- [Node.js LTS](https://nodejs.org/) (wajib)
- [Python 3](https://www.python.org/) (disarankan, untuk `yt-dlp` fitur `/dl`, `/play`, `/cari`)

**Langkah-langkah:**
1. **Unduh & Ekstrak** file ZIP di atas (atau `git clone`), lalu buka folder proyeknya.
2. **Atur konfigurasi `.env`**:
   - Salin file `.env.example` menjadi `.env` *(atau langsung jalankan `start.bat`, file `.env` akan dibuat otomatis)*.
   - Buka `.env` menggunakan Notepad, lalu isi nomor WhatsApp Anda pada `OWNER_NUMBER` (contoh: `6281234567890@s.whatsapp.net`).
3. **Jalankan Bot (Paling Mudah)**:
   - Klik dua kali file **`start.bat`**.
   - Skrip ini akan otomatis mengecek Node.js, memasang paket `npm`, mengecek `yt-dlp` & `ffmpeg`, serta menyalakan bot dengan fitur *auto-restart*.
   - Atau jalankan manual via Command Prompt / PowerShell:
     ```powershell
     npm install
     npm start
     ```
4. **Hubungkan ke WhatsApp**:
   - Buka WhatsApp di HP → **Perangkat Tertaut** → **Tautkan Perangkat** → scan **QR Code** yang muncul di terminal.

---

### 2. Menjalankan di Android (Termux)

> [!TIP]
> Gunakan aplikasi **Termux** versi terbaru dari [F-Droid](https://f-droid.org/en/packages/com.termux/) atau [GitHub Termux](https://github.com/termux/termux-app/releases) (hindari versi Google Play Store karena sudah tidak diperbarui).

**Langkah-langkah:**
1. **Pasang paket yang dibutuhkan di Termux:**
   ```bash
   pkg update && pkg upgrade -y
   pkg install nodejs git ffmpeg python unzip -y
   pip install -U "yt-dlp[default]"
   ```
2. **Unduh proyek** (pilih salah satu):
   - **Lewat Git (disarankan):**
     ```bash
     git clone https://github.com/vollzanb3l-debug/vollznblbt.git
     cd vollznblbt
     ```
   - **Lewat file ZIP** (jika mengunduh dari browser HP ke folder Download):
     ```bash
     termux-setup-storage
     mkdir -p ~/vollznblbt && cd ~/vollznblbt
     unzip /sdcard/Download/vollznblbt-main.zip -d .
     cd vollznblbt-main
     ```
3. **Atur konfigurasi `.env`:**
   ```bash
   cp .env.example .env
   nano .env
   ```
   - Isi `OWNER_NUMBER` dengan nomor WhatsApp Anda (format `628xxx@s.whatsapp.net`).
   - **Login di 1 HP tanpa scan QR?** Isi `BOT_PHONE_NUMBER=628xxx` (nomor yang akan dijadikan bot) agar bot menampilkan **Pairing Code 8-digit**.
   - Simpan dengan `Ctrl + O` → `Enter`, lalu keluar `Ctrl + X`.
4. **Pasang dependensi & jalankan bot:**
   ```bash
   npm install
   bash scripts/start.sh
   ```
   *(Gunakan `bash scripts/start.sh` agar bot otomatis hidup kembali jika di-restart lewat `/restart`, atau jalankan sekali saja dengan `npm start`.)*

> [!NOTE]
> Sesi login WhatsApp disimpan secara lokal di folder `data/sessions/`. Anda tidak perlu scan QR / memasukkan kode lagi saat menjalankan bot berikutnya. **Jangan pernah membagikan isi folder `data/sessions/` atau file `.env` ke orang lain.**

---

## ✨ Fitur Utama

### 📌 Utilitas & Perintah Umum
| Perintah | Alias | Deskripsi |
| :--- | :--- | :--- |
| `/menu` | `/help`, `/bantuan` | Menampilkan daftar perintah utama bot |
| `/info` | `/botinfo`, `/about` | Informasi sistem bot, versi Node.js, RAM, dan uptime |
| `/ping` | — | Cek status aktif dan kecepatan respons bot |
| `/on` | `/cekowner` | Melihat status aktif / terakhir aktif / *away* milik owner |
| `/reminder <teks> <jam>` | — | Pengingat terjadwal otomatis (dukung `list`, `hapus`, zona waktu explicit, & simpan permanen) |
| `/secure` | `/guard` | Melihat ringkasan status proteksi dan moderasi grup |
| `/supp` | `/support`, `/donasi` | Informasi dukungan pengembang |

### 🎬 Media, Musik & Pencarian YouTube
| Perintah | Deskripsi |
| :--- | :--- |
| `/play3 <judul>` | Cari & langsung putar audio YouTube sebagai **Voice Note** (OGG/Opus) — balas `lagi`/`next` untuk hasil berikutnya |
| `/play4 <judul>` | Cari & langsung kirim video YouTube resolusi **360p** (H.264/AAC) — balas `lagi`/`next` untuk hasil berikutnya |
| `/play` | Menampilkan panduan cepat penggunaan `/play3` dan `/play4` |
| `/cari <judul>` (`/yts`) | Pencarian YouTube dengan paginasi 5 hasil + menu aksi interaktif (**Play VN**, **Play Video 360p**, atau **Download**) |
| `/dl <link> [opsi]` | Unduh media dari **YouTube, TikTok, Instagram, dan Facebook**. Mendukung **menu interaktif bertahap** maupun **shortcut cepat** (contoh: `/dl <link> 720 dokumen`, `/dl <link> mp3`, `/dl <link> flac dokumen`) |
| `/lrc <judul>` (`/lirik`) | Cari lirik lagu secara otomatis dari database global (LRCLIB) |
| `/stiker` (`/s`) | Mengubah gambar (caption atau reply) menjadi stiker WebP 512×512 (≤100 KB) |
| `/pdf` | Menggabungkan hingga 10 gambar menjadi satu dokumen PDF |
| `/remove` (`/rmbg`, `/hapusbg`) | *(Eksperimental, tersembunyi dari menu)* Hapus latar belakang gambar lokal memakai OpenCV.js WASM, mendukung tanda goresan/lingkaran merah serta opsi `hapus` & `stiker` |

### 🛡️ Moderasi Grup & Interaksi Otomatis
- **Anti-Toxic, Anti-Spam Link, & Anti-Spam Stiker**: Menggunakan mekanisme *sliding window* dan *cooldown* gelombang agar tidak salah sasaran.
- **Sistem Peringatan Bertahap (1–4)**: Template pesan kustom per kategori (`assets/warnings/`), stiker/audio peringatan acak (*Shuffle Bag*), serta alur *kick* dengan jeda aman yang dapat dibatalkan (`/batalkick`).
- **Kontrol Admin Grup** *(tersembunyi dari `/menu`, terlihat di `/secure`)*: `/fitur`, `/warn`, `/cekwarn`, `/resetwarn`, `/batalkick`.
- **Sapaan Pintar (*Smart Greeting*)**:
  - Di **Chat Pribadi**: Merespons sapaan santai (`hai`, `halo`, `woi`, `oi`, dll.) dengan atau tanpa nama bot.
  - Di **Grup**: Hanya merespons jika akun bot di-mention (`@bot`) atau dipanggil namanya (`vollzanbel`, `zanbel`, `vollz`, `bell`) agar tidak menyela obrolan grup.
- **Auto-Reply Spontan**: Balasan acak dengan probabilitas rendah & cooldown 2 menit (dapat dimatikan per grup).

### 🔐 Panel & Utilitas Khusus Owner
Diakses secara tersembunyi melalui `/owner` *(ditolak otomatis untuk non-owner)*:
- `/owner`, `/status`, `/whoami` — Pantau metrik & identitas akun/LID.
- `/global` — Kunci atau buka fitur tertentu secara global.
- `/away` & `/back` — Atur status ketidakhadiran owner beserta alasan & estimasi kembali.
- `/storage`, `/cleanup`, `/backup` — Kelola ruang penyimpanan, bersihkan cache sementara, dan cadangkan database.
- `/restart` — Mulai ulang bot jarak jauh (terhubung dengan `start.bat` & `scripts/start.sh`).
- `/ytupdate` — Perbarui `yt-dlp` langsung dari chat WhatsApp.

---

## ⚠️ Kekurangan & Keterbatasan

Untuk transparansi sebelum digunakan, berikut beberapa batasan pada versi saat ini:

1. **Bukan API Resmi WhatsApp**: Tetap memiliki risiko *banned* jika digunakan untuk spam atau melanggar ketentuan WhatsApp.
2. **Harus Tetap Menyala di Perangkat Lokal**: Bot akan otomatis offline apabila PC dimatikan, koneksi internet terputus, atau proses Termux dihentikan oleh sistem penghemat baterai Android.
3. **Bergantung pada Layanan & Alat Eksternal**:
   - Fitur `/dl`, `/play3`, `/play4`, dan `/cari` bergantung pada `yt-dlp` dan `ffmpeg`. Perubahan sistem dari YouTube, TikTok, Instagram, atau Facebook sewaktu-waktu dapat memengaruhi unduhan hingga `yt-dlp` diperbarui (`/ytupdate`).
   - Fitur `/lrc` membutuhkan koneksi ke API LRCLIB dan tidak semua lagu lokal/indie tersedia di basis datanya.
4. **Batasan Ukuran & Antrean Media**:
   - Batas ukuran file unduhan dibatasi maksimal **100 MB**, dan video `/play4` dibatasi default **360p** agar tetap ringan di HP/Termux.
   - Proses unduhan, konversi video, dan penghapusan latar belakang dijalankan dalam **antrean tunggal (1 proses sekaligus)** untuk mencegah perangkat *freeze* atau kehabisan RAM.
5. **Fitur Eksperimental & Pengembangan**:
   - `/remove` (hapus background) masih berstatus **eksperimental** — menggunakan algoritma GrabCut lokal (OpenCV.js WASM tanpa AI cloud), sehingga hasilnya belum serapi layanan AI online pada gambar dengan latar belakang kompleks.
   - Modul hiburan/meme (`/kata`, `/meme`, `/stikeracak`, `/vn`) masih berstatus dalam pengembangan (`🚧`) dan dibatasi untuk owner.
   - Moderasi grup secara default berada pada mode **`dryRun: true`** (hanya mencatat simulasi tanpa langsung menghapus pesan atau mengeluarkan anggota) hingga Anda mengubahnya secara manual di `config/default.js`.
6. **Penyimpanan JSON Lokal**: Database memakai berkas lokal (`data/db.json`) — sangat ringan untuk penggunaan pribadi dan beberapa grup, tetapi tidak dirancang untuk skala ribuan grup sekaligus.

---

## 📂 Struktur Proyek

```text
vollznblbt/
├─ index.js              # Entry point utama bot
├─ start.bat             # Launcher otomatis Windows (cek dep & auto-restart)
├─ scripts/
│  └─ start.sh           # Launcher otomatis Termux Android (auto-restart)
├─ config/
│  └─ default.js         # Pengaturan fitur, rate-limit, moderasi, & downloader
├─ src/
│  ├─ core/              # Koneksi Baileys, router, loader, context, logger
│  ├─ commands/          # Perintah: general/, media/, meme/, group/, owner/
│  ├─ features/          # Modul otomatis: moderation/ & autoreply/
│  ├─ services/          # DB, rate-limit, yt-dlp, ffmpeg, bgremove, reminder, dll.
│  └─ utils/             # Fungsi utilitas bersama
├─ assets/               # Aset stiker, audio, teks, & template peringatan
├─ docs/                 # Dokumentasi struktur (STRUCTURE.md) & CHANGELOG.md
├─ .env.example          # Template konfigurasi lingkungan
└─ package.json          # Daftar dependensi proyek
```

---

<div align="center">

Dibuat dengan ☕ oleh **Vollzanbel**

Jika proyek ini bermanfaat, jangan lupa berikan ⭐ **Star** di repositori ini!

</div>
