import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import { findImageMessage, downloadImageBuffer } from './topdf.js';
import { removeBackground } from '../../services/bgremove.js';
import { createStickerFromBuffer } from '../../services/media.js';
import logger from '../../core/logger.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export default {
  name: 'remove',
  aliases: ['rmbg', 'hapusbg'],
  category: 'media',
  hidden: true, // Disembunyikan dari daftar /menu
  description: 'Hapus latar gambar (eksperimental)',
  usage: '/remove [hapus] [stiker]',
  cooldown: 10, // Cooldown 10 detik per pengguna
  execute: async (ctx) => {
    const prefix = config.prefix || '/';

    // 1. Temukan media gambar (caption atau reply)
    const imageMsg = findImageMessage(ctx);
    if (!imageMsg) {
      return await ctx.reply(
        `🧪 *HAPUS LATAR BELAKANG (EKSPERIMENTAL)*\n` +
        `_Fitur ini masih dalam tahap pengembangan & uji coba._\n\n` +
        `Kirim gambar dengan caption \`${prefix}remove\`, atau balas (reply) gambar dengan \`${prefix}remove\`.\n\n` +
        `*Kata Kunci Opsional:*\n` +
        `• *\`hapus\`* : Tanda goresan/lingkaran merah menandai area yang *DIBUANG* (default: menandai objek yang dipertahankan).\n` +
        `• *\`stiker\`* : Hasil otomatis dikirim juga sebagai stiker WebP transparan.\n\n` +
        `_Contoh:_\n` +
        `• \`${prefix}remove\`\n` +
        `• \`${prefix}remove stiker\`\n` +
        `• \`${prefix}remove hapus\``
      );
    }

    // 2. Validasi batas ukuran input gambar (maks 10 MB)
    if (imageMsg.fileLength && Number(imageMsg.fileLength) > MAX_IMAGE_BYTES) {
      return await ctx.reply('⚠️ Ukuran gambar terlalu besar (maksimal 10 MB).');
    }

    // Parsing argumen tambahan
    const argsLower = (ctx.args || []).map((a) => String(a).toLowerCase());
    const isHapus = argsLower.includes('hapus') || argsLower.includes('buang');
    const isSticker = argsLower.includes('stiker') || argsLower.includes('sticker') || argsLower.includes('s');

    await ctx.reply('⏳ Sedang memproses penghapusan latar belakang gambar...');

    let tmpDocPath = null;
    try {
      // 3. Unduh buffer gambar
      const imageBuffer = await downloadImageBuffer(imageMsg);
      if (!imageBuffer || imageBuffer.length === 0) {
        return await ctx.reply('⚠️ Gagal mengunduh gambar. Silakan coba kirim ulang gambar.');
      }

      if (imageBuffer.length > MAX_IMAGE_BYTES) {
        return await ctx.reply('⚠️ Ukuran berkas gambar melebihi batas maksimal 10 MB.');
      }

      // 4. Proses penghapusan latar belakang via bgremove service (OpenCV.js GrabCut)
      const { pngBuffer, note } = await removeBackground(imageBuffer, { isHapus });

      // Simpan sementara ke data/tmp/ untuk dikirim sebagai dokumen
      const tmpDir = path.resolve(process.cwd(), config.paths?.tmp || './data/tmp');
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }

      const rand = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      tmpDocPath = path.join(tmpDir, `rmbg_${rand}.png`);
      await fs.promises.writeFile(tmpDocPath, pngBuffer);

      const fileName = `no_bg_${Date.now()}.png`;

      // 5. Kirim hasil utama sebagai DOKUMEN PNG transparan agar transparansi tidak dikompresi WhatsApp
      await ctx.replyRaw({
        document: { stream: fs.createReadStream(tmpDocPath) },
        fileName,
        mimetype: 'image/png',
        caption: `✨ *Latar Belakang Dihapus (Eksperimental)*\nℹ️ _${note}_\n⚠️ _Catatan: Fitur ini masih dalam tahap eksperimental/pengembangan._`
      });

      // 6. Jika pengguna menyertakan kata 'stiker', kirim juga sebagai stiker WebP transparan
      if (isSticker) {
        try {
          const stickerRes = await createStickerFromBuffer(pngBuffer, { mode: 'default' });
          if (stickerRes && stickerRes.buffer) {
            await ctx.replyRaw({
              sticker: stickerRes.buffer
            });
          }
        } catch (stkErr) {
          logger.warn('[BgRemove] Gagal membuat stiker tambahan:', stkErr.message);
        }
      }
    } catch (err) {
      logger.error('[BgRemove] Kesalahan saat memproses gambar:', err.message);

      if (err.message.includes('BUSY')) {
        return await ctx.reply('⏳ Server sedang memproses gambar lain. Mohon tunggu antrean selesai sebentar.');
      }
      if (err.message.includes('TIMEOUT')) {
        return await ctx.reply('⚠️ Proses penghapusan latar belakang melebihi batas waktu 60 detik.');
      }
      if (err.message.includes('MODUL_WASM_UNAVAILABLE')) {
        return await ctx.reply('⚠️ Fitur hapus background belum siap (modul WASM tidak tersedia pada sistem).');
      }

      await ctx.reply(`❌ Gagal memproses gambar: ${err.message || 'Terjadi kesalahan sistem'}`);
    } finally {
      // Pembersihan wajib file sementara
      if (tmpDocPath && fs.existsSync(tmpDocPath)) {
        try {
          fs.unlinkSync(tmpDocPath);
        } catch {}
      }
    }
  }
};

