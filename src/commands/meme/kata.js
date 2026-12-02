import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import randomPicker from '../../services/randompick.js';
import logger from '../../core/logger.js';

export default {
  name: 'kata',
  aliases: ['quotes', 'katakata'],
  category: 'meme',
  ownerOnly: true,
  hidden: true,
  description: 'Kata-kata acak/quotes gaul',
  usage: '/kata [santai|roast|random]',
  cooldown: 3,
  execute: async (ctx) => {
    const textDir = path.resolve(process.cwd(), config.paths.assetsText);

    // Kategori yang didukung
    const validCategories = ['santai', 'roast', 'random'];
    let chosenCategory = 'santai';

    if (ctx.args.length > 0) {
      const argCat = ctx.args[0].toLowerCase();
      if (validCategories.includes(argCat)) {
        chosenCategory = argCat;
      } else {
        return await ctx.reply(
          `🔍 Kategori *"${ctx.args[0]}"* tidak ditemukan.\n\n` +
          `Pilihan kategori yang tersedia:\n` +
          `• \`santai\`\n• \`roast\`\n• \`random\`\n\n` +
          `Contoh: \`/kata roast\``
        );
      }
    }

    const filePath = path.join(textDir, `${chosenCategory}.json`);

    if (!fs.existsSync(filePath)) {
      logger.warn(`[Kata] File kategori ${chosenCategory}.json belum ada.`);
      return await ctx.reply(`📂 Kategori *${chosenCategory}* belum memiliki koleksi kata-kata.`);
    }

    let items;
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      items = JSON.parse(raw);
    } catch (err) {
      logger.error(`[Kata] Gagal membaca atau mem-parse ${filePath}:`, err.message);
      return await ctx.reply('❌ Gagal memuat koleksi kata-kata.');
    }

    if (!Array.isArray(items) || items.length === 0) {
      return await ctx.reply(`📂 Koleksi kata-kata kategori *${chosenCategory}* masih kosong.`);
    }

    // Ambil kalimat secara acak menggunakan Shuffle Bag
    const kataPilihan = randomPicker.pick(`kata_${chosenCategory}`, items);

    // Kirim balasan dengan format kutipan
    await ctx.reply(`"${kataPilihan}"`);
  }
};
