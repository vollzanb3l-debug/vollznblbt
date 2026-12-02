import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import logger from '../../core/logger.js';

export default {
  name: 'supp',
  aliases: ['support', 'donasi', 'donate'],
  category: 'general',
  hidden: true,
  description: 'Support bot developer via QRIS (Rp 2.000)',
  usage: '/supp',
  cooldown: 5,
  execute: async (ctx) => {
    const imagesDir = path.resolve(process.cwd(), config.paths.assetsImages || './assets/images');
    const qrisPath = path.join(imagesDir, 'qris_2000.jpg');

    const caption =
      `thankyouuuu dukunganya semoga sehat selalu & lancar terus🙏😅,btw buat yang mau request fitur atau mau tanya-tanya bisa chat no dibawah ya :)\n` +
      `*WA :* 0895411189043\n` +
      '💳 SUPPORT ALL WALLET & M-BANKING\n' +
      '*(DANA, GOPAY, OVO, SHOPEE PAY, DLL)*';

    if (fs.existsSync(qrisPath)) {
      try {
        const imageBuffer = await fs.promises.readFile(qrisPath);
        await ctx.replyRaw({
          image: imageBuffer,
          caption: caption
        });
        return;
      } catch (err) {
        logger.error('[Supp] Gagal membaca berkas QRIS:', err.message);
      }
    }

    // Fallback jika berkas gambar tidak ditemukan
    await ctx.reply(caption);
  }
};
