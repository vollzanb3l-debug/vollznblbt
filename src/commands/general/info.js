import os from 'os';
import config from '../../../config/default.js';
import loader from '../../core/loader.js';
import { formatUptime } from '../../utils/index.js';

export default {
  name: 'info',
  aliases: ['botinfo', 'about'],
  category: 'general',
  description: 'Info bot Vollzanbel',
  usage: '/info',
  cooldown: 5,
  execute: async (ctx) => {
    const memUsage = process.memoryUsage();
    const heapUsedMb = (memUsage.heapUsed / 1024 / 1024).toFixed(1);
    const rssMb = (memUsage.rss / 1024 / 1024).toFixed(1);
    const uptimeStr = formatUptime(process.uptime());

    const isTermux = Boolean(process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux'));

    const text = `🤖 *INFORMASI BOT ${config.botName.toUpperCase()}*\n\n` +
      `• *Versi Bot:* 1.0.0 (Fase 1)\n` +
      `• *Node.js:* ${process.version}\n` +
      `• *Platform:* ${os.platform()} (${isTermux ? 'Termux Android' : os.type()})\n` +
      `• *Penggunaan RAM:* ${heapUsedMb} MB (Heap) / ${rssMb} MB (RSS)\n` +
      `• *Waktu Aktif:* ${uptimeStr}\n` +
      `• *Perintah Terdaftar:* ${loader.commands.size} perintah\n` +
      `• *Antrean Rate-Limit:* Aktif (1-3 dtk anti-banned)\n\n` +
      `_Dibangun dengan efisiensi tinggi dan kompatibilitas 100% Termux._`;

    await ctx.reply(text);
  }
};
