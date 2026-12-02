import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import db from '../../services/db.js';
import pendingService from '../../services/pending.js';
import {
  findValidPlayCandidates,
  acquireDownloadLock,
  releaseDownloadLock,
  executeDownload,
  cleanupTmpFile,
  checkDiskSpace,
  probeMediaFile,
  isFfmpegAvailable,
  transcodeToH264
} from '../../services/ytdlp.js';
import { convertToVoiceNote } from '../../services/media.js';
import logger from '../../core/logger.js';

/**
 * Memutar / mengunduh kandidat video atau audio voice note sesuai indeks kandidat.
 * Mendukung navigasi otomatis jika pengguna membalas 'lagi' / 'next'.
 */
export async function executePlayCandidate(ctx, pendingData) {
  const prefix = config.prefix || '/';
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;
  const { candidates, currentIndex, targetType, query } = pendingData;

  if (!candidates || candidates.length === 0 || currentIndex >= candidates.length) {
    pendingService.clear(chatId, senderId);
    return await ctx.reply(
      `ℹ️ Sudah tidak ada kandidat video lain untuk "*${query}*".\n` +
      `Coba cari judul lain dengan perintah \`${prefix}cari <judul>\`.`
    );
  }

  const selected = candidates[currentIndex];

  // 1. Cek antrean unduhan (hanya 1 unduhan bersamaan)
  if (!acquireDownloadLock()) {
    return await ctx.reply('⏳ Antrean unduhan penuh. Mohon tunggu proses sebelumnya selesai sebentar.');
  }

  // 2. Cek ruang penyimpanan disk (min 50 MB)
  const hasSpace = await checkDiskSpace(50 * 1024 * 1024);
  if (!hasSpace) {
    releaseDownloadLock();
    return await ctx.reply('⚠️ Memori disk server tidak mencukupi untuk memproses media.');
  }

  // Kirim thumbnail dan info kandidat teratas
  const infoText = `🎵 *${selected.title}*\n` +
    `👤 *Kanal:* ${selected.channel}\n` +
    `⏱️ *Durasi:* ${selected.durationString} (~${selected.estMB} MB)\n\n` +
    `⏳ Sedang mengunduh & memproses ${targetType === 'vn' ? 'Voice Note' : 'Video 360p'}...`;

  if (selected.thumbnail) {
    try {
      await ctx.replyRaw({
        image: { url: selected.thumbnail },
        caption: infoText
      });
    } catch {
      await ctx.reply(infoText);
    }
  } else {
    await ctx.reply(infoText);
  }

  let downloadedFilePath = null;
  let convertedFilePath = null;

  try {
    if (targetType === 'vn') {
      // Unduh audio asli tercepat
      const audioOption = {
        type: 'audio_raw',
        formatSelector: 'bestaudio/best',
        label: `Audio VN (${selected.title})`
      };

      downloadedFilePath = await executeDownload(selected.url, audioOption);

      // Konversi ke OGG Opus Voice Note (PTT)
      const tmpDir = path.resolve(process.cwd(), config.paths.tmp || './data/tmp');
      const rand = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      convertedFilePath = path.join(tmpDir, `vn_${rand}.ogg`);

      const vnKbps = config.play?.vnKbps || 64;
      await convertToVoiceNote(downloadedFilePath, convertedFilePath, vnKbps);

      const finalStat = fs.statSync(convertedFilePath);
      const maxFileBytes = (config.dl?.maxFileMB || 100) * 1024 * 1024;
      if (finalStat.size > maxFileBytes) {
        throw new Error('⚠️ Ukuran akhir Voice Note melebihi 100 MB.');
      }

      // Kirim sebagai PTT (Voice Note) via read stream
      const stream = fs.createReadStream(convertedFilePath);
      await ctx.replyRaw({
        audio: { stream },
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true
      });

      // Kirim petunjuk jika lagu/video salah
      await ctx.reply(
        `✅ Voice Note berhasil dikirim!\n\n` +
        `_Salah? Balas pesan ini dengan *lagi* untuk hasil berikutnya, atau ketik \`${prefix}cari ${query}\`._`
      );
    } else {
      // Target: Video 360p langsung (bukan dokumen)
      const video360Option = {
        type: 'video',
        formatSelector: 'bestvideo[height<=360][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=360]+bestaudio/best[height<=360]/best',
        label: `Video 360p (${selected.title})`
      };

      downloadedFilePath = await executeDownload(selected.url, video360Option);

      const probe = await probeMediaFile(downloadedFilePath);
      const isH264 = probe.videoCodec === 'h264' || probe.videoCodec === 'avc1';
      const isAudioOk = !probe.audioCodec || probe.audioCodec === 'none' || probe.audioCodec === 'aac' || probe.audioCodec === 'mp3';
      const isYuv420p = probe.pixFmt === 'yuv420p';
      const isCompatible = isH264 && isAudioOk && isYuv420p;

      let fileToSend = downloadedFilePath;

      if (!isCompatible) {
        // Coba transcode cepat jika tidak kompatibel
        const tmpDir = path.resolve(process.cwd(), config.paths.tmp || './data/tmp');
        const rand = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        convertedFilePath = path.join(tmpDir, `v360_trans_${rand}.mp4`);
        try {
          await transcodeToH264(downloadedFilePath, convertedFilePath);
          fileToSend = convertedFilePath;
        } catch {
          fileToSend = downloadedFilePath; // Kirim apa adanya jika gagal transcode
        }
      }

      const finalStat = fs.statSync(fileToSend);
      const maxFileBytes = (config.dl?.maxFileMB || 100) * 1024 * 1024;
      if (finalStat.size > maxFileBytes) {
        throw new Error('⚠️ Ukuran akhir video melebihi 100 MB.');
      }

      const stream = fs.createReadStream(fileToSend);
      await ctx.replyRaw({
        video: { stream },
        caption: `🎬 *${selected.title}*\n⏱️ ${selected.durationString} • 360p`,
        mimetype: 'video/mp4'
      });

      await ctx.reply(
        `✅ Video 360p berhasil dikirim!\n\n` +
        `_Salah? Balas pesan ini dengan *lagi* untuk hasil berikutnya, atau ketik \`${prefix}cari ${query}\`._`
      );
    }

    // Perbarui sesi pending agar bisa menerima perintah 'lagi' / 'next'
    pendingService.set(
      chatId,
      senderId,
      {
        type: 'play_candidate',
        candidates,
        currentIndex: currentIndex + 1,
        targetType,
        query,
        retryCount: (pendingData.retryCount || 0) + 1,
        onExpire: async () => {
          // diamkan saat kedaluwarsa
        }
      },
      2 * 60 * 1000
    );
  } catch (err) {
    logger.error(`[Play] Gagal memproses kandidat video/audio:`, err.message);
    await ctx.reply(`❌ ${err.message || 'Gagal memproses media.'}`);
  } finally {
    if (downloadedFilePath) cleanupTmpFile(downloadedFilePath);
    if (convertedFilePath) cleanupTmpFile(convertedFilePath);
    releaseDownloadLock();
  }
}

