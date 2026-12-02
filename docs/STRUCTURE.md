# 🗺️ Struktur Proyek Bot Vollzanbel (docs/STRUCTURE.md)

Dokumen ini adalah acuan tunggal struktur proyek, fungsi setiap berkas, panduan eksekusi di Termux, dan tata cara menambah fitur baru.

---

## 📂 Peta Struktur File & Direktori

```text
vollzanbel-bot/
├─ index.js                     # Entry point: inisialisasi env, db, loader, dan koneksi Baileys
├─ start.bat                    # Launcher Windows CMD: auto-check node, pip yt-dlp, winget ffmpeg & run
├─ package.json                 # Konfigurasi dependensi npm (pinned Baileys, pino, qrcode-terminal)
├─ .env.example                 # Template variabel lingkungan (OWNER_NUMBER, PREFIX, dll)
├─ .gitignore                   # Mengabaikan data/, logs/, .env, node_modules/
├─ scripts/
│  └─ start.sh                  # Skrip loop auto-restart untuk Termux Android (sleep 3 detik)
├─ config/
│  └─ default.js                # Pengaturan nama bot, prefix, rate-limit, path, dan default toggle
├─ src/
│  ├─ core/
│  │  ├─ connection.js          # Koneksi Baileys, auto-reconnect, pairing code & QR terminal
│  │  ├─ router.js              # Routing pesan: validasi prefix / diikuti huruf, cek command, proteksi ownerOnly
│  │  ├─ loader.js              # Auto-load dinamis semua file di commands/ dan features/
│  │  ├─ context.js             # Pembangun objek ctx (sender, isGroup, isAdmin, isOwner, reply, dll)
│  │  └─ logger.js              # Logger pure JS dengan timestamp, pewarnaan terminal, dan pencatatan log
│  ├─ commands/                 # Perintah manual diawali prefix "/"
│  │  ├─ general/               # Perintah umum: menu.js, ping.js, info.js, secure.js, reminder.js, on.js, supp.js
│  │  ├─ media/                 # Perintah media: stiker.js, remove.js (/remove hapus latar), dl.js (downloader + shortcut), play.js (/play petunjuk), play3.js (/play3 VN), play4.js (/play4 video 360p), cari.js (/cari YouTube search & menu aksi), topdf.js (/pdf), lirik.js (/lrc)
│  │  ├─ meme/                  # Perintah meme: kata.js, stikeracak.js, vn.js, meme.js (ownerOnly: true, hidden: true)
│  │  ├─ group/                 # Perintah grup: fitur.js, warn.js, resetwarn.js, cekwarn.js, batalkick.js (semua hidden: true)
│  │  └─ owner/                 # Perintah owner: owner.js, whoami.js, global.js, status.js, storage.js, cleanup.js, backup.js, restart.js, ytupdate.js, away.js, back.js (semua hidden: true)
│  ├─ features/                 # Fitur otomatis grup (tanpa perintah / prefix)
│  │  ├─ moderation/            # toxic.js, spamsticker.js, spamlink.js, warnings.js, responder.js, kickflow.js
│  │  └─ autoreply/             # autoreply.js (balasan spontan acak peluang 5% & cooldown 2 menit)
│  ├─ services/
│  │  ├─ db.js                  # Database JSON lokal dengan penulisan atomik via data/tmp/
│  │  ├─ cooldown.js            # Manajemen jeda perintah (cooldown) in-memory per user/grup
│  │  ├─ ratelimit.js           # Antrean pengiriman tunggal dengan jeda acak 1-3 detik (anti-banned)
│  │  ├─ randompick.js          # Pengacak elemen via Shuffle Bag anti-pengulangan berdekatan
│  │  ├─ media.js               # Pemrosesan ffmpeg via child_process.spawn (WebP 512x512, auto-cleanup tmp, <=100KB)
│  │  ├─ bgremove.js            # Penghapusan latar gambar GrabCut OpenCV.js (WASM, tanda merah goresan & kurva tertutup)
│  │  ├─ ytdlp.js               # Integrasi yt-dlp & ffmpeg spawn eksternal, anti-SSRF, antrean tunggal
│  │  ├─ lyrics.js              # Integrasi LRCLIB API & FFmpeg metadata lyrics embedding
│  │  ├─ greeting.js            # Penangan sapaan & panggilan nama bot / mention bot (anti-spam)
│  │  ├─ pending.js             # Manajemen sesi interaktif bertahap per user per chat (TTL 2 menit)
│  │  ├─ reminder.js            # Scheduler pengingat otomatis tiap 25 dtk, timezone explicit Intl, persist di db
│  │  ├─ presence.js            # Pelacakan status keaktifan owner (waktu aktif, away/back, throttling db 30s)
│  │  └─ humanizer.js           # Pengirim pesan gaya manusiawi (stub)
│  └─ utils/
│     └─ index.js               # Helper kecil: loadEnv, formatUptime, normalizeNumber, normalizeJid, extractText
├─ assets/                      # Direktori aset yang dikelola pengguna
│  ├─ text/                     # JSON teks: santai.json, roast.json, random.json, toxic_words.json
│  ├─ warnings/                 # Template peringatan: kasar.txt, link.txt, stiker.txt, bot.txt (fallback: toxic.json, spam.json, link.json)
│  ├─ stickers/                 # File stiker (.webp) per kategori (1-2/, 3/, final/, notadmin/)
│  ├─ audio/                    # File suara (.mp3) untuk voice note (faaah.mp3, tuco-get-out.mp3)
│  └─ images/                   # Berkas gambar QRIS donasi dinamis (qris_2000.jpg, qris_original.png)
├─ data/                        # Direktori data runtime (termasuk .gitignore)
│  ├─ db.json                   # File penyimpanan data runtime utama
│  ├─ sessions/                 # Sesi login Multi-Device Baileys
│  ├─ backup/                   # Cadangan berkas data
│  └─ tmp/                      # File sementara (wajib dihapus setelah dipakai)
├─ logs/                        # Direktori catatan aktivitas gabungan (combined.log)
└─ docs/
   ├─ STRUCTURE.md              # Dokumentasi struktur & panduan menambah fitur
   └─ CHANGELOG.md              # Riwayat perubahan per fase
```

