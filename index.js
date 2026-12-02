// ==========================================
// Vollzanbel Bot - Entry Point
// ==========================================

import { loadEnv } from './src/utils/index.js';

// 1. Muat environment variables (.env)
loadEnv();

import config from './config/default.js';
import logger from './src/core/logger.js';
import db from './src/services/db.js';
import loader from './src/core/loader.js';
import { startBot } from './src/core/connection.js';
import { checkYtDlpStartup } from './src/services/ytdlp.js';

async function bootstrap() {
  logger.info(`=========================================`);
  logger.info(` Inisialisasi ${config.botName}...`);
  logger.info(`=========================================`);

  try {
    // 2. Inisialisasi Database JSON atomik
    await db.init();

    // 3. Muat seluruh commands dan features secara dinamis
    await loader.loadAll();

    // 4. Periksa ketersediaan alat eksternal yt-dlp
    await checkYtDlpStartup();

    // 5. Mulai koneksi WhatsApp Baileys
    await startBot();
  } catch (err) {
    logger.error('Kesalahan fatal saat startup bot:', err);
    process.exit(1);
  }
}

// Tangani signal interupsi sistem dengan rapi
process.on('SIGINT', () => {
  logger.info('Menerima sinyal SIGINT. Menghentikan bot secara aman...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Menerima sinyal SIGTERM. Menghentikan bot secara aman...');
  process.exit(0);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Rejection:', reason);
});

// Jalankan proses utama
bootstrap();
