import { downloadContentFromMessage } from '@whiskeysockets/baileys';
import { PDFDocument } from 'pdf-lib';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import pendingService from '../../services/pending.js';
import logger from '../../core/logger.js';

const MAX_IMAGES_LIMIT = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per gambar

/**
 * Mencari objek imageMessage dari pesan context (baik langsung maupun balasan/quoted).
 */
export function findImageMessage(ctx) {
  const msg = ctx.rawMessage?.message;
  if (!msg) return null;

  // 1. Pesan saat ini
  const direct = msg.imageMessage ||
                 msg.ephemeralMessage?.message?.imageMessage ||
                 msg.viewOnceMessage?.message?.imageMessage ||
                 msg.viewOnceMessageV2?.message?.imageMessage;
  if (direct) return direct;

  // 2. Pesan yang dikutip (reply)
  const quoted = msg.extendedTextMessage?.contextInfo?.quotedMessage ||
                 msg.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (quoted) {
    const quotedImg = quoted.imageMessage ||
                      quoted.viewOnceMessage?.message?.imageMessage ||
                      quoted.viewOnceMessageV2?.message?.imageMessage;
    if (quotedImg) return quotedImg;
  }

  return null;
}

/**
 * Mengunduh buffer gambar dari objek imageMessage Baileys.
 */
export async function downloadImageBuffer(imageMsg) {
  const stream = await downloadContentFromMessage(imageMsg, 'image');
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Mengonversi gambar mentah ke JPG standar menggunakan FFmpeg jika gagal di-embed langsung.
 */
async function normalizeImageToJpg(buf) {
  const tmpDir = path.resolve(process.cwd(), config.paths?.tmp || './data/tmp');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const rand = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inPath = path.join(tmpDir, `topdf_in_${rand}.tmp`);
  const outPath = path.join(tmpDir, `topdf_out_${rand}.jpg`);

  try {
    await fs.promises.writeFile(inPath, buf);
    await new Promise((resolve, reject) => {
      const proc = spawn(config.ffmpegPath || 'ffmpeg', [
        '-y', '-i', inPath, '-vframes', '1', outPath
      ]);
      proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error('FFMPEG_FAIL'))));
      proc.on('error', reject);
    });
    return await fs.promises.readFile(outPath);
  } finally {
    try { if (fs.existsSync(inPath)) await fs.promises.unlink(inPath); } catch {}
    try { if (fs.existsSync(outPath)) await fs.promises.unlink(outPath); } catch {}
  }
}

/**
 * Menggabungkan array buffer gambar ke dalam 1 dokumen PDF (PDFDocument).
 */
export async function convertImagesToPdf(imageBuffers) {
  const pdfDoc = await PDFDocument.create();

  for (const buf of imageBuffers) {
    let embedded = null;

    // Coba embed langsung sebagai JPG atau PNG
    try {
      embedded = await pdfDoc.embedJpg(buf);
    } catch {
      try {
        embedded = await pdfDoc.embedPng(buf);
      } catch {
        // Fallback konversi ke JPG standar via FFmpeg jika format berupa WebP / JFIF khusus
        try {
          const normJpg = await normalizeImageToJpg(buf);
          embedded = await pdfDoc.embedJpg(normJpg);
        } catch (normErr) {
          logger.warn('[ToPdf] Gagal normalisasi gambar ke JPG:', normErr.message);
        }
      }
    }

    if (embedded) {
      const page = pdfDoc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: embedded.width,
        height: embedded.height
      });
    }
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Menangani input pesan pengguna saat sesi /topdf interaktif aktif.
 * Dipanggil oleh hook router.js.
 */
