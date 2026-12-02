import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import { formatBytes } from '../../utils/index.js';
import logger from '../../core/logger.js';

const MAX_BACKUP_FILES = 5;

export default {
  name: 'backup',
  aliases: ['cadangan', 'backupdb'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Membuat cadangan database data/db.json ke data/backup/ (maksimal 5 terakhir)',
  usage: '/backup',
  cooldown: 5,
  execute: async (ctx) => {
    const dbPath = path.resolve(process.cwd(), config.paths.db);
    const backupDir = path.resolve(process.cwd(), config.paths.backup);

    if (!fs.existsSync(dbPath)) {
      return await ctx.reply('⚠️ Berkas database `data/db.json` belum ditemukan.');
    }

    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    // Format timestamp untuk penamaan file backup
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

    const backupFileName = `db_backup_${timestamp}.json`;
    const targetPath = path.join(backupDir, backupFileName);

    try {
      // 1. Salin file database ke folder backup
      await fs.promises.copyFile(dbPath, targetPath);
      const stat = await fs.promises.stat(targetPath);

      // 2. Rotasi cadangan: Simpan maksimal 5 file terakhir
      const allFiles = (await fs.promises.readdir(backupDir))
        .filter((f) => f.startsWith('db_backup_') && f.endsWith('.json'));

      // Dapatkan info waktu berkas
      const fileStats = [];
      for (const f of allFiles) {
        const p = path.join(backupDir, f);
        const s = await fs.promises.stat(p);
        fileStats.push({ name: f, path: p, mtime: s.mtimeMs });
      }

      // Urutkan dari yang paling lama ke paling baru
      fileStats.sort((a, b) => a.mtime - b.mtime);

      let deletedBackups = 0;
      while (fileStats.length > MAX_BACKUP_FILES) {
        const oldest = fileStats.shift();
        try {
          await fs.promises.unlink(oldest.path);
          deletedBackups++;
        } catch {}
      }

      const replyText = `💾 *CADANGAN DATABASE BERHASIL!*\n\n` +
        `• *Berkas Baru:* \`${backupFileName}\`\n` +
        `• *Ukuran Cadangan:* ${formatBytes(stat.size)}\n` +
        `• *Total Cadangan Tersimpan:* ${Math.min(fileStats.length + 1, MAX_BACKUP_FILES)} / ${MAX_BACKUP_FILES}\n` +
        (deletedBackups > 0 ? `• *Cadangan Lama Dihapus:* ${deletedBackups} berkas\n\n` : '\n') +
        `_Cadangan tersimpan aman di \`data/backup/\`._`;

      await ctx.reply(replyText);
    } catch (err) {
      logger.error('[Backup] Gagal membuat cadangan database:', err.message);
      await ctx.reply(`❌ Gagal mencadangkan database: ${err.message}`);
    }
  }
};
