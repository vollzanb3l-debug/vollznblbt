import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import randomPicker from '../../services/randompick.js';
import logger from '../../core/logger.js';

export default {
  name: 'stikeracak',
  aliases: ['randomsticker', 'stikermeme'],
  category: 'meme',
  ownerOnly: true,
  hidden: true,
  description: 'Stiker meme acak',
  usage: '/stikeracak',
  cooldown: 3,
  execute: async (ctx) => {
    const stickersDir = path.resolve(process.cwd(), config.paths.assetsStickers);

    if (!fs.existsSync(stickersDir)) {
      return await ctx.reply('📂 Direktori aset stiker belum tersedia.');
    }

    let files;
    try {
      files = (await fs.promises.readdir(stickersDir)).filter((file) => file.toLowerCase().endsWith('.webp'));
    } catch (err) {
      logger.error('[StikerAcak] Gagal membaca direktori stiker:', err.message);
      return await ctx.reply('❌ Gagal mengakses folder stiker.');
    }

    if (files.length === 0) {
      return await ctx.reply(
        '📂 *Koleksi Stiker Masih Kosong!*\n\n' +
        'Silakan masukkan file stiker berformat `.webp` ke dalam folder:\n' +
        '`assets/stickers/`\n' +
        'Lalu coba panggil kembali perintah `/stikeracak`.'
      );
    }

    // Pilih stiker secara acak tanpa pengulangan berurutan
    const chosenFile = randomPicker.pick('stiker_acak', files);
    const filePath = path.join(stickersDir, chosenFile);

    try {
      const buffer = await fs.promises.readFile(filePath);
      await ctx.replyRaw({
        sticker: buffer
      });
    } catch (err) {
      logger.error(`[StikerAcak] Gagal membaca file stiker ${chosenFile}:`, err.message);
      await ctx.reply('❌ Gagal memuat file stiker yang dipilih.');
    }
  }
};
