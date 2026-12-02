import os from 'os';
import path from 'path';
import config from '../../../config/default.js';
import db from '../../services/db.js';
import loader from '../../core/loader.js';
import { formatUptime, getDirSize, formatBytes } from '../../utils/index.js';

export default {
  name: 'status',
  aliases: ['botstatus', 'stats'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Mengecek status lengkap uptime, memori, jumlah grup, dan ukuran database',
  usage: '/status',
  cooldown: 3,
  execute: async (ctx) => {
    const uptimeStr = formatUptime(process.uptime());

    // Memori proses Node.js
    const memUsage = process.memoryUsage();
    const heapUsed = formatBytes(memUsage.heapUsed);
    const heapTotal = formatBytes(memUsage.heapTotal);
    const rss = formatBytes(memUsage.rss);

    // Memori sistem OS
    const freeMem = formatBytes(os.freemem());
    const totalMem = formatBytes(os.totalmem());

    // Jumlah grup terdaftar
    const registeredGroups = Object.keys(db.get('groups', {})).length;

    // Jumlah perintah yang termuat
    const totalCommands = loader.commands.size;

    // Ukuran direktori data/
    const dataDir = path.resolve(process.cwd(), 'data');
    const dataSizeBytes = await getDirSize(dataDir);
    const dataSizeStr = formatBytes(dataSizeBytes);

    const text = `👑 *STATUS KESEHATAN SISTEM BOT*\n\n` +
      `⏱️ *Waktu Aktif (Uptime):* ${uptimeStr}\n` +
      `💾 *Penggunaan RAM Bot:* ${heapUsed} / ${heapTotal} (RSS: ${rss})\n` +
      `🖥️ *RAM Server/HP:* ${freeMem} bebas dari ${totalMem}\n` +
      `👥 *Grup Terdata di DB:* ${registeredGroups} grup\n` +
      `📌 *Total Command Aktif:* ${totalCommands} perintah\n` +
      `📁 *Ukuran Folder data/:* ${dataSizeStr}\n` +
      `⚙️ *Mode Dry-Run:* ${config.moderation?.dryRun ? 'AKTIF ⚠️' : 'NONAKTIF ✅'}\n\n` +
      `_Status sistem berjalan optimal._`;

    await ctx.reply(text);
  }
};
