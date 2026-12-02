# Changelog Bot Vollzanbel

## [Fase 1] - 2026-10-05
- Membangun seluruh kerangka direktori proyek, config, logger, loader dinamis, dan skrip auto-restart Termux (scripts/start.sh).
- Mengimplementasikan core connection Baileys (auto-reconnect, sessions di data/sessions, pairing code/QR), context dengan toleransi ID owner/LID, dan router prefix "/" ketat.
- Mengimplementasikan layanan antrean tunggal ratelimit (jeda acak 1-3 dtk), cooldown in-memory, serta database JSON dengan penulisan atomik via data/tmp/.
- Menyediakan perintah aktif general (/menu bertingkat, /ping, /info, /waktu) dan owner (/whoami), serta stub modular untuk fase berikutnya.

## [Fase 2] - 2026-10-05
- Mengimplementasikan perintah /stiker dan /s (dukung caption pada gambar langsung maupun balasan/reply pesan gambar).
- Mengimplementasikan services/media.js menggunakan child_process.spawn ffmpeg ke WebP 512x512 (mode default fit transparan & mode crop kotak penuh).
- Menambahkan proteksi batas input 10 MB, timeout ffmpeg 20 detik, penurunan kualitas bertahap jika >100 KB, dan auto-cleanup data/tmp/.
- Menyediakan pesan error ramah jika input bukan gambar atau jika ffmpeg belum terpasang (instruksi pkg install ffmpeg).

## [Fase 3] - 2026-10-05
- Mengimplementasikan services/randompick.js dengan mekanisme Shuffle Bag anti-pengulangan berdekatan.
- Mengimplementasikan seluruh perintah meme: /kata [kategori], /stikeracak, /vn [nama], dan /meme (acak mix).
- Mengisi masing-masing 10 kalimat gaul santai dan random di assets/text/ sebagai data awal.
- Menambahkan penanganan pesan ramah ketika folder aset kosong atau file tidak ditemukan tanpa menyebabkan error/crash.

## [Fase 4] - 2026-10-05
- Menambahkan skema saklar fitur per grup di db.js (groups[jid].features, default semua false) serta master kill switch global.
- Mengimplementasikan perintah /fitur (list/on/off khusus admin/owner) dan /global (kill switch global oleh owner).
- Mengintegrasikan router.js untuk memeriksa keaktifan fitur di grup sebelum mengeksekusi modul features.
- Mengimplementasikan features/autoreply.js (balasan spontan kalimat/stiker peluang 5%, cooldown 2 menit, anti-fromMe).

## [Fase 5] - 2026-10-05
- Mengimplementasikan modul deteksi moderasi grup: antitoxic (normalisasi leetspeak & huruf berulang), antispam (5 pesan dalam 8 detik), dan antilink (whitelist).
- Mengimplementasikan alur sanksi di warnings.js: teguran gaul 1-3, sanksi ke-4 kick jika bot admin atau mention admin jika bot non-admin.
- Menambahkan konfigurasi moderation.dryRun (default true), masa kedaluwarsa peringatan 7 hari, dan penyimpanan peringatan per grup di database.
- Mengimplementasikan perintah grup /warn, /resetwarn, dan /cekwarn khusus admin dan owner.

## [Fase 6] - 2026-10-05
- Mengimplementasikan seluruh perintah pemeliharaan khusus owner: /status, /storage, /cleanup, /backup, dan /restart.
- Menambahkan utilitas getDirSize dan formatBytes untuk pemantauan ruang penyimpanan folder data/, assets/, dan logs/.
- Menerapkan alur konfirmasi pada /cleanup ya dengan proteksi ketat (tidak menyentuh data/sessions/ atau assets/).
- Menerapkan rotasi otomatis database maksimal 5 berkas terakhir di data/backup/ dan restart aman via exit code 0.

## [Fase 7] - 2026-10-06
- Menambahkan atribut opsional `hidden: true` pada metadata command untuk menyembunyikan perintah dari `/menu` dan `/menu <kategori>`.
- Menerapkan `hidden: true` pada seluruh perintah kategori owner (backup, cleanup, global, restart, status, storage, whoami, owner) serta memperlakukan `/menu owner` sebagai kategori tidak dikenal bagi siapa pun.
- Membuat `commands/owner/owner.js` yang secara otomatis menampilkan seluruh perintah owner dari metadata tanpa daftar manual.
- Mengubah respon penolakan non-owner pada perintah ownerOnly menjadi pesan satu baris "⛔ Perintah ini khusus owner." disertai pencatatan ID pengirim ke log.
- Memperbaiki sapaan di `/menu` agar menggunakan tampilan pengirim (pushName) dan fallback ke "kamu" jika kosong atau "?".