export async function handleTopdfSessionInput(ctx, pending, input) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;
  const lower = String(input || '').toLowerCase().trim();

  // 1. Selesai: gabungkan seluruh gambar yang terkumpul
  if (lower === 'selesai') {
    if (!pending.images || pending.images.length === 0) {
      await ctx.reply('⚠️ Belum ada gambar yang dikirim. Kirim foto terlebih dahulu (maks 10 gambar) atau ketik *batal*.');
      return true;
    }

    pendingService.clear(chatId, senderId);
    await ctx.reply(`⏳ Sedang menggabungkan *${pending.images.length} gambar* ke dalam dokumen PDF...`);

    try {
      const pdfBuffer = await convertImagesToPdf(pending.images);
      const fileName = `dokumen_${Date.now()}.pdf`;

      await ctx.replyRaw({
        document: pdfBuffer,
        fileName,
        mimetype: 'application/pdf',
        caption: `📄 *Dokumen PDF Berhasil Dibuat!*\nJumlah halaman: ${pending.images.length}`
      });
    } catch (err) {
      logger.error('[ToPdf] Gagal membuat PDF:', err.message);
      await ctx.reply(`❌ Gagal membuat dokumen PDF: ${err.message}`);
    }
    return true;
  }

  // 2. Jika pesan saat ini adalah gambar: tambahkan ke antrean sesi
  const imgMsg = findImageMessage(ctx);
  if (imgMsg) {
    if (pending.images.length >= MAX_IMAGES_LIMIT) {
      await ctx.reply(`⚠️ Batas maksimal *${MAX_IMAGES_LIMIT} gambar* sudah tercapai. Ketik *selesai* untuk membuat PDF.`);
      return true;
    }

    try {
      const buf = await downloadImageBuffer(imgMsg);
      pending.images.push(buf);
      const count = pending.images.length;

      // Jika mencapai batas 10 gambar, otomatis gabungkan
      if (count >= MAX_IMAGES_LIMIT) {
        pendingService.clear(chatId, senderId);
        await ctx.reply(`📸 Gambar ke-${MAX_IMAGES_LIMIT} diterima (batas maksimal tercapai). Sedang membuat PDF...`);

        const pdfBuffer = await convertImagesToPdf(pending.images);
        const fileName = `dokumen_${Date.now()}.pdf`;

        await ctx.replyRaw({
          document: pdfBuffer,
          fileName,
          mimetype: 'application/pdf',
          caption: `📄 *Dokumen PDF Berhasil Dibuat!*\nJumlah halaman: ${MAX_IMAGES_LIMIT}`
        });
        return true;
      }

      await ctx.reply(`📸 Gambar ke-*${count}/${MAX_IMAGES_LIMIT}* diterima.\nKirim foto berikutnya atau ketik *selesai* jika sudah cukup.`);
      return true;
    } catch (err) {
      logger.error('[ToPdf] Gagal mengunduh gambar dalam sesi:', err.message);
      await ctx.reply('⚠️ Gagal memproses gambar tersebut. Coba kirim ulang gambar lain.');
      return true;
    }
  }

  return false;
}

export default {
  name: 'pdf',
  aliases: ['topdf', 'imgtopdf', 'img2pdf'],
  category: 'media',
  description: 'Konversi gambar (JPG/PNG) ke dokumen PDF (maks 10 foto)',
  usage: '/pdf [atau kirim gambar dengan caption /pdf]',
  cooldown: 5,
  execute: async (ctx) => {
    const chatId = ctx.chatId || ctx.remoteJid;
    const senderId = ctx.sender;

    // KASUS 1: Perintah dikirim bersama gambar (caption) atau mereply gambar langsung
    const imageMsg = findImageMessage(ctx);
    if (imageMsg) {
      await ctx.reply('⏳ Sedang mengonversi gambar ke dokumen PDF...');
      try {
        const buf = await downloadImageBuffer(imageMsg);
        const pdfBuffer = await convertImagesToPdf([buf]);
        const fileName = `dokumen_${Date.now()}.pdf`;

        await ctx.replyRaw({
          document: pdfBuffer,
          fileName,
          mimetype: 'application/pdf',
          caption: '📄 *Dokumen PDF Berhasil Dibuat!* (1 halaman)'
        });
      } catch (err) {
        logger.error('[ToPdf] Gagal membuat PDF instan:', err.message);
        await ctx.reply(`❌ Gagal mengonversi gambar ke PDF: ${err.message}`);
      }
      return;
    }

    // KASUS 2: Perintah tanpa gambar -> Aktifkan sesi interaktif kumpul gambar
    pendingService.set(
      chatId,
      senderId,
      {
        type: 'topdf',
        stage: 'collect_images',
        images: [],
        onExpire: async () => {
          try {
            await ctx.reply('⚠️ Sesi pembuatan PDF telah berakhir (kedaluwarsa 3 menit).');
          } catch {}
        }
      },
      3 * 60 * 1000 // TTL 3 menit
    );

    const helpText =
      `📄 *SESI GAMBAR KE PDF DIAKTIFKAN*\n\n` +
      `Kirimkan 1 hingga ${MAX_IMAGES_LIMIT} gambar yang ingin digabungkan ke dalam 1 dokumen PDF:\n` +
      `• Kirim foto satu per satu (saat ini: 0/${MAX_IMAGES_LIMIT})\n` +
      `• Ketik *selesai* jika semua gambar sudah dikirim\n` +
      `• Ketik *batal* untuk membatalkan sesi\n\n` +
      `_Tips: Anda juga bisa langsung kirim foto dengan caption \`/pdf\` untuk konversi instan 1 foto._`;

    await ctx.reply(helpText);
  }
};