/**
 * Menangani balasan pengguna 'lagi' atau 'next' untuk sesi play.
 */
export async function handlePlayCandidateNext(ctx, pending) {
  if (pending.retryCount && pending.retryCount >= 4) {
    pendingService.clear(ctx.chatId || ctx.remoteJid, ctx.sender);
    return await ctx.reply(
      `ℹ️ Batas pengulangan kandidat telah tercapai (maksimal 4 kali).\n` +
      `Gunakan perintah \`${config.prefix || '/'}cari ${pending.query}\` untuk melihat daftar lengkap hasil lainnya.`
    );
  }
  await executePlayCandidate(ctx, pending);
}

// ----------------------------------------------------
// EXPORT COMMANDS: /play, /play3, /play4
// ----------------------------------------------------

export const playCommand = {
  name: 'play',
  aliases: [],
  category: 'media',
  description: 'Petunjuk putar lagu/video',
  usage: '/play',
  cooldown: 3,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    await ctx.reply(
      `Mohon masukkan format:\n` +
      `• \`${prefix}play3 <judul lagu>\` → untuk putar otomatis dalam bentuk *Voice Note* (Audio)\n` +
      `• \`${prefix}play4 <judul video>\` → untuk putar langsung dalam bentuk *Video 360p*\n\n` +
      `_Contoh: \`${prefix}play3 Separuh Aku NOAH\`_\n` +
      `_Atau gunakan \`${prefix}cari <judul>\` untuk melihat daftar pilihan._`
    );
  }
};