## [Fase 8] - 2026-10-06
- Mengimplementasikan media downloader di kategori media via `/dl` dan `/pilih` menggunakan child_process.spawn `yt-dlp` dan `ffmpeg` eksternal tanpa dependensi npm tambahan.
- Menerapkan validasi keamanan URL ketat (wajib HTTPS, allowlist domain YouTube/FB/IG/TikTok, tolak playlist/live/channel) guna mencegah SSRF.
- Menerapkan alur dua langkah via `services/pending.js` (TTL 2 menit per user), antrean tunggal bersamaan (concurrency lock = 1), batas durasi 15 menit, batas berkas 300 MB, serta pembersihan berkas otomatis di `data/tmp/`.
- Menambahkan perintah tersembunyi khusus owner `/ytupdate` untuk memperbarui yt-dlp secara langsung.
- Menambahkan integrasi saklar grup `downloader` pada `/fitur` dan `/global` serta pengecekan ketersediaan yt-dlp saat bot booting.

## [Fase 9] - 2026-10-07
- Menghapus perintah `/waktu` sepenuhnya dari proyek beserta seluruh referensinya.
- Menyederhanakan menu utama `/menu`: menghapus sub-menu `/menu <kategori>`, menyatukan tampilan perintah `general`, `media`, dan `meme` ke dalam satu bagian *UMUM (GENERAL)* tanpa memindahkan file fisik.
- Menambahkan metadata `status: 'dev'` pada perintah `kata`, `meme`, `stikeracak`, dan `vn` sehingga tampil tercoret (`~perintah~`) dengan emoji `🚧` di urutan terbawah menu, namun tetap berfungsi normal.
- Membuat perintah `/secure` (alias `/guard`) di kategori general untuk menampilkan daftar perintah grup serta status on/off saklar keamanan grup dari database secara dinamis.
- Memastikan seluruh perintah kategori group (`cekwarn`, `fitur`, `resetwarn`, `warn`) memiliki atribut `hidden: true`.
- Memperbaiki downloader: penanganan error `ENOENT` yang ramah pengguna ("⚠️ yt-dlp belum terpasang di server bot."), dukungan variabel lingkungan `YTDLP_PATH` dan `FFMPEG_PATH`, pengaktifan Node.js JS runtime (`--js-runtimes node`), serta pembaruan `/ytupdate` menggunakan `pip install -U "yt-dlp[default]"`.

## [Fase 10] - 2026-10-07
- Menghapus berkas `commands/media/pilih.js` dan seluruh referensi perintah `/pilih`.
- Memperbarui tampilan `/menu`: perintah aktif ditulis dalam format inline code backtick WhatsApp (`• `/info` → ...`), baris `/pilih` dihapus, perintah dev tetap dicoret tanpa backtick.
- Mengubah alur `/dl` menjadi interaktif bertahap otomatis:
  - Balasan status instan (`"⏳ Memproses link, sekitar 10-20 detik..."`) dan pemrosesan async di latar belakang tanpa memblokir bot (timeout 60 detik).
  - Tahap 1: Pemilihan jenis media (1) 🎬 Video  (2) 🎵 Audio. Otomatis dilewati langsung ke Tahap 2 jika hanya satu jenis yang tersedia.
  - Tahap 2: Pemilihan kualitas bernomor (resolusi video per baris atau pilihan format audio: Asli tanpa konversi, MP3 128k, MP3 64k).
  - Tahap 3 (khusus video): Pemilihan bentuk kirim `1) 🎬 Video (langsung diputar di WhatsApp)` atau `2) 📁 Dokumen (file asli)`, dengan penanda rekomendasi `(disarankan)` dan peringatan jika ukuran > 16 MB atau codec non-H.264. Audio tetap langsung dikirim sebagai audio tanpa Tahap 3.
  - Fallback otomatis: Jika pengiriman sebagai video langsung gagal/ditolak WhatsApp, sistem otomatis beralih mengirim sebagai dokumen dan mengabari pengguna tanpa crash.
  - Perbaikan pengiriman dokumen: MIME type akurat (video/mp4, audio/mp4, audio/mpeg, video/webm, video/x-matroska), verifikasi file utuh (>0 bytes), nama file aman tanpa spasi/karakter khusus, dan pencatatan log debug.
- Menambahkan hook balasan angka dan pembatalan `"batal"` pada `core/router.js` yang langsung diteruskan ke sesi `services/pending.js` tanpa memerlukan prefix `/`.
- Memperbaiki pengelompokan format video fleksibel untuk mendukung platform seperti Facebook (dukungan label HD/SD tanpa atribut height numerik).
- Menambahkan konfigurasi `config.dl.allowTranscode` untuk konversi opsional video non-H264 berdurasi singkat (<= 120 detik) via FFmpeg.
- Menerapkan isolasi per pengguna per obrolan pada `services/pending.js` dengan timer kedaluwarsa 2 menit yang memberitahu pengguna saat sesi berakhir.

