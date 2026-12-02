import { downloadContentFromMessage } from '@whiskeysockets/baileys';
import { createStickerFromBuffer } from '../../services/media.js';
import logger from '../../core/logger.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Mencari objek imageMessage dari pesan saat ini atau pesan yang dikutip (reply).
 */
function findImageMessage(ctx) {
  const msg = ctx.rawMessage?.message;
  if (!msg) return null;

  // 1. Pesan saat ini (caption pada gambar langsung)
  const directImage = msg.imageMessage ||
                      msg.viewOnceMessage?.message?.imageMessage ||
                      msg.viewOnceMessageV2?.message?.imageMessage ||
                      msg.ephemeralMessage?.message?.imageMessage;
  if (directImage) {
    return directImage;
  }

  // 2. Pesan yang dibalas/dikutip (reply)
  const quoted = msg.extendedTextMessage?.contextInfo?.quotedMessage ||
                 msg.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (quoted) {
    const quotedImage = quoted.imageMessage ||
                        quoted.viewOnceMessage?.message?.imageMessage ||
                        quoted.viewOnceMessageV2?.message?.imageMessage;
    if (quotedImage) {
      return quotedImage;
    }
  }

  return null;
}

export default {
  name: 'stiker',
  aliases: ['s', 'sticker'],
  category: 'media',
  description: 'Image to Sticker (dukung mode crop)',
  usage: '/stiker [crop]',
  cooldown: 5,
  execute: async (ctx) => {
    // 1. Temukan media gambar
    const imageMsg = findImageMessage(ctx);
    if (!imageMsg) {
      return await ctx.reply(
        `📸 *Gambar Tidak Ditemukan!*\n\n` +
        `Kirim gambar dengan caption \`/stiker\`, atau balas (reply) gambar dengan \`/stiker\`.\n\n` +
        `_Tips: Tambahkan argumen "crop" (contoh: \`/stiker crop\`) untuk memotong tengah jadi kotak penuh._`
      );
    }

    // 2. Validasi ukuran input sebelum download (jika metadata tersedia)
    if (imageMsg.fileLength && Number(imageMsg.fileLength) > MAX_IMAGE_BYTES) {
      return await ctx.reply('⚠️ Ukuran gambar terlalu besar (maksimal 10 MB). Silakan gunakan gambar yang lebih kecil.');
    }

    // 3. Tentukan mode (default: fit padding transparan, crop: potong tengah kotak)
    const isCrop = ctx.args.some((arg) => arg.toLowerCase() === 'crop');
    const mode = isCrop ? 'crop' : 'default';

    // 4. Unduh buffer gambar dari server WhatsApp
    let imageBuffer;
    try {
      const stream = await downloadContentFromMessage(imageMsg, 'image');
      const chunks = [];
      for await (const chunk of stream) {
        chunks.push(chunk);
      }
      imageBuffer = Buffer.concat(chunks);
    } catch (err) {
      logger.error('[Stiker] Gagal mengunduh media dari WhatsApp:', err.message);
      return await ctx.reply('❌ Gagal mengunduh gambar dari WhatsApp. Pastikan media masih dapat dibuka dan coba lagi.');
    }

    // Validasi ukuran buffer hasil unduh
    if (imageBuffer.length > MAX_IMAGE_BYTES) {
      return await ctx.reply('⚠️ Ukuran gambar melebihi batas 10 MB.');
    }

    // 5. Konversi gambar ke stiker WebP 512x512 via mediaService
    try {
      const result = await createStickerFromBuffer(imageBuffer, { mode });

      // 6. Kirim stiker melalui antrean rate-limiter
      await ctx.replyRaw({
        sticker: result.buffer
      });
    } catch (err) {
      logger.error('[Stiker] Gagal memproses stiker:', err.message);

      if (err.message === 'FFMPEG_NOT_FOUND') {
        return await ctx.reply(
          `⚠️ *ffmpeg Belum Terpasang!*\n\n` +
          `Fitur stiker membutuhkan pustaka ffmpeg.\n` +
          `Jika Anda menjalankan bot di Termux Android, jalankan perintah berikut di terminal:\n` +
          `\`pkg install ffmpeg -y\``
        );
      }

      if (err.message === 'TIMEOUT') {
        return await ctx.reply('⏱️ Pembuatan stiker memakan waktu terlalu lama (timeout 20 detik). Coba gunakan gambar lain.');
      }

      return await ctx.reply('❌ Terjadi kendala saat memproses gambar menjadi stiker. Silakan coba lagi.');
    }
  }
};
