# Proyek Chatbot WhatsApp (Vollzanbel)

Proyek bot WhatsApp ini dibuat menggunakan **Node.js** dan library **Baileys**, cocok untuk kebutuhan tugas sekolah, kuliah, atau portofolio pemula.

---

## 🚀 Cara Menjalankan Bot

### Cara 1: Menggunakan File Shortcut (Paling Mudah)
Cukup **klik 2 kali** file [jalankan-bot.bat](file:///c:/Users/HP/Downloads/test%20bot/jalankan-bot.bat) yang ada di folder ini. Terminal akan otomatis terbuka.

### Cara 2: Lewat Command Prompt / PowerShell
1. Buka PowerShell atau Command Prompt di folder ini.
2. Jalankan perintah:
   ```bash
   node index.js
   ```

---

## 📲 Cara Menghubungkan Bot ke WhatsApp (Scan QR)

1. Saat pertama kali bot dijalankan, kode QR akan muncul di layar terminal.
2. Buka aplikasi **WhatsApp** di HP Anda:
   * **Android:** Titik tiga di kanan atas > **Perangkat Tertaut** > **Tautkan Perangkat**.
   * **iPhone:** Pengaturan di kanan bawah > **Perangkat Tertaut** > **Tautkan Perangkat**.
3. Arahkan kamera HP ke kode QR di layar laptop Anda.
4. Sesi login tersimpan otomatis di folder `auth_info_baileys`, jadi Anda **tidak perlu scan QR lagi** saat menjalankan bot berikutnya.

---

## 📌 Daftar Perintah Bot

| Perintah | Deskripsi | Contoh Penggunaan |
| :--- | :--- | :--- |
| `!ping` | Mengecek apakah bot masih aktif | Balas: `Pong! 🏓 Bot WhatsApp aktif...` |
| `!menu` atau `!help` | Menampilkan seluruh menu bantuan | Daftar semua perintah yang tersedia |
| `!info` | Menampilkan identitas bot & pengembang | Nama bot: Vollzanbel |
| `!waktu` atau `!jam` | Menampilkan tanggal dan jam saat ini (WIB) | Tanggal & waktu lengkap WIB |
| `!stiker` atau `!s` | Mengubah gambar menjadi stiker WhatsApp | Kirim gambar beri caption `!stiker` atau reply foto dengan `!stiker` |
| `!dadu` | Mengocok dadu acak 1 sampai 6 | Menampilkan angka dadu acak 🎲 |
| `!koin` | Melempar koin keberuntungan | Menampilkan GAMBAR 🦅 atau ANGKA 🪙 |
| `!echo <teks>` | Memantulkan teks yang dikirim | Contoh: `!echo Halo Dunia` |

### 💡 Respon Kata Kunci Otomatis (Tanpa Tanda Seru):
* Ketik **halo** / **hai** / **hello** -> Bot menyapa balik dengan ramah.
* Ketik **assalamualaikum** -> Bot menjawab salam secara Islami.
* Ketik **terima kasih** / **makasih** -> Bot merespon dengan sopan.
* Ketik **p** -> Bot mengingatkan untuk menyapa dan menampilkan panduan `!menu`.

---

## 🛠️ Cara Menambah Fitur Baru Sendiri

Buka file [index.js](file:///c:/Users/HP/Downloads/test%20bot/index.js), cari bagian `switch (command)`, lalu tambahkan:

```javascript
case 'perintahbaru':
    await reply('Teks balasan bot di sini');
    break;
```

---

## 📂 Struktur File

* [index.js](file:///c:/Users/HP/Downloads/test%20bot/index.js) : Kode logika utama bot (koneksi, listener pesan, stiker, perintah).
* [jalankan-bot.bat](file:///c:/Users/HP/Downloads/test%20bot/jalankan-bot.bat) : File cepat untuk menjalankan bot dengan sekali klik.
* [package.json](file:///c:/Users/HP/Downloads/test%20bot/package.json) : Konfigurasi modul dependensi.
* [.gitignore](file:///c:/Users/HP/Downloads/test%20bot/.gitignore) : Mencegah sesi login terunggah ke internet jika di-upload.
* `auth_info_baileys/` : Folder sesi login WhatsApp lokal.