## [Fase 10 - Lanjutan Extra] - 2026-10-07
- Memperbaiki pemilihan format video downloader agar tidak memilih format AV1/VP9/HEVC saat tersedia alternatif yang lebih kompatibel:
  - Format tanpa vcodec/height numerik (mis. id `hd` dan `sd` dari Facebook) dipertahankan sebagai kandidat format gabungan berstatus codec-belum-diketahui berlabel HD/SD.
  - Urutan prioritas per resolusi/label: (a) H.264 terdeteksi, (b) gabungan codec-belum-diketahui (hd/sd), (c) AV1/VP9/HEVC.
  - Menampilkan nama codec pada menu kualitas dan menandai AV1/VP9/HEVC dengan peringatan "⚠️ mungkin tidak bisa diputar di HP".
  - Menambahkan argumen `-movflags +faststart` pada merger yt-dlp via ffmpeg postprocessor args.
- Menambahkan pemeriksaan pasca-unduh dengan ffprobe (`FFPROBE_PATH` di `.env`, default `ffprobe`) melalui child_process.spawn array argumen untuk membaca videoCodec, audioCodec, dan pixFmt serta mencatat hasilnya ke log debug.
- Menggantikan fallback otomatis ke dokumen dengan alur konfirmasi interaktif Y/N saat video tidak kompatibel (bukan H.264 + AAC/MP3 atau pix_fmt bukan yuv420p) atau saat pengiriman video langsung gagal:
  - Mengirim pesan konversi: *"⚠️ Video ini kemungkinan tidak bisa diputar langsung di HP (codec: <codec>). Ubah ke format yang kompatibel (MP4 H.264)? Konversi butuh beberapa saat. Balas Y untuk ya, N untuk batal. Tidak dibalas = dibatalkan."*
  - Hook router menangkap balasan Y/N/ya/tidak untuk pengguna dan chat yang sama dalam durasi 2 menit; berkas sementara disimpan dan dibersihkan saat selesai, batal, atau timeout.
  - Konfirmasi Y mengeksekusi transcode via ffmpeg (libx264, veryfast, crf 27, yuv420p, max height 720, aac 128k, +faststart, timeout 5 menit, transcode lock = 1, durasi maks 180 dtk).
  - Jika konversi tidak memungkinkan (durasi > 180s, ffmpeg belum terpasang, atau konversi gagal): bot memberitahu alasan secara ramah lalu menawarkan *"Kirim sebagai dokumen saja? (Y/N)"*.
  - Pilihan dokumen langsung dari menu tetap dikirim langsung tanpa konfirmasi.
  - Menjaga kompatibilitas Termux tanpa library native dan transcode hanya dieksekusi setelah pengguna menjawab Y.

## [Fase 11] - 2026-10-07
- Menambahkan fitur pengingat otomatis `/reminder` di kategori general (`commands/general/reminder.js`):
  - Penggunaan: `/reminder <teks> <jam>` (contoh: `/reminder jangan lupa absen 10.30`).
  - Format jam fleksibel: `10.30`, `10:30`, atau `"jam 10.30"` di akhir teks. Jika jam hari ini telah lewat, otomatis dijadwalkan besok dengan konfirmasi `"besok"`.
  - Alur interaktif: Jika jam tidak ditulis, bot bertanya `"Jam berapa? (contoh 10.30)"` dan menunggu balasan pengguna via `services/pending.js` (kedaluwarsa 2 menit).
  - Sub-command `/reminder list` untuk melihat daftar pengingat aktif milik pemanggil.
  - Sub-command `/reminder hapus <nomor>` untuk membatalkan pengingat aktif.
- Menambahkan scheduler pengingat otomatis di `services/reminder.js`:
  - Interval berulang 25 detik memeriksa pengingat jatuh tempo (`dueTimestamp <= Date.now()`).
  - Dinyalakan saat koneksi WhatsApp siap (`connection === 'open'`) di `core/connection.js`, dan dihentikan saat koneksi terputus.
  - Pengiriman pesan ke chat asal (di grup me-mention pembuatnya) via antrean `rateLimiter.enqueue`. Format: `"⏰ Pengingat: <teks>"`.
  - Penanganan bot offline: jika bot mati saat jatuh tempo, pesan dikirim saat bot menyala kembali dengan penanda `"(terlambat)"`.
  - Pengingat yang telah terkirim otomatis dihapus dari database.
- Menyimpan pengingat secara persisten di `services/db.js` (`data/db.json`) agar tetap bertahan setelah restart.
- Menggunakan perhitungan zona waktu eksplisit `config.timezone` (default `"Asia/Jakarta"`, didukung `TIMEZONE` di `.env`) dengan `Intl.DateTimeFormat` tanpa bergantung pada zona waktu lokal sistem operasi/Termux.
- Menambahkan batas: teks maksimal 200 karakter, maksimal 10 pengingat aktif per pengguna, cooldown 3 detik, serta penanganan error ramah tanpa crash.
- Menambahkan baris menu `/reminder` tepat setelah `/dl` pada `/menu`.