export const play3Command = {
  name: 'play3',
  aliases: [],
  category: 'media',
  description: 'Putar lagu sebagai voice note WhatsApp',
  usage: '/play3 <judul lagu>',
  cooldown: 5,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const query = ctx.args.join(' ').trim();

    if (!query) {
      return await ctx.reply(
        `Mohon masukkan judul lagu untuk diputar sebagai Voice Note!\n\n` +
        `Contoh: \`${prefix}play3 Separuh Aku NOAH\``
      );
    }

    if (ctx.isGroup && !ctx.isOwner) {
      if (!db.isFeatureEnabled(ctx.groupId, 'downloader')) {
        return await ctx.reply(
          '⛔ Fitur downloader belum aktif di grup ini.\n' +
          `Admin grup atau Owner dapat mengaktifkannya dengan: \`${prefix}fitur on downloader\``
        );
      }
    }

    await ctx.reply(`🔍 Sedang mencari "*${query}*" untuk Voice Note...`);

    const candidates = await findValidPlayCandidates(query, 'vn', 5);
    if (!candidates || candidates.length === 0) {
      return await ctx.reply(
        `❌ Tidak ditemukan video yang cocok atau ukurannya melebihi batas 100 MB.\n` +
        `Coba gunakan perintah \`${prefix}cari ${query}\` untuk memilih manual.`
      );
    }

    await executePlayCandidate(ctx, {
      candidates,
      currentIndex: 0,
      targetType: 'vn',
      query,
      retryCount: 0
    });
  }
};

export const play4Command = {
  name: 'play4',
  aliases: [],
  category: 'media',
  description: 'Putar video YouTube 360p langsung',
  usage: '/play4 <judul video>',
  cooldown: 5,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const query = ctx.args.join(' ').trim();

    if (!query) {
      return await ctx.reply(
        `Mohon masukkan judul video untuk diputar langsung (360p)!\n\n` +
        `Contoh: \`${prefix}play4 Separuh Aku NOAH\``
      );
    }

    if (ctx.isGroup && !ctx.isOwner) {
      if (!db.isFeatureEnabled(ctx.groupId, 'downloader')) {
        return await ctx.reply(
          '⛔ Fitur downloader belum aktif di grup ini.\n' +
          `Admin grup atau Owner dapat mengaktifkannya dengan: \`${prefix}fitur on downloader\``
        );
      }
    }

    await ctx.reply(`🔍 Sedang mencari "*${query}*" untuk Video 360p...`);

    const candidates = await findValidPlayCandidates(query, 'video360', 5);
    if (!candidates || candidates.length === 0) {
      return await ctx.reply(
        `❌ Tidak ditemukan video yang cocok atau ukurannya melebihi batas 100 MB.\n` +
        `Coba gunakan perintah \`${prefix}cari ${query}\` untuk memilih manual.`
      );
    }

    await executePlayCandidate(ctx, {
      candidates,
      currentIndex: 0,
      targetType: 'video360',
      query,
      retryCount: 0
    });
  }
};

export default playCommand;