---

## 📱 Panduan Menjalankan di Termux (Android)

1. **Instalasi Paket Sistem di Termux**:
   ```bash
   pkg update && pkg upgrade -y
   pkg install nodejs git ffmpeg -y
   ```

2. **Klon atau Buka Direktori Proyek**:
   ```bash
   cd "bot meme alpha"
   ```

3. **Salin dan Sesuaikan Konfigurasi `.env`**:
   ```bash
   cp .env.example .env
   nano .env
   ```
   *Isi `OWNER_NUMBER` dengan nomor WhatsApp Anda (format: 628xxx)*.
   *Jika ingin login via Pairing Code, isi `BOT_PHONE_NUMBER=628xxx`*.

4. **Instal Dependensi (Pinned)**:
   ```bash
   npm install
   ```

5. **Jalankan Bot**:
   - Menjalankan langsung:
     ```bash
     npm start
     ```
   - Menjalankan dengan skrip auto-restart di Termux:
     ```bash
     bash scripts/start.sh
     ```

---

## 🔄 Mekanisme Restart Otomatis (`/restart`)
Saat Owner mengirim perintah `/restart` via WhatsApp:
1. Bot mengirim balasan konfirmasi ke chat.
2. Bot berhenti dengan kode keluar `0` (`process.exit(0)`).
3. Skrip pengawas Termux (`scripts/start.sh`) atau daemon PM2 mendeteksi proses keluar, menunggu jeda 3 detik, lalu menyalakan ulang `node index.js`. Sesi login di `data/sessions/` tetap utuh sehingga bot langsung terhubung kembali tanpa perlu scan ulang.

---

## ➕ Cara Menambah Command Baru (Cukup 1 File)

