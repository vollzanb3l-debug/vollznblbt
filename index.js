const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    downloadMediaMessage
} = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const pino = require('pino');
const { Boom } = require('@hapi/boom');
const sharp = require('sharp');

async function startBot() {
    console.log('\n===========================================');
    console.log('🤖 MEMULAI WHATSAPP BOT...');
    console.log('===========================================\n');

    // 1. Simpan sesi login ke folder 'auth_info_baileys'
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    const { version, isLatest } = await fetchLatestBaileysVersion();

    console.log(`Menggunakan Baileys versi: ${version.join('.')}, Terbaru: ${isLatest}`);

    // 2. Inisialisasi koneksi socket WhatsApp
    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }), // Sembunyikan log teknis agar terminal bersih
        auth: state,
        printQRInTerminal: false
    });

    // 3. Simpan perubahan kredensial sesi
    sock.ev.on('creds.update', saveCreds);

    // 4. Pantau status koneksi
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('\n📲 SILAKAN SCAN QR CODE DI BAWAH DENGAN WHATSAPP:');
            console.log('Buka WhatsApp di HP > Menu Titik Tiga / Pengaturan > Perangkat Tertaut > Tautkan Perangkat\n');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'open') {
            console.log('\n✅ BERHASIL TERHUBUNG KE WHATSAPP!');
            console.log('Bot sekarang aktif dan siap menerima pesan.');
            console.log('Coba kirim chat "!ping" atau "!menu" untuk mencoba.\n');
        }

        if (connection === 'close') {
            const shouldReconnect = (lastDisconnect?.error instanceof Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('⚠️ Koneksi terputus karena:', lastDisconnect?.error?.message || lastDisconnect?.error);

            if (shouldReconnect) {
                console.log('🔄 Menyambungkan ulang ke server WhatsApp...');
                startBot();
            } else {
                console.log('❌ Anda telah keluar (Logout). Silakan hapus folder "auth_info_baileys" lalu scan ulang.');
            }
        }
    });

    // 5. Menangani Pesan Masuk
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            try {
                // Hindari pesan kosong atau pesan status/story
                if (!msg.message || msg.key.remoteJid === 'status@broadcast') continue;

                // Cek tipe pesan
                const messageType = Object.keys(msg.message)[0];
                let body = '';

                if (messageType === 'conversation') {
                    body = msg.message.conversation;
                } else if (messageType === 'extendedTextMessage') {
                    body = msg.message.extendedTextMessage.text;
                } else if (messageType === 'imageMessage') {
                    body = msg.message.imageMessage.caption || '';
                } else if (messageType === 'videoMessage') {
                    body = msg.message.videoMessage.caption || '';
                }

                const sender = msg.key.remoteJid;
                const pushName = msg.pushName || 'Teman';
                const cleanText = body ? body.trim() : '';
                const lowerText = cleanText.toLowerCase();

                // Fungsi pembantu untuk membalas pesan
                const reply = async (text) => {
                    await sock.sendMessage(sender, { text }, { quoted: msg });
                };

                // Deteksi apakah pesan ini mengandung gambar langsung ATAU mereply gambar
                const isImage = messageType === 'imageMessage';
                const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                const isQuotedImage = quotedMsg?.imageMessage;

                if (cleanText) {
                    console.log(`📩 Pesan masuk dari [${pushName}]: "${cleanText}"`);
                }

                // ==========================================
                // LOGIKA PERINTAH BOT DENGAN PREFIX (!)
                // ==========================================
                if (cleanText.startsWith('!')) {
                    const args = cleanText.slice(1).trim().split(/ +/);
                    const command = args.shift().toLowerCase();

                    switch (command) {
                        case 'ping':
                            await reply('🏓 *Pong!*\n\nBot WhatsApp aktif dan berjalan normal.');
                            break;

                        case 'menu':
                        case 'help': {
                            const menuText =
                                `Halo *${pushName}*! 👋
*Vollzanbel Bot* :

📌 *PERINTAH UTAMA:*
• *!ping* - Cek status keaktifan bot
• *!menu* - Menampilkan menu bantuan ini
• *!info* - Informasi bot & pengembang
• *!waktu* - Melihat waktu & tanggal hari ini
• *!echo <teks>* - Mengulang kembali teks Anda

🎨 *FITUR MEDIA:*
• *!stiker* atau *!s* - Ubah gambar jadi stiker WhatsApp
  _(Kirim gambar dengan caption !stiker atau balas gambar dengan !stiker)_

🎲 *FITUR INTERAKTIF (MUDAH):*
• *!dadu* - Mengocok dadu angka 1 s/d 6
• *!koin* - Lempar koin (Angka / Gambar)

💡 *RESPON OTOMATIS (Tanpa !):*
Coba sapa dengan kata *"halo"*, *"hai"*, *"terima kasih"*, atau *"assalamualaikum"*.`;

                            await reply(menuText);
                            break;
                        }

                        case 'info': {
                            const infoText =
                                `ℹ️ *INFORMASI BOT*

• *Nama Bot:* Vollzanbel
• *Tujuan:* Test bot 
• *Teknologi:* Node.js & Baileys Library
• *Status:* Berhasil Aktif ✅

Dibuat untuk mempermudah komunikasi dan otomatisasi pesan sederhana.`;
                            await reply(infoText);
                            break;
                        }

                        case 'waktu':
                        case 'jam': {
                            const sekarang = new Date();
                            const opsiTanggal = {
                                weekday: 'long',
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                                timeZone: 'Asia/Jakarta'
                            };
                            const opsiWaktu = {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                                timeZone: 'Asia/Jakarta'
                            };

                            const tanggalStr = sekarang.toLocaleDateString('id-ID', opsiTanggal);
                            const waktuStr = sekarang.toLocaleTimeString('id-ID', opsiWaktu);

                            await reply(`⏰ *WAKTU & TANGGAL (WIB)*\n\n📅 ${tanggalStr}\n🕒 Pukul ${waktuStr} WIB`);
                            break;
                        }

                        case 'echo': {
                            const echoPesan = args.join(' ');
                            if (!echoPesan) {
                                await reply('⚠️ Mohon sertakan pesan yang ingin diulang.\n*Contoh:* `!echo Selamat Pagi`');
                            } else {
                                await reply(`🗣️ *Pesan Anda:* ${echoPesan}`);
                            }
                            break;
                        }

                        // ==========================================
                        // FITUR BARU: PEMBUAT STIKER DARI GAMBAR
                        // ==========================================
                        case 'stiker':
                        case 'sticker':
                        case 's': {
                            if (!isImage && !isQuotedImage) {
                                await reply('⚠️ *Cara membuat stiker:*\nKirim gambar dengan caption *!stiker* atau balas (reply) foto yang sudah dikirim dengan ketik *!stiker*.');
                                break;
                            }

                            await reply('⏳ Sedang memproses stiker, tunggu sebentar...');

                            try {
                                // Tentukan pesan mana yang berisi gambar (langsung atau reply)
                                let targetMessage = msg;
                                if (isQuotedImage) {
                                    targetMessage = {
                                        key: {
                                            remoteJid: sender,
                                            id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                                            participant: msg.message.extendedTextMessage.contextInfo.participant
                                        },
                                        message: quotedMsg
                                    };
                                }

                                // Unduh media gambar dari server WhatsApp
                                const imageBuffer = await downloadMediaMessage(
                                    targetMessage,
                                    'buffer',
                                    {},
                                    {
                                        logger: pino({ level: 'silent' }),
                                        reuploadRequest: sock.updateMediaMessage
                                    }
                                );

                                // Konversi gambar menjadi format WebP 512x512 (standar stiker WhatsApp)
                                const stickerBuffer = await sharp(imageBuffer)
                                    .resize(512, 512, {
                                        fit: 'contain',
                                        background: { r: 0, g: 0, b: 0, alpha: 0 }
                                    })
                                    .webp({ quality: 80 })
                                    .toBuffer();

                                // Kirim stiker ke pengguna
                                await sock.sendMessage(sender, { sticker: stickerBuffer }, { quoted: msg });
                            } catch (errSticker) {
                                console.error('Gagal membuat stiker:', errSticker);
                                await reply('❌ Maaf, gagal mengubah gambar menjadi stiker. Coba gunakan gambar lain.');
                            }
                            break;
                        }

                        // ==========================================
                        // CONTOH FITUR SEDERHANA: DADU & KOIN
                        // ==========================================
                        case 'dadu': {
                            const angkaDadu = Math.floor(Math.random() * 6) + 1;
                            const ikonDadu = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][angkaDadu - 1];
                            await reply(`🎲 *HASIL LEMPAR DADU*\n\nAnda mendapatkan angka: *${angkaDadu}* ${ikonDadu}`);
                            break;
                        }

                        case 'koin': {
                            const sisi = Math.random() < 0.5 ? 'GAMBAR 🦅' : 'ANGKA 🪙';
                            await reply(`🪙 *HASIL LEMPAR KOIN*\n\nKoin menunjukkan: *${sisi}*`);
                            break;
                        }

                        default:
                            await reply(`❓ Perintah *!${command}* tidak dikenali.\nKetik *!menu* untuk melihat daftar perintah yang tersedia.`);
                            break;
                    }
                }
                // ==========================================
                // RESPON KATA KUNCI OTOMATIS (TANPA PREFIX !)
                // ==========================================
                else {
                    if (msg.key.fromMe) continue;

                    if (lowerText === 'halo' || lowerText === 'hai' || lowerText === 'hello') {
                        await reply(`Halo juga *${pushName}*! 👋 Ada yang bisa saya bantu? Ketik *!menu* untuk melihat fitur bot.`);
                    } else if (lowerText === 'assalamualaikum') {
                        await reply(`Waalaikumsalam Warahmatullahi Wabarakatuh, *${pushName}*! 🙏 Ada yang bisa saya bantu?`);
                    } else if (lowerText.includes('terima kasih') || lowerText.includes('makasih') || lowerText === 'thanks') {
                        await reply(`Sama-sama *${pushName}*! Senang bisa membantu Anda. 😊`);
                    } else if (lowerText === 'p' || lowerText === 'ping') {
                        await reply(`Ya, halo *${pushName}*! Silakan ketik *!menu* untuk opsi bantuan.`);
                    }
                }
            } catch (errLoop) {
                console.error('Error saat memproses pesan:', errLoop);
            }
        }
    });
}

// Jalankan Bot
startBot().catch((err) => console.error('Error saat menjalankan bot:', err));