## [Fase 12] - 2026-10-07
- Menyempurnakan alur moderasi grup dan memindahkan peran fitur meme ke dalam alur sanksi moderasi:
  - Menyembunyikan perintah meme (`/kata`, `/meme`, `/stikeracak`, `/vn`) dari `/menu` dan menghapus legenda "🚧 = dalam pengembangan". Keempat perintah tetap aktif dengan konfigurasi `ownerOnly: true` dan `hidden: true` (muncul di `/owner`).
  - Menambahkan perintah `/batalkick @user` di kategori `group` (`hidden: true`, `adminOnly: true`, `groupOnly: true`) sehingga muncul secara dinamis di `/secure`.
- Menambahkan aset kalimat peringatan di `assets/warnings/` (`toxic.json`, `spam.json`, `link.json`) dengan format tingkatan (`1`, `2`, `3`, `final`, `notadmin`, `kicked`), mendukung placeholder `{user}`, `{n}`, `{max}`, `{jeda}`, serta pemilihan acak tanpa pengulangan berdekatan melalui `services/randompick.js` dan fallback otomatis tanpa crash jika aset kosong.
- Mengimplementasikan `src/features/moderation/responder.js`:
  - Peringatan 1-3: mengirim kalimat teguran + stiker acak dari `assets/stickers/`.
  - Peringatan final: mengirim kalimat final + stiker acak + voice note (PTT) acak dari `assets/audio/`.
  - Pengiriman pesan melewati antrean tunggal `rateLimiter` dengan jeda acak 1-3 detik.
  - Pembatasan frekuensi pengiriman moderasi per grup maksimal 6 pesan per menit (`config.moderation.maxMsgPerMin`), selebihnya disenyapkan hanya mencatat log / hapus pesan.
- Mengimplementasikan `src/features/moderation/kickflow.js` untuk penanganan pelanggaran batas maksimal (ke-4):
  - Bot admin: kirim kalimat "final" + stiker + VN, mengabari jeda waktu (`config.moderation.kickDelaySec`, default 30 detik), menunggu via `setTimeout`.
  - Sebelum kick, melakukan 6 pengecekan validasi ketat: target masih anggota grup, target bukan admin/owner, bot masih admin, fitur moderasi masih aktif, tidak dibatalkan via `/batalkick`, dan `dryRun` mati.
  - Mode dry-run (`config.moderation.dryRun`, default `true`): menjalankan seluruh alur (termasuk stiker, VN, dan jeda 30s) lalu di akhir mengirim teks `[DRY-RUN] seharusnya kick @user`. Jika `dryRun: false`, mengeksekusi kick nyata dan mengirim kalimat "kicked".
  - Bot non-admin: mengirim kalimat "notadmin" yang me-mention seluruh admin grup dan owner bot tanpa mencoba kick, dibatasi maksimal satu laporan per pengguna per 10 menit via cooldown.
  - Antrean kick tertunda disimpan di memori saja (otomatis batal jika bot restart).
- Memperbarui `src/features/moderation/warnings.js` untuk mengintegrasikan `responder.js` dan `kickflow.js` dengan penanganan error `try/catch` tanpa risiko crash.

## [Fase 13] - 2026-10-11
- Mengimplementasikan sistem pelacakan status keaktifan owner (`services/presence.js`):
  - Mencatat aktivitas pesan masuk dari owner (chat pribadi maupun grup tempat bot berada) mencakup timestamp UTC dan jenis asal obrolan (pribadi/grup + nama grup).
  - Menerapkan pembatasan frekuensi penulisan database (throttling disk save) maksimal 1 kali per 30 detik untuk efisiensi I/O.
  - Mengabaikan pesan dari bot sendiri (`isFromMe: true`).
  - Menambahkan fitur eksperimental opsional (`config.owner.usePresence`, default `false`) untuk berlangganan presence Baileys (`presenceSubscribe`) saat owner berstatus "available" tanpa error jika privasi tidak mengizinkan.
- Mengimplementasikan perintah status manual khusus owner:
  - `/away <alasan> [durasi]` (ownerOnly, hidden): mengatur status tidak aktif beserta alasan (maksimal 100 karakter) dan durasi opsional (format menit `m` atau jam `j`). Kedaluwarsa otomatis ketika durasi berakhir.
  - `/back` (ownerOnly, hidden): menghapus status away dan menandai owner kembali aktif.
- Mengimplementasikan perintah publik `/on` (alias `/cekowner`) untuk seluruh pengguna:
  - Menampilkan 3 kondisi status keaktifan:
    1. Status away aktif: `🔕 Owner sedang tidak aktif` + alasan + durasi sejak kapan + perkiraan kembali + waktu terakhir aktif.
    2. Owner aktif (aktivitas <= `config.owner.activeWindowMin`, default 5 menit): `🟢 Owner sedang aktif`.
    3. Di luar batas aktif: `🟡 Owner terakhir aktif X menit/jam/hari yang lalu` + jam lokal (`config.timezone`) + jenis obrolan asal aktivitas.
  - Proteksi privasi: tidak pernah menampilkan isi pesan atau nomor telepon owner.
  - Cooldown 30 detik per pengguna. Format waktu relatif dalam Bahasa Indonesia.
  - Pesan fallback ramah `"Belum ada data aktivitas owner"` jika belum ada riwayat pesan dari owner.
