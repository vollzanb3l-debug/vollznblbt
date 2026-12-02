import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import randomPicker from '../../services/randompick.js';
import logger from '../../core/logger.js';

export default {
  name: 'meme',
  aliases: ['memes', 'lucu'],
  category: 'meme',
  ownerOnly: true,
  hidden: true,
  description: 'Meme acak (gambar/stiker + teks gaul)',
  usage: '/meme',
  cooldown: 4,
  execute: async (ctx) => {
    const stickersDir = path.resolve(process.cwd(), config.paths.assetsStickers);
    const textDir = path.resolve(process.cwd(), config.paths.assetsText);

    let hasSticker = false;
    let chosenStickerPath = null;

    if (fs.existsSync(stickersDir)) {
      try {
        const stickerFiles = (await fs.promises.readdir(stickersDir)).filter((f) =>
          f.toLowerCase().endsWith('.webp')
        );
        if (stickerFiles.length > 0) {
          const chosenFile = randomPicker.pick('meme_sticker_pool', stickerFiles);
          chosenStickerPath = path.join(stickersDir, chosenFile);
          hasSticker = true;
        }
      } catch (err) {
        logger.error('[Meme] Gagal membaca direktori stiker:', err.message);
      }
    }

    // Ambil kata acak dari kategori roast atau santai
    let chosenText = null;
    const catChoice = Math.random() > 0.5 ? 'roast' : 'santai';
    const textFilePath = path.join(textDir, `${catChoice}.json`);

    if (fs.existsSync(textFilePath)) {
      try {
        const raw = await fs.promises.readFile(textFilePath, 'utf-8');
        const items = JSON.parse(raw);
        if (Array.isArray(items) && items.length > 0) {
          chosenText = randomPicker.pick(`meme_text_${catChoice}`, items);
        }
      } catch (err) {
        logger.error(`[Meme] Gagal membaca teks ${catChoice}:`, err.message);
      }
    }

    if (!hasSticker && !chosenText) {
      return await ctx.reply(
        '📂 *Koleksi Meme Belum Tersedia!*\n\n' +
        'Silakan isi stiker di folder `assets/stickers/` atau teks di `assets/text/`.'
      );
    }

    // Jika stiker tersedia, kirim stiker
    if (hasSticker && chosenStickerPath) {
      try {
        const buffer = await fs.promises.readFile(chosenStickerPath);
        await ctx.replyRaw({
          sticker: buffer
        });
      } catch (err) {
        logger.error('[Meme] Gagal mengirim stiker meme:', err.message);
      }
    }

    // Jika teks tersedia, kirim teks
    if (chosenText) {
      await ctx.reply(`"${chosenText}"`);
    }
  }
};
