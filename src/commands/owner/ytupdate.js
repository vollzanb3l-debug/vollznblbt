import { updateYtDlp } from '../../services/ytdlp.js';
import logger from '../../core/logger.js';

export default {
  name: 'ytupdate',
  aliases: ['updateytdlp', 'ytup'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Memperbarui yt-dlp ke versi terbaru (pip install -U "yt-dlp[default]")',
  usage: '/ytupdate',
  cooldown: 10,
  execute: async (ctx) => {
    logger.info(`[ytupdate] Perintah update yt-dlp diterima dari Owner: ${ctx.sender}`);
    await ctx.reply('⏳ Sedang memeriksa dan memperbarui yt-dlp ke versi terbaru. Mohon tunggu...');

    try {
      const res = await updateYtDlp();

      let text = `📦 *PEMBARUAN YT-DLP SELESAI*\n\n`;
      text += `• *Versi Sebelumnya:* \`${res.oldVersion}\`\n`;
      text += `• *Versi Saat Ini:* \`${res.newVersion}\`\n\n`;

      if (res.oldVersion === res.newVersion) {
        text += `_yt-dlp sudah menggunakan versi paling mutakhir._`;
      } else {
        text += `_yt-dlp berhasil diperbarui ke rilis terbaru! ✅_`;
      }

      await ctx.reply(text);
    } catch (err) {
      logger.error('[ytupdate] Gagal memperbarui yt-dlp:', err.message);
      await ctx.reply(`❌ Gagal memperbarui yt-dlp:\n${err.message}\n\n_Pastikan python dan pip terpasang di Termux/server._`);
    }
  }
};