- Memperbarui tampilan `/menu` untuk menambahkan `/on` tepat setelah `/dl`, serta memastikan `/away` dan `/back` tersembunyi dari menu publik dan tampil di `/owner`.

## [Fase 14] - 2026-10-11
- Mengembangkan fitur pengingat berulang pada `/reminder` (`commands/general/reminder.js` & `services/reminder.js`):
  - Mendukung sintaks tambahan: `/reminder <teks> <jam> [xN] [tiap <durasi>]` (contoh: `/reminder absen 10.30 x5 tiap 2m`).
  - Parameter `xN`: total pengulangan (termasuk pengiriman pertama), batas maksimal `config.reminder.maxRepeat` (default 10).
  - Parameter `tiap <durasi>`: interval waktu antar pengulangan, batas minimal `config.reminder.minIntervalSec` (60 detik) dan default `config.reminder.defaultIntervalSec` (120 detik / 2 menit). Input di luar batas ditolak dengan pesan panduan yang ramah.
  - Format pesan pengulangan: `"⏰ Pengingat (2/5): <teks>"`.
  - Penjadwalan berulang terintegrasi pada scheduler otomatis yang sama dan tersimpan persisten di `data/db.json` (`totalCount`, `currentCount`, `intervalSec`, `lastMessageId`) agar sisa pengulangan bertahan setelah restart.
  - Penanganan anti-flooding: jika bot mati lama lalu aktif kembali, hanya mengirim satu pesan pengingat bertanda `"(terlambat)"` lalu melanjutkan jadwal pengulangan berikutnya.
  - Tiga mekanisme penghentian pengingat berulang:
    1. Pengguna membalas (*quote reply*) pesan pengingat terakhir bot dengan teks apa pun. Diintegrasikan via hook di `core/router.js` (khusus divalidasi dari pembuat pengingat).
    2. Perintah `/reminder stop <nomor>` (alias `/reminder hapus <nomor>`).
    3. Otomatis berhenti setelah mencapai total N kali pengiriman.
  - Memperbarui tampilan `/reminder list` untuk menyertakan informasi sisa pengulangan (mis. `[sisa 4x lagi, tiap 2m]`).

## [Fase 15] - 2026-10-11
- Mengadopsi format file kalimat template teks bersekat (`assets/warnings/<jenis>.txt`) dengan sekat `[1]`, `[2]`, `[3]`, `[final]`:
  - Berkas baru: `kasar.txt` (dulu toxic), `link.txt`, `stiker.txt` (dulu spam), serta `bot.txt` (sekat umum `[notadmin]` dan `[jadiadmin]`).
  - Mengabaikan baris kosong dan baris komentar berawalan `#`.
  - Format file `.json` lama tetap didukung penuh sebagai fallback cadangan.
- Pemilihan kalimat moderasi dan bot:
  - Menggunakan layanan `services/randompick.js` untuk pemilihan satu kalimat acak tanpa pengulangan berdekatan (Shuffle Bag).
  - Jika kalimat terpilih tidak memuat placeholder `{user}`, bot secara otomatis mengawali kalimat dengan sebutan mention pelanggar `@user`.
- Ambang batas toleransi pelanggaran (`config.moderation`):
  - `kasar`: langsung ditindak pada pesan pertama yang terdeteksi (menaikkan poin peringatan, bukan langsung kick).
  - `link`: toleransi sliding window (`max: 3, windowSec: 30`). Mengirim lebih dari 3 pesan link dalam 30 detik memicu peringatan (pesan ke-4). Jeda waktu mereset hitungan.
  - `stiker`: toleransi sliding window (`max: 5, windowSec: 20`). Mengirim lebih dari 5 stiker dalam 20 detik memicu peringatan (stiker ke-6). Jeda waktu mereset hitungan.
  - Cooldown gelombang: setelah satu peringatan terpicu, pelanggaran sejenis dari pengguna tersebut diabaikan selama `config.moderation.cooldownSec` (default 30 detik) guna mencegah lonjakan tahap dalam hitungan detik.
  - Perhitungan peringatan: mendukung mode `countMode: 'total'` (default, seluruh jenis dijumlah) dan `'perType'` (terpisah per jenis).
