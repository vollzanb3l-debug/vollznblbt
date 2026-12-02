import { formatUptime } from '../../utils/index.js';

export default {
  name: 'ping',
  aliases: ['p', 'speed'],
  category: 'general',
  description: 'Cek speed respon bot / waktu aktif (uptime)',
  usage: '/ping',
  cooldown: 2,
  execute: async (ctx) => {
    const start = Date.now();
    const uptimeStr = formatUptime(process.uptime());

    // Hitung estimasi latency proses internal
    const latency = Date.now() - start;

    const replyText = `🏓 *Pong!*\n\n` +
      `• *Kecepatan Respon:* ~${latency} ms\n` +
      `• *Aktif Sejak (Uptime):* ${uptimeStr}\n` +
      `• *Status:* Normal & Siap Digunakan ✅`;

    await ctx.reply(replyText);
  }
};
