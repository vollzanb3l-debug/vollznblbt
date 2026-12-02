import config from '../../../config/default.js';
import { fetchLyrics, cleanTitleForLyrics } from '../../services/lyrics.js';
import logger from '../../core/logger.js';

export default {
  name: 'lrc',
  aliases: ['lirik', 'lyric', 'lyrics'],
  category: 'media',
  description: 'Mencari lirik lagu dari database global',
  usage: '/lrc <judul lagu>',
  cooldown: 5,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const query = ctx.args.join(' ').trim();

    if (!query) {
      return await ctx.reply(
        `⚠️ Masukkan judul lagu yang ingin dicari liriknya!\n\n` +
        `Contoh:\n` +
        `• \`${prefix}lrc Separuh Aku NOAH\`\n` +
        `• \`${prefix}lrc Coldplay Yellow\``
      );
    }

    await ctx.reply(`🔍 Sedang mencari lirik untuk "*${query}*"...`);

    try {
      const data = await fetchLyrics(query);

      if (!data || (!data.plainLyrics && !data.syncedLyrics)) {
        return await ctx.reply(
          `❌ Maaf, lirik untuk lagu "*${query}*" tidak ditemukan di basis data.\n` +
          `Tips: Coba sertakan nama penyanyi/band agar pencarian lebih akurat (misal: \`${prefix}lrc ${query} [artis]\`).`
        );
      }

      const lyricsText = (data.plainLyrics || data.syncedLyrics).trim();

      let replyText = `🎵 *LIRIK LAGU*\n`;
      replyText += `📌 *Judul:* ${data.trackName}\n`;
      replyText += `🎤 *Artis:* ${data.artistName}\n`;
      if (data.albumName) {
        replyText += `💿 *Album:* ${data.albumName}\n`;
      }
      replyText += `──────────────────────\n\n`;
      replyText += lyricsText;

      await ctx.reply(replyText.trim());
    } catch (err) {
      logger.error('[Lirik] Terjadi kendala saat mencari lirik:', err.message);
      await ctx.reply(`❌ Gagal mengambil lirik: ${err.message}`);
    }
  }
};