- Penyesuaian perintah `/warn` (`commands/group/warn.js`):
  - Sintaks baru: `/warn @user [kasar|link|stiker] [tahap 1-4]` (khusus admin/owner grup, hidden dari menu publik, tampil di `/secure`).
  - Tanpa jenis: default ke `kasar`.
  - Tanpa tahap: menaikkan satu tahap dari hitungan saat ini.
  - Dengan tahap: mengatur hitungan peringatan langsung ke tahap tersebut dan mengirim kalimat tahap yang bersangkutan.
  - Tahap 4: menjalankan alur kickflow (kalimat `[final]`, jeda hitungan mundur, stiker & VN jika dikonfigurasi, lalu kick/dry-run). Jika bot bukan admin, mengirim kalimat `[notadmin]`.
  - Proteksi kebal: menolak penargetan terhadap bot, owner, maupun admin grup. Jika format sintaks salah, menampilkan contoh pemakaian lengkap.
- Penanganan bot non-admin dan promosi admin:
  - Tahap 4 saat bot bukan admin: mengirim satu kalimat acak dari `[notadmin]` dengan mention seluruh admin grup dan owner bot (dibatasi maksimal 1 kali per pengguna per 10 menit via cooldown).
  - Listener event `group-participants.update` di `core/connection.js`: saat bot sendiri dipromosikan menjadi admin grup (`action === 'promote'`), otomatis mengirim satu kalimat sambutan acak dari `[jadiadmin]` (maksimal 1 kali per grup per 10 menit). Event penurunan jabatan (`demote`) tidak mengirim pesan.
- Integrasi Aset Media Peringatan (`bahan stiker` -> `assets/stickers/` & `assets/audio/`):
  - Mengonversi 29 gambar `.jpg` menjadi stiker WebP 512x512 dan mengelompokkannya ke:
    - `assets/stickers/1-2/` (9 stiker): untuk peringatan tahap 1 dan 2.
    - `assets/stickers/3/` (9 stiker): untuk peringatan tahap 3 (peringatan terakhir).
    - `assets/stickers/final/` (9 stiker): untuk peringatan tahap 4 (saat akan kick).
    - `assets/stickers/notadmin/` (2 stiker): untuk peringatan saat bot bukan admin.
  - Memindahkan file audio ke `assets/audio/` (`tuco-get-out.mp3`, `faaah.mp3`).
  - Menerapkan alur urutan pengiriman media:
    - Peringatan 1, 2, 3: `teks -> stiker` (stiker dipilih acak tanpa pengulangan berdekatan).
    - Peringatan 4 / Final (Kick): `teks -> stiker -> vn` (stiker acak tahap 4, disusul audio VN acak sebelum kick).
- Penambahan Perintah Dukungan `/supp` & Pembaruan Footer `/menu`:
  - Mengubah footer tip di `/menu` menjadi: `_Tips: Ketik /ping untuk mengecek respon bot & /menu untuk lihat daftar fitur nya_` serta menyertakan baris `_/supp - support me_`.
  - Mengimplementasikan perintah `commands/general/supp.js` (`/supp`, alias `/support`, `/donasi`, `/donate`):
    - Mengirim gambar QRIS dinamis ber-nominal otomatis Rp 2.000 (`assets/images/qris_2000.jpg`) yang diproses dari template QRIS pengguna.
    - Menyertakan caption ucapan terima kasih dan kontak WhatsApp pengembang:
      `terimakasih dukunganya semoga sehat selalu & lancar terus,buat yang mau request fitur bisa chat no dibawah ya :)`
      `WA : 0895411189043`

## [Fase 16] - 2026-10-12
- Penambahan Fitur Konversi Gambar ke PDF (`/topdf` di `src/commands/media/topdf.js`):
  - Mengonversi 1 hingga 10 gambar (JPG/PNG/WebP) menjadi satu dokumen PDF siap unduh.
  - Dua alur fleksibel:
    1. Instan: Kirim foto dengan caption `/topdf` atau reply/kutip pesan foto dengan mengetik `/topdf`.
    2. Interaktif multi-gambar: Ketik `/topdf` untuk membuka sesi (maks 10 foto, TTL 3 menit), kirim foto berurutan, lalu ketik `selesai` untuk membuat PDF atau `batal` untuk membatalkan. Otomatis diproses jika foto ke-10 telah diterima.
  - Didukung pustaka `pdf-lib` (pure JS, kompatibel 100% di Termux Android dan Windows) dengan fallback FFmpeg untuk normalisasi gambar khusus.
  - Ditambahkan ke urutan perintah di `/menu`.