Untuk menambahkan perintah baru, cukup buat satu file `.js` di dalam subfolder yang sesuai di `src/commands/<kategori>/`. Sistem `loader.js` akan otomatis memuatnya saat bot dinyalakan.

### Contoh Template Command (`src/commands/general/contoh.js`):
```javascript
export default {
  name: 'contoh',               // Nama command yang dipanggil (misal: /contoh)
  aliases: ['tes', 'sample'],   // Alias alternatif (opsional)
  category: 'general',          // Kategori: 'general', 'media', 'meme', 'group', 'owner'
  description: 'Contoh perintah baru',
  usage: '/contoh [parameter]',
  cooldown: 3,                  // Jeda antar pemanggilan dalam detik
  ownerOnly: false,             // Set true jika hanya boleh dijalankan oleh Owner
  hidden: false,                // Set true jika disembunyikan dari /menu & /menu <kategori> (opsional)
  groupOnly: false,             // Set true jika hanya boleh di dalam grup
  adminOnly: false,             // Set true jika hanya boleh dijalankan admin grup
  execute: async (ctx) => {
    // Kirim balasan dengan antrean rate-limit otomatis
    await ctx.reply(`Halo ${ctx.senderName}! Perintah contoh berhasil dijalankan.`);
  }
};
```

---

## 🔒 Visibilitas & Proteksi Perintah Owner (Fase 7)

1. **Atribut `hidden: true`**:
   Semua perintah berkategori `owner` (`owner`, `backup`, `cleanup`, `global`, `restart`, `status`, `storage`, `whoami`) memiliki `hidden: true`. Perintah yang tersembunyi tidak akan pernah dimunculkan pada daftar `/menu` maupun sub-menu `/menu <kategori>`.
2. **Kueri `/menu owner`**:
   Jika dipanggil, `/menu owner` selalu dianggap sebagai kategori tidak dikenal bagi siapa pun tanpa membedakan status owner.
3. **Menu Dinamis `/owner`**:
   Dikhususkan bagi Owner bot (`ownerOnly: true`). Menampilkan seluruh perintah berkategori `owner` secara otomatis dari metadata loader (nama, deskripsi, usage) tanpa memerlukan daftar manual.
4. **Respon Penolakan Non-Owner**:
   Jika pengguna non-owner mencoba menjalankan perintah khusus owner apa pun, sistem membalas tepat satu baris:
   ```text
   ⛔ Perintah ini khusus owner.
   ```
   Serta mencatat ID pengirim dan perintah yang dicoba ke catatan log (`logger.warn`) tanpa membocorkan daftar perintah yang ada.

---

## 📥 Layanan Media Downloader (Fase 8)

1. **Alat Eksternal**:
   - `yt-dlp` dan `ffmpeg` dijalankan via `child_process.spawn` dengan array argumen langsung (`shell: false`, tanpa `--exec`, memakai `--ignore-config`).
   - Panduan pasang di Termux Android jika belum ada:
     ```bash
     pkg update && pkg install python ffmpeg -y && pip install -U yt-dlp
     ```
2. **Keamanan & Anti-SSRF**:
   - Memvalidasi protokol wajib `https:`.
   - Hanya mengizinkan hostname di `config.dl.allowedHosts` (YouTube, Facebook, Instagram, TikTok).
   - Menolak playlist, live stream, dan tautan channel/user secara ketat (`--no-playlist`).
3. **Alur Interaktif Dua Langkah**:
   - `/dl <link>`: Mengambil info metadata saja via `--dump-single-json` tanpa mengunduh, lalu menyajikan menu bernomor (resolusi video avc1/aac dan audio MP3/M4A) beserta perkiraan ukuran dan cara pengiriman (video atau dokumen).
   - `/pilih <nomor>`: Memilih nomor format dari `services/pending.js` (kedaluwarsa 2 menit). File diunduh ke `data/tmp/` dengan antrean tunggal aktif (concurrency = 1) dan otomatis dibersihkan setelah dikirim atau jika terjadi error.
