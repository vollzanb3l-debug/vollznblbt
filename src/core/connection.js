import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import path from 'path';
import fs from 'fs';
import config from '../../config/default.js';
import logger from './logger.js';
import { handleIncomingMessage } from './router.js';
import { startReminderScheduler, stopReminderScheduler } from '../services/reminder.js';
import { initPresenceSubscription } from '../services/presence.js';
import { normalizeJid } from '../utils/index.js';
import responder from '../features/moderation/responder.js';

let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;

/**
 * Memulai dan memelihara koneksi WhatsApp multi-device via Baileys.
 */
export async function startBot() {
  const sessionsDir = path.resolve(process.cwd(), config.paths.sessions);
  if (!fs.existsSync(sessionsDir)) {
    fs.mkdirSync(sessionsDir, { recursive: true });
  }

  const { state, saveCreds } = await useMultiFileAuthState(sessionsDir);
  const { version, isLatest } = await fetchLatestBaileysVersion();
  logger.info(`Menggunakan Baileys v${version.join('.')}, Status versi terbaru: ${isLatest}`);

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
    },
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    generateHighQualityLinkPreview: true,
    syncFullHistory: false
  });

  // Mode Pairing Code jika ada konfigurasi nomor bot dan sesi belum teregistrasi
  const botPhone = (process.env.BOT_PHONE_NUMBER || config.botPhoneNumber || '').replace(/[^0-9]/g, '');
  if (botPhone && !sock.authState.creds.registered) {
    logger.info(`Meminta Pairing Code untuk nomor: ${botPhone}...`);
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(botPhone);
        logger.info(`=========================================`);
        logger.info(` KODE PAIRING WHATSAPP: ${code}`);
        logger.info(` Masukkan kode di atas pada menu Perangkat Tertaut`);
        logger.info(`=========================================`);
      } catch (err) {
        logger.error('Gagal mendapatkan Pairing Code dari WhatsApp:', err.message);
      }
    }, 3000);
  }

  // Simpan pembaharuan kredensial sesi
  sock.ev.on('creds.update', saveCreds);

  // Monitor status koneksi WhatsApp
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    // Tampilkan QR Code di terminal jika belum login dan tidak memakai pairing code
    if (qr && !botPhone) {
      qrcode.generate(qr, { small: true });
      logger.info('Silakan scan QR Code di atas menggunakan WhatsApp Anda!');
    }

    if (connection === 'open') {
      reconnectAttempts = 0;
      logger.info(`=========================================`);
      logger.info(` [${config.botName}] Berhasil Terhubung ke WhatsApp!`);
      logger.info(` Prefix aktif: '${config.prefix}'`);
      logger.info(` Ketik '${config.prefix}menu' untuk melihat daftar perintah.`);
      logger.info(`=========================================`);

      // Mulai scheduler pengingat otomatis saat koneksi siap
      startReminderScheduler(sock);

      // Inisialisasi langganan presence owner (opsional eksperimental)
      initPresenceSubscription(sock);
    }

    if (connection === 'close') {
      // Hentikan scheduler pengingat saat koneksi putus
      stopReminderScheduler();

      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      logger.warn(`Koneksi terputus (Status code: ${statusCode}). Mencoba reconnect: ${shouldReconnect}`);

      if (shouldReconnect) {
        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttempts++;
          const waitMs = Math.min(reconnectAttempts * 2000, 15000);
          logger.info(`Menunggu ${waitMs / 1000} detik sebelum mencoba menghubungkan ulang (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`);
          setTimeout(() => {
            startBot();
          }, waitMs);
        } else {
          logger.error('Batas maksimal percobaan reconnect tercapai. Proses akan keluar.');
          process.exit(1);
        }
      } else {
        logger.error('Sesi Anda telah logout atau tidak valid. Hapus folder "data/sessions" lalu jalankan ulang bot.');
        process.exit(0);
      }
    }
  });

  // Handler pesan masuk
  sock.ev.on('messages.upsert', async (m) => {
    try {
      await handleIncomingMessage(sock, m);
    } catch (err) {
      logger.error('Error saat menangani messages.upsert:', err.message);
    }
  });

  // Listener event perubahan peserta grup (Fase 15: sambutan jadiadmin)
  sock.ev.on('group-participants.update', async (update) => {
    try {
      const { id: groupId, participants, action } = update;
      if (action === 'promote' && Array.isArray(participants)) {
        const botJid = normalizeJid(sock.user?.id || '');
        const isBotPromoted = participants.some((p) => normalizeJid(p) === botJid);
        if (isBotPromoted) {
          await responder.handleBotPromoted(sock, groupId);
        }
      }
    } catch (err) {
      logger.error('Error saat menangani group-participants.update:', err.message);
    }
  });

  return sock;
}

export default {
  startBot
};
