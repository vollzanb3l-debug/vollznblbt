import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import { formatBytes } from '../../utils/index.js';
import logger from '../../core/logger.js';

export default {
  name: 'cleanup',
  aliases: ['bersihkan', 'cleantmp', 'clean'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Membersihkan berkas sementara di data/tmp/ dan mereset log sistem',
  usage: '/cleanup [ya]',
  cooldown: 5,
  execute: async (ctx) => {
    const confirmation = ctx.args[0]?.toLowerCase();

    // 1. Wajib konfirmasi jika argumen bukan 'ya'
    if (confirmation !== 'ya') {
      const text = `⚠️ *KONFIRMASI PEMBERSIHAN DATA SEMENTARA*\n\n` +
        `Tindakan ini akan:\n` +
        `1. Menghapus seluruh file sampah sementara di folder \`data/tmp/\`\n` +
        `2. Mereset riwayat log sistem di folder \`logs/\`\n\n` +
        `🔒 *Keamanan:* Folder \`assets/\` dan \`data/sessions/\` *DIJAMIN AMAN* dan tidak akan disentuh sama sekali.\n\n` +
        `Ketik: \`${config.prefix}cleanup ya\` untuk mengonfirmasi pembersihan.`;

      return await ctx.reply(text);
    }

    // 2. Eksekusi pembersihan
    const tmpDir = path.resolve(process.cwd(), config.paths.tmp);
    const logsDir = path.resolve(process.cwd(), config.paths.logs);

    let deletedFiles = 0;
    let freedBytes = 0;

    // A. Bersihkan data/tmp/ (jangan sentuh .gitkeep)
    if (fs.existsSync(tmpDir)) {
      try {
        const files = await fs.promises.readdir(tmpDir);
        for (const file of files) {
          if (file === '.gitkeep') continue;
          const fullPath = path.join(tmpDir, file);
          try {
            const stat = await fs.promises.stat(fullPath);
            freedBytes += stat.size;
            await fs.promises.unlink(fullPath);
            deletedFiles++;
          } catch {}
        }
      } catch (err) {
        logger.error('[Cleanup] Gagal membaca data/tmp:', err.message);
      }
    }

    // B. Reset logs/ (kosongkan combined.log, hapus log lama)
    if (fs.existsSync(logsDir)) {
      try {
        const logFiles = await fs.promises.readdir(logsDir);
        for (const file of logFiles) {
          if (file === '.gitkeep') continue;
          const fullPath = path.join(logsDir, file);
          try {
            const stat = await fs.promises.stat(fullPath);
            freedBytes += stat.size;
            // Kosongkan file combined.log
            if (file === 'combined.log') {
              await fs.promises.writeFile(fullPath, '', 'utf-8');
            } else {
              await fs.promises.unlink(fullPath);
            }
            deletedFiles++;
          } catch {}
        }
      } catch (err) {
        logger.error('[Cleanup] Gagal membersihkan logs:', err.message);
      }
    }

    const replyText = `🧹 *PEMBERSIHAN SELESAI!*\n\n` +
      `• *Berkas Sementara Dihapus:* ${deletedFiles} file\n` +
      `• *Ruang yang Dibebaskan:* ${formatBytes(freedBytes)}\n` +
      `• *Folder \`data/tmp/\`:* Bersih ✅\n` +
      `• *Berkas Log:* Direset ✅\n\n` +
      `_Folder \`assets/\` dan sesi login WhatsApp \`data/sessions/\` tetap utuh aman._`;

    await ctx.reply(replyText);
  }
};