4. **Perintah Khusus Owner (`/ytupdate`)**:
   - Perintah tersembunyi khusus owner (`ownerOnly: true`, `hidden: true`) untuk memperbarui `yt-dlp` ke rilis terbaru lewat `pip install -U "yt-dlp[default]"` dan menampilkan versi baru.

---

## 🛡️ Penyederhanaan Menu & Keamanan Grup (Fase 9)

1. **Penyederhanaan Menu (`/menu`)**:
   - Perintah `/waktu` dihapus sepenuhnya dari codebase.
   - Fitur sub-menu `/menu <kategori>` dihapus; setiap argumen diabaikan dan langsung menyajikan menu utama satu bagian (*UMUM / GENERAL*).
   - Menggabungkan command dari folder `general`, `media`, dan `meme` ke dalam satu tampilan menu UMUM tanpa memindahkan letak file fisik.
   - Metadata `status: 'dev'`: Perintah dengan status ini (`kata`, `meme`, `stikeracak`, `vn`) ditampilkan tercoret (`~perintah~`) dengan penanda `🚧` di bagian paling bawah daftar, namun tetap dapat dieksekusi normal.
   - Urutan tampilan menu: `info`, `menu`, `ping`, `stiker`, `dl`, `pilih`, `secure`, kemudian perintah berstatus dev.
2. **Perintah `/secure` (Alias `/guard`)**:
   - Perintah umum (`category: 'general'`) yang dapat diakses semua orang untuk melihat ringkasan proteksi grup.
   - Mengumpulkan seluruh metadata perintah kategori `group` secara dinamis.
   - Di obrolan grup: menampilkan status aktif/nonaktif dari saklar fitur grup (`autoreply`, `antitoxic`, `antispam`, `antilink`, `downloader`) dari database, beserta status kunci global.
   - Di obrolan pribadi: menampilkan daftar fitur disertai catatan bahwa konfigurasi hanya berlaku di grup.
   - Seluruh perintah di `commands/group/` memiliki `hidden: true` sehingga tidak tampil di `/menu`.
3. **Penyempurnaan Downloader**:
   - Penanganan error `ENOENT`: pengguna menerima balasan bersih "⚠️ yt-dlp belum terpasang di server bot.", sementara detail instalasi dicatat ke logger.
   - Dukungan variabel `YTDLP_PATH` dan `FFMPEG_PATH` di `.env` (default: "yt-dlp" dan "ffmpeg").
   - Deteksi versi saat startup (`--version`) dan peringatan logger jika binari tidak ditemukan.
   - Integrasi JavaScript runtime untuk YouTube via opsi `--js-runtimes node`.
   - Perintah `/ytupdate` menggunakan paket lengkap: `pip install -U "yt-dlp[default]"`.

---

## ⚡ Alur Otomatis Downloader & Inline Menu (Fase 10)

1. **Pembaruan Menu (`/menu`)**:
   - Perintah `/pilih` dihapus sepenuhnya dari codebase dan tampilan menu.
   - Nama perintah aktif diformat sebagai kode inline WhatsApp (diapit tanda backtick): `• \`/info\` → ...`.
   - Perintah berstatus dev (`kata`, `meme`, `stikeracak`, `vn`) tetap dicoret tanpa backtick (`• ~/kata~ → ... 🚧`).