- Peningkatan Downloader Media (`/dl` di `src/services/ytdlp.js` & `src/commands/media/dl.js`):
  - Penerapan Opsi B (Smart Filter Ukuran ≤ 100 MB & Durasi Maksimal 60 Menit):
    - Video panjang (misal 30-45 menit) tetap diizinkan selama pilihan kualitasnya tidak melebihi 100 MB.
    - Opsi resolusi video maupun format audio yang estimasi ukurannya melebihi 100 MB otomatis disaring/disembunyikan demi kestabilan memori dan server.
    - Jika durasi melebihi batas mutlak 60 menit:
      `⚠️ Durasi video/audio melebihi batas maksimal (60 menit). Batasan ini untuk menjaga stabilitas bot, memori, dan server agar tidak crash.`
    - Jika seluruh pilihan resolusi melebihi 100 MB (semua tersaring), bot memberi peringatan ramah:
      `⚠️ Tidak dapat diproses: Seluruh pilihan resolusi video dan format audio melebihi batas maksimal server (100 MB) demi menjaga memori dan stabilitas sistem agar tidak crash.`
  - Penambahan Fitur Navigasi `back` / `kembali`:
    - Pengguna yang salah memilih kualitas (misal sudah memilih 144p dan masuk ke pilihan cara pengiriman) dapat mengetik `back` atau `kembali` untuk kembali ke menu pilihan resolusi sebelumnya tanpa membatalkan sesi.
    - Dari menu kualitas, mengetik `back` akan kembali ke menu pilihan awal (Video / Audio).
  - Tampilan header durasi dengan batas: `⏱️ Durasi: ... (Maks 60m)`.
  - Pilihan resolusi video lengkap beserta catatan dan estimasi MB:
    - 144p • Ukuran sangat kecil (aman)
    - 240p • Hemat kuota (aman)
    - 360p • Kualitas rendah
    - 480p • Kualitas standar
    - 720p • HD (disarankan bentuk dokumen)
    - 1080p • Full HD (disarankan bentuk dokumen)
  - Pilihan format audio 7 jenis lengkap dengan estimasi MB dan catatan kualitas:
    1. OPUS • Efisien, kualitas bagus dengan ukuran kecil
    2. M4A / AAC • Format standar Apple & streaming, jernih & kompatibel
    3. MP3 128 kbps • Standar hemat memori, cukup untuk percakapan/lagu biasa
    4. MP3 192 kbps • Keseimbangan ideal antara kualitas dan ukuran file
    5. MP3 320 kbps • Kualitas terbaik MP3, detail tajam mendekati CD
    6. WAV • Format mentah tanpa kompresi, kualitas sempurna (ukuran besar)
    7. FLAC • Kualitas studio tanpa penurunan kualitas (Lossless, ukuran besar)
  - Blok edukasi format audio pada menu downloader:
    `*INFORMASI KUALITAS AUDIO*`
    `• *Lossless (WAV/FLAC):* Audio murni persis sumber aslinya. Ukuran berkas paling besar, cocok bagi penikmat audio berkualitas tinggi atau kebutuhan editing.`
  - Pembaruan Pilihan Bentuk Pengiriman Audio (Tahap 3 Audio):
    - Pengguna kini dapat memilih cara pengiriman audio:
      1) 🎵 Audio / VN (langsung diputar di WhatsApp)
      2) 📁 Dokumen (file musik asli dengan Cover Art & Metadata ID3 utuh)
    - Jika pengguna memilih Audio langsung tetapi ukuran file > 16 MB atau berformat lossless (WAV/FLAC), bot otomatis mengirimkannya sebagai dokumen berkas agar pemutaran tidak gagal di WhatsApp.
    - Mengetik `back` di Tahap 3 audio akan kembali ke Tahap 2 (pilihan format audio).
  - Penambahan Fitur Cover Art & ID3 Metadata Otomatis:
    - yt-dlp secara otomatis menyematkan thumbnail video sebagai sampul album (cover art) dan judul/artis/album ke dalam tag ID3 file audio (MP3, M4A, FLAC, OPUS).
    - Saat file diunduh atau diputar di pemutar musik HP, gambar sampul dan info lagu akan otomatis muncul.
  - Integrasi Lirik Lagu Global LRCLIB & Perintah `/lrc`:
    - Membuat layanan `src/services/lyrics.js` yang terhubung ke database global LRCLIB (gratis, tanpa API key).
    - Otomatis mencari dan menyematkan lirik lagu ke dalam tag metadata file audio (MP3 `USLT`, M4A `©lyr`, FLAC `LYRICS`) via FFmpeg `-c copy` (instan tanpa re-encode) jika video YouTube tidak memiliki lirik resmi.
    - Menambahkan perintah `/lrc <judul lagu>` (alias `/lirik`, `/lyric`, `/lyrics`) di `src/commands/media/lirik.js` dan mendaftarkannya ke `/menu`.
  - Pembaruan Perintah Dokumen PDF `/pdf`:
    - Mengganti nama utama perintah pembuatan PDF menjadi `/pdf` (alias `/topdf`, `/imgtopdf`, `/img2pdf`) untuk kemudahan pengetikan.
    - Menyesuaikan urutan perintah di `/menu` agar menampilkan `/lrc` dan `/pdf`.
  - Pengiriman berkas lossless (WAV/FLAC) dan audio > 16 MB otomatis via dokumen WhatsApp agar tidak terkena kompresi suara WhatsApp.

## [Fase 17] - 2026-11-02
- Implementasi Perintah `/play3` dan `/play4` Tanpa Menu:
  - `/play` (tanpa parameter atau hanya nama) tidak lagi mencari dan tidak membuka menu `/dl`, melainkan memberikan petunjuk format: "Mohon masukkan /play3, /play4 untuk audio atau video".
  - `/play3 <judul>`: mencari kandidat teratas yang valid, mengirim thumbnail + info lagu, mengunduh audio & konversi ke OGG/Opus 64 kbps via FFmpeg, dan mengirim langsung sebagai Voice Note (PTT) di WhatsApp tanpa menu.
  - `/play4 <judul>`: mencari kandidat teratas yang valid, mengirim thumbnail + info, dan mengirimkan video 360p langsung (H.264/AAC gabungan) tanpa menu.
  - Balasan kata "lagi" atau "next" memutar kandidat valid berikutnya secara otomatis (maksimal 4 kali pengulangan) tanpa perlu mencari ulang.
  - Kandidat valid otomatis memfilter siaran langsung (live), video reaction, loop 1 jam, dan video yang berukuran > 100 MB.
- Implementasi Search Engine Interaktif `/cari <judul>` (Alias: `/yts`, `/search`, `/yt`):
  - Menampilkan 5 hasil bernomor + thumbnail video teratas dan paginasi "lagi"/"next".
  - Memilih nomor video menampilkan Menu Aksi 3 Pilihan:
    1) 🎧 Play voice note (/play3)
    2) 🎬 Play video 360p (/play4)
    3) 📥 Download (alur menu lengkap /dl)
  - Mendukung navigasi "back" / "kembali" di setiap tahap.
- Fitur Shortcut Lengkap pada `/dl`:
  - Mendukung sintaks fleksibel dengan urutan token bebas: `/dl <link> [resolusi] [format] [dokumen/media]`.
  - Contoh: `/dl link 720 dokumen`, `/dl link flac dokumen`, `/dl link mp3`, `/dl link 360 media`, serta format angka lama `/dl link 2 1 1`.
  - Khusus FLAC selalu dikirim sebagai dokumen dengan catatan edukasi audio lossy.
  - Shortcut parsial otomatis membuka menu pada tahap yang belum ditentukan dengan pesan informatif jika token tidak cocok.
- Batasan Keras Ukuran 100 MB & Anti-Freeze:
  - Durasi media tidak dibatasi (`config.dl.maxDurationMin = 0`).
  - Pemantauan berkala ukuran file sementara tiap 2 detik saat unduh dan konversi; otomatis dihentikan dan dibersihkan jika melebihi 100 MB.
  - Pemutusan proses pohon anak (`killProcessTree`): Windows (`taskkill /T /F`) dan Linux/Termux (`process.kill(-pid, 'SIGKILL')`).
  - Pengiriman berkas melalui path/stream (`fs.createReadStream`) untuk menghemat konsumsi RAM.
- Tampilan Menu Bersih & Rapi:
  - Menu utama hanya menampilkan `/play`, `/cari`, dan `/dl` (dengan `/play3` dan `/play4` disembunyikan agar tampilan menu tetap ringkas).

## [Fase 18] - 2026-11-02
- Mengimplementasikan Fitur Hapus Latar Gambar `/remove` (Alias: `/rmbg`, `/hapusbg`):
  - Mendukung kirim gambar dengan caption `/remove` atau balas (reply) gambar dengan `/remove`.
  - Mesin segmentasi cerdas GrabCut berbasis WebAssembly (`@techstark/opencv-js`, pure JS/WASM tanpa binary native C++ sehingga kompatibel di PC dan Termux Android).
  - Mode Otomatis: jika tidak ada coretan merah, inisialisasi persegi GrabCut 5% dari tepi secara otomatis.
  - Mode Tanda Merah (Goresan & Kurva Tertutup):
    - Deteksi ambang HSV (hue ~0, saturation > 0.7, value > 0.6) pada rentang porsi 0.1% - 15% luas gambar.
    - Goresan Terbuka: piksel merah dijadikan petunjuk foreground pasti (atau background pasti jika ada kata "hapus").
    - Goresan Melingkar (Kurva Tertutup): flood-fill dari tepi untuk mendeteksi area bagian dalam sebagai seleksi (dipertahankan secara default, atau dibuang jika disertai kata "hapus").
    - Piksel goresan merah dipastikan bersih dan tidak tembus ke hasil akhir.
  - Opsi Kata Kunci:
    - `hapus`: tanda merah menandai area yang dibuang.
    - `stiker`: hasil dikirim sebagai dokumen PNG transparan sekaligus stiker WebP transparan.
  - Keamanan & Ketahanan:
    - Input maksimal 10 MB, antrean tunggal proses, timeout 60 detik, cooldown 10 detik per pengguna.
    - Hasil utama dikirim sebagai berkas Dokumen PNG transparan via stream agar tidak dikompresi WhatsApp.
    - Pembersihan otomatis file sementara di `data/tmp/` pada semua skenario.
  - Penambahan menu utama: `• /remove → Hapus latar gambar (tanda merah opsional)`.