2. **Alur Otomatis `/dl` Bertahap**:
   - Pengguna cukup mengirim `/dl <link>`. Bot membalas status: *"⏳ Memproses link, sekitar 10-20 detik..."* dan memproses di latar belakang (non-blocking).
   - Batas waktu proses: Jika melebihi 60 detik, bot otomatis mengirim pesan gagal timeout yang jelas.
   - **Tahap 1 (Pilih Jenis)**: Menampilkan pilihan jenis `1) 🎬 Video  2) 🎵 Audio`. Jika hanya satu jenis yang tersedia, tahap 1 otomatis dilewati langsung ke tahap 2 dengan keterangan pelengkap.
   - **Tahap 2 (Pilih Kualitas)**:
     - **Video**: Menampilkan satu baris per resolusi yang tersedia (360p, 480p, 720p, 1080p; maksimal `config.dl.maxHeight`) beserta perkiraan ukuran (MB). Setelah memilih, lanjut ke Tahap 3.
     - **Audio**: `1) Audio Asli [format] (bitrate)` tanpa konversi, `2) MP3 128k`, `3) MP3 64k (hemat ukuran)`. Langsung diunduh dan dikirim sebagai audio tanpa Tahap 3.
   - **Tahap 3 (Pilih Bentuk Kirim Video)**:
     - Pengguna bebas memilih: `1) 🎬 Video (langsung diputar di WhatsApp)` atau `2) 📁 Dokumen (file asli)`.
     - Ditandai `(disarankan)` sesuai kondisi: jika ukuran > `config.dl.maxInlineMB` (16MB) atau codec bukan H.264/AAC, diberi peringatan `⚠️ mungkin gagal / tidak bisa diputar` dan dokumen yang disarankan.
     - **Fallback Otomatis**: Jika pengiriman sebagai video langsung gagal/ditolak oleh WhatsApp, sistem otomatis beralih mengirim sebagai dokumen dan memberi tahu pengguna tanpa crash.
     - **Keamanan Dokumen**: Mime type diset tepat (`video/mp4`, `audio/mp4`, `audio/mpeg`, `video/webm`, `video/x-matroska`), file utuh (>0 bytes), nama file dibersihkan dari spasi/karakter khusus, dan log debug dicatat.
3. **Hook Balasan Angka di `core/router.js`**:
   - Pengguna memilih hanya dengan membalas **ANGKA** (tanpa "/").
   - Jika pengguna memiliki sesi pending di obrolan tersebut dan mengirim angka valid, router otomatis mengarahkan ke handler downloader tanpa memproses sebagai command error.
   - Menerima kata `batal` untuk membatalkan unduhan. Pesan teks lain diabaikan agar tidak mengganggu obrolan grup.
4. **Pemilihan Format & Kompatibilitas Pemutaran HP (Fase 10 Lanjutan Extra)**:
   - **Kandidat Format Gabungan Facebook (HD/SD)**: Format tanpa informasi atribut `vcodec` atau `height` numerik (mis. id "hd" dan "sd" dari Facebook) tidak lagi dibuang; diperlakukan sebagai kandidat format gabungan (video+audio) berstatus "codec belum diketahui" dengan label resolusi HD/SD.
   - **Urutan Prioritas per Resolusi/Label**:
     1. Format H.264 yang terdeteksi (`h264_muxed` / `h264_video_only`).
     2. Format gabungan codec-belum-diketahui (seperti `hd`/`sd` dari Facebook).
     3. Format codec bermasalah (AV1 / VP9 / HEVC).
   - **Tampilan Menu Kualitas**: Menampilkan nama codec jika diketahui dan menandai codec AV1/VP9/HEVC dengan `⚠️ mungkin tidak bisa diputar di HP`.
   - **Penggabungan Media**: Menambahkan opsi `-movflags +faststart` ke argumen ffmpeg pascapenggabungan video dan audio yt-dlp.
   - **Pemeriksaan Pasca-Unduh via ffprobe**: Menggunakan binari `ffprobe` (`FFPROBE_PATH` di `.env`, default `"ffprobe"`) via `child_process.spawn` array argumen aman untuk membaca `videoCodec`, `audioCodec`, dan `pix_fmt` sebenarnya serta dicatat di log level debug.
   - **Validasi Kompatibilitas Video WhatsApp**:
     - Opsi "Video (langsung diputar)" memverifikasi bahwa video adalah H.264 + AAC/MP3 dan `pix_fmt` adalah `yuv420p`.
     - Jika tidak kompatibel atau pengiriman sebagai video gagal, bot tidak mengirim video melainkan beralih ke alur konfirmasi interaktif Y/N.
   - **Alur Konfirmasi Y/N Interaktif**:
     - Bot menanyakan: *"⚠️ Video ini kemungkinan tidak bisa diputar langsung di HP (codec: <codec>). Ubah ke format yang kompatibel (MP4 H.264)? Konversi butuh beberapa saat. Balas Y untuk ya, N untuk batal. Tidak dibalas = dibatalkan."*
     - Ditangkap oleh hook `router.js` untuk balasan Y/N/ya/tidak dengan masa kedaluwarsa 2 menit. File sementara disimpan selama menunggu dan dibersihkan saat selesai, batal, atau kedaluwarsa.
     - **Balasan Y**: Konversi MP4 H.264 via ffmpeg (`-c:v libx264 -preset veryfast -crf 27 -pix_fmt yuv420p -vf scale=... -c:a aac -b:a 128k -movflags +faststart`), dibatasi durasi `config.dl.transcode.maxDurationSec` (180 detik), antrean tunggal konversi, batas waktu 5 menit, status *"⏳ Mengonversi..."*, lalu dikirim sebagai video.
     - **Balasan N / Tidak Dibalas**: Pembatalan singkat dan pembersihan file sementara.
     - **Jika Konversi Tidak Memungkinkan** (durasi > 180s, ffmpeg tidak ada, atau konversi gagal): Mengabarkan alasan teknis secara ramah lalu menanyakan *"Kirim sebagai dokumen saja? (Y/N)"*.
     - Opsi kirim "Dokumen" yang dipilih langsung dari menu awal tetap berjalan langsung tanpa konfirmasi.

---

## ⏰ Layanan Pengingat Otomatis `/reminder` (Fase 11)

1. **Format Perintah**:
   - `/reminder <teks> <jam>` (contoh: `/reminder jangan lupa absen 10.30`, `/reminder rapat jam 14:00`).
   - Format jam yang didukung: `10.30`, `10:30`, atau `"jam 10.30"` / `"jam 10:30"` di akhir teks.
   - Jika jam pada hari ini sudah lewat, otomatis dijadwalkan untuk besok dan menyertakan keterangan `"besok"` pada balasan konfirmasi.
2. **Alur Interaktif Pertanyaan Jam**:
   - Jika pengguna tidak menulis jam (misal `/reminder jangan lupa absen`), bot bertanya: `"Jam berapa? (contoh 10.30)"`.
   - Menggunakan `services/pending.js` dengan masa kedaluwarsa 2 menit.
   - Hook di `core/router.js` menangkap balasan jam dari pengguna dan chat yang sama. Jika pengguna membalas `"batal"`, sesi dibatalkan.
3. **Sub-perintah Manajemen**:
   - `/reminder list`: Menampilkan daftar pengingat aktif milik pengguna yang sedang memanggil perintah (bernomor urut, teks, dan waktu).
   - `/reminder hapus <nomor>`: Menghapus satu pengingat milik pengguna berdasarkan nomor urut pada daftar.
4. **Perhitungan Waktu & Zona Waktu**:
   - Menggunakan konfigurasi `config.timezone` (default: `"Asia/Jakarta"` / WIB) yang didukung variabel lingkungan `TIMEZONE` di `.env`.
   - Menghitung waktu target dan selisih offset secara eksplisit menggunakan `Intl.DateTimeFormat`, sehingga independen dari zona waktu sistem host (aman di Termux Android maupun server cloud).
   - Waktu disimpan dalam UTC (`waktuJatuhTempoUtc` dan `dueTimestamp` epoch milidetik).
5. **Persistensi Database**:
   - Disimpan di `services/db.js` (`data/db.json`) agar tetap bertahan setelah bot dimatikan atau di-restart (`/restart`).
   - Struktur data: `id`, `chat`, `pengguna`, `teks`, `waktuJatuhTempoUtc`, `dueTimestamp`, `waktuDibuat`.
6. **Scheduler Otomatis (`services/reminder.js`)**:
   - Scheduler ringan berbasis `setInterval` berjalan setiap 25 detik memeriksa pengingat yang telah jatuh tempo (`dueTimestamp <= Date.now()`).
   - Diaktifkan saat koneksi WhatsApp siap (`connection === 'open'`) di `core/connection.js`, dan dihentikan saat koneksi terputus.
   - Pesan dikirim ke chat tempat pengingat dibuat melalui antrean `rateLimiter.enqueue`. Di grup, bot me-mention pembuatnya (`@user`). Format: `"⏰ Pengingat: <teks>"`.
   - **Penanganan Offline / Terlambat**: Jika bot mati saat waktu jatuh tempo dan baru menyala kembali, pesan langsung dikirim saat bot online dengan tambahan `"(terlambat)"`.
   - Setelah terkirim, pengingat langsung dihapus dari database.
7. **Batasan & Validasi**:
   - Teks pengingat maksimal 200 karakter.
   - Maksimal 10 pengingat aktif per pengguna.
   - Cooldown perintah 3 detik.
   - Teks kosong atau jam tidak valid membalas pesan bantuan contoh pemakaian tanpa memicu error/crash.

---

## 🛡️ Moderasi Baru & Template Kalimat Bersekat (Fase 15)

1. **Format File Template Kalimat Bersekat (`assets/warnings/<jenis>.txt`)**:
   - Berkas teks: `kasar.txt`, `link.txt`, `stiker.txt` dengan sekat `[1]`, `[2]`, `[3]`, `[final]`.
   - Berkas umum: `bot.txt` dengan sekat `[notadmin]` (tahap 4 saat bot non-admin) dan `[jadiadmin]` (sambutan saat bot dipromosikan jadi admin).
   - Pengabaian baris: Baris berawalan `#` dan baris kosong diabaikan saat parsing.
   - Fallback otomatis: File `.json` lama tetap didukung sebagai cadangan. Jika file tidak ada atau rusak, sistem memakai default hardcoded di kode tanpa crash.
2. **Pemilihan Kalimat & Format**:
   - Pemilihan kalimat menggunakan `services/randompick.js` (Shuffle Bag anti-pengulangan berdekatan).
   - Jika kalimat terpilih tidak memuat `{user}`, otomatis diawali dengan sebutan mention `@user`.
3. **Ambang Pelanggaran & Toleransi Waktu**:
   - **Kasar**: Ditindak langsung pada pesan pertama yang terdeteksi (menambah 1 poin peringatan).
   - **Link**: Toleransi sliding window `config.moderation.link = { max: 3, windowSec: 30 }` (pesan ke-4 memicu peringatan, jeda waktu mereset).
   - **Stiker**: Toleransi sliding window `config.moderation.stiker = { max: 5, windowSec: 20 }` (stiker ke-6 memicu peringatan, jeda waktu mereset).
   - **Cooldown Gelombang**: Setelah peringatan terpicu, pelanggaran sejenis dari pengguna tersebut diabaikan selama `cooldownSec` (default 30s) agar tidak melonjak bertubi-tubi.
   - **Perhitungan Peringatan**: Mendukung `countMode: "total"` (default) atau `"perType"`.
4. **Perintah Manual `/warn` (`commands/group/warn.js`)**:
   - Sintaks: `/warn @user [kasar|link|stiker] [tahap 1-4]` (khusus admin/owner grup, hidden, tampil di `/secure`).
   - Tanpa jenis: default `kasar`.
   - Tanpa tahap: menaikkan satu tahap dari hitungan saat ini.
   - Dengan tahap: mengatur peringatan langsung ke tahap tersebut dan mengirim kalimat tahap itu.
   - Tahap 4: menjalankan alur kickflow jika bot admin, atau `[notadmin]` jika bukan admin.
   - Proteksi kebal: menolak penargetan terhadap bot, owner, maupun admin grup.
5. **Event Bot Jadi Admin (`core/connection.js`)**:
   - Listener `group-participants.update`: mendeteksi `action === 'promote'` terhadap bot dan mengirim satu kalimat acak dari `[jadiadmin]` (maksimal 1 kali per grup per 10 menit via cooldown). Penurunan admin (`demote`) tidak mengirim pesan.




