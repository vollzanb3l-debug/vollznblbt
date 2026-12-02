
import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import db from '../../services/db.js';
import pendingService from '../../services/pending.js';
import {
  validateUrl,
  fetchMediaInfo,
  buildDownloadOptions,
  checkDiskSpace,
  acquireDownloadLock,
  releaseDownloadLock,
  executeDownload,
  cleanupTmpFile,
  probeMediaFile,
  isFfmpegAvailable,
  transcodeToH264,
  acquireTranscodeLock,
  releaseTranscodeLock
} from '../../services/ytdlp.js';
import { fetchLyrics, embedLyricsToAudio } from '../../services/lyrics.js';
import logger from '../../core/logger.js';

/**
 * Format durasi detik ke format m:s
 */
function formatDuration(sec) {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${s}s`;
}

/**
 * Menghasilkan MIME type yang tepat dan aman sesuai ekstensi berkas.
 */
function getMimeType(ext) {
  const cleanExt = String(ext || '').toLowerCase().replace(/^\./, '');
  switch (cleanExt) {
    case 'mp4': return 'video/mp4';
    case 'm4a': return 'audio/mp4';
    case 'mp3': return 'audio/mpeg';
    case 'webm': return 'video/webm';
    case 'mkv': return 'video/x-matroska';
    case 'ogg': return 'audio/ogg';
    case 'opus': return 'audio/ogg; codecs=opus';
    case 'wav': return 'audio/wav';
    case 'flac': return 'audio/flac';
    default: return 'application/octet-stream';
  }
}


/**
 * Menghasilkan nama berkas yang aman (tanpa spasi/karakter khusus) agar tidak dicurigai berbahaya.
 */
function getSafeFileName(rawTitle, ext) {
  const cleanTitle = String(rawTitle || 'media')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'media';
  const cleanExt = String(ext || 'mp4').toLowerCase().replace(/^\./, '');
  return `${cleanTitle}.${cleanExt}`;
}

/**
 * Mengirim berkas sebagai dokumen WhatsApp dengan MIME type dan nama berkas yang aman menggunakan stream.
 */
async function sendAsDocument(ctx, fileBufferOrStream, filePath, title, forceMime = null, fileMB = null) {
  const ext = path.extname(filePath).slice(1) || 'mp4';
  const mimeType = forceMime || getMimeType(ext);
  const safeFileName = getSafeFileName(title, ext);

  logger.debug(
    `[Downloader] Kirim dokumen via stream: file=${safeFileName}, ext=${ext}, mime=${mimeType}, size=${fileMB}MB`
  );

  const docPayload = fs.existsSync(filePath)
    ? { stream: fs.createReadStream(filePath) }
    : fileBufferOrStream;

  await ctx.replyRaw({
    document: docPayload,
    fileName: safeFileName,
    mimetype: mimeType
  });
}

/**
 * Mengirim pesan menu Tahap 2: Pilihan Kualitas Video
 */
async function sendVideoQualityMenu(ctx, pending) {
  const durStr = formatDuration(pending.info?.duration);
  let text = `🎬 *PILIHAN KUALITAS VIDEO*\n`;
  text += `📌 *Judul:* ${pending.info?.title || 'Tanpa Judul'}\n`;
  if (durStr) text += `⏱️ *Durasi:* ${durStr} (Maks 60m)\n`;
  if (pending.note) text += `ℹ️ _${pending.note}_\n`;
  text += `\nPilih resolusi video yang kamu inginkan:\n`;

  pending.videoOptions.forEach((opt, idx) => {
    text += `*${idx + 1}.* ${opt.label}\n`;
  });

  if (pending.excludedVideoCount > 0) {
    text += `\nℹ️ _${pending.excludedVideoCount} pilihan resolusi (>100 MB) disembunyikan demi kestabilan server._\n`;
  }

  text += `\n👉 Balas dengan angka pilihan (*1* - *${pending.videoOptions.length}*), ketik *back* untuk kembali, atau *batal*.`;

  pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, {
    stage: 2,
    mediaType: 'video',
    currentOptions: pending.videoOptions,
    note: ''
  });

  await ctx.reply(text.trim());
}

/**
 * Mengirim pesan menu Tahap 2: Pilihan Format Audio
 */
async function sendAudioQualityMenu(ctx, pending) {
  const durStr = formatDuration(pending.info?.duration);
  let text = `🎵 *PILIHAN FORMAT AUDIO*\n`;
  text += `📌 *Judul:* ${pending.info?.title || 'Tanpa Judul'}\n`;
  if (durStr) text += `⏱️ *Durasi:* ${durStr} (Maks 60m)\n`;
  if (pending.note) text += `ℹ️ _${pending.note}_\n`;
  text += `\nPilih format audio:\n`;

  pending.audioOptions.forEach((opt, idx) => {
    text += `*${idx + 1}.* ${opt.label}\n`;
  });

  if (pending.excludedAudioCount > 0) {
    text += `\nℹ️ _${pending.excludedAudioCount} format audio (>100 MB) disembunyikan demi kestabilan server._\n`;
  }

  text += `\n*INFORMASI KUALITAS AUDIO*\n`;
  text += `• *Lossless (WAV/FLAC):* Audio murni persis sumber aslinya. Ukuran berkas paling besar, cocok bagi penikmat audio berkualitas tinggi atau kebutuhan editing.\n`;
  text += `• *Lossy (MP3/M4A/OPUS):* Audio dikompresi agar hemat ukuran file namun tetap mempertahankan kejernihan suara yang nyaman di telinga.\n`;

  text += `\n👉 Balas dengan angka pilihan (*1* - *${pending.audioOptions.length}*), ketik *back* untuk kembali, atau *batal*.`;

  pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, {
    stage: 2,
    mediaType: 'audio',
    currentOptions: pending.audioOptions,
    note: ''
  });

  await ctx.reply(text.trim());
}

/**
 * Mengirim pesan menu Tahap 3: Pilihan Bentuk Kirim (Video atau Dokumen)
 */
async function sendDeliveryMethodMenu(ctx, pending, selectedQuality) {
  const maxInlineMB = config.dl?.maxInlineMB || 16;
  const isOverInline = selectedQuality.estSizeMB > maxInlineMB;
  const isH264 = selectedQuality.tier === 1 || selectedQuality.tier === 2;
  const warnVideo = isOverInline || !isH264;

  let opt1Label = '1) 🎬 Video (langsung diputar di WhatsApp)';
  let opt2Label = '2) 📁 Dokumen (file asli)';

  if (warnVideo) {
    opt1Label += ' ⚠️ mungkin gagal / tidak bisa diputar';
    opt2Label += ' (disarankan)';
  } else {
    opt1Label += ' (disarankan)';
  }

  let text = `📦 *PILIH CARA PENGIRIMAN*\n`;
  text += `📌 *Kualitas:* ${selectedQuality.rawLabel || selectedQuality.label} (~${selectedQuality.estSizeMB} MB)\n\n`;
  text += `Kirim sebagai:\n`;
  text += `${opt1Label}\n`;
  text += `${opt2Label}\n\n`;
  text += `👉 Balas dengan angka *1* atau *2*, ketik *back* untuk kembali pilih kualitas, atau *batal*.`;

  const deliveryOptions = [
    { sendAs: 'video', label: 'Video langsung diputar' },
    { sendAs: 'dokumen', label: 'Dokumen file asli' }
  ];

  pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, {
    stage: 3,
    selectedQuality,
    currentOptions: deliveryOptions
  });

  await ctx.reply(text.trim());
}

/**
 * Mengirim pesan menu Tahap 3: Pilihan Bentuk Kirim Audio (Audio/VN atau Dokumen)
 */
async function sendAudioDeliveryMethodMenu(ctx, pending, selectedQuality) {
  const maxInlineMB = config.dl?.maxInlineMB || 16;
  const isOverInline = selectedQuality.estSizeMB > maxInlineMB;
  const isLossless = ['audio_wav', 'audio_flac'].includes(selectedQuality.type);
  const warnAudio = isOverInline || isLossless;

  let opt1Label = '1) 🎵 Audio / VN (langsung diputar di WhatsApp)';
  let opt2Label = '2) 📁 Dokumen (file musik asli + cover art & metadata utuh)';

  if (warnAudio) {
    opt1Label += ' ⚠️ disarankan dokumen (file >16 MB / lossless)';
    opt2Label += ' (disarankan)';
  } else {
    opt1Label += ' (disarankan)';
  }

  const rawQualityLabel = selectedQuality.rawLabel || selectedQuality.name || (selectedQuality.label ? selectedQuality.label.split('\n')[0] : 'Audio');
  let text = `📦 *PILIH CARA PENGIRIMAN AUDIO*\n`;
  text += `📌 *Format:* ${rawQualityLabel} (~${selectedQuality.estSizeMB} MB)\n\n`;
  text += `Kirim sebagai:\n`;
  text += `${opt1Label}\n`;
  text += `${opt2Label}\n\n`;
  text += `👉 Balas dengan angka *1* atau *2*, ketik *back* untuk kembali pilih format, atau *batal*.`;

  const deliveryOptions = [
    { sendAs: 'audio', label: 'Audio / VN langsung diputar' },
    { sendAs: 'dokumen', label: 'Dokumen file asli (cover art utuh)' }
  ];

  pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, {
    stage: 3,
    mediaType: 'audio',
    selectedQuality,
    currentOptions: deliveryOptions
  });

  await ctx.reply(text.trim());
}

/**
 * Menangani pemilihan format dan eksekusi pengunduhan media setelah pilihan akhir.
 */
async function executeSelectedDownload(ctx, pending, selectedOption) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;

  // Hapus pending sesi agar tidak dieksekusi berulang kali
  pendingService.clear(chatId, senderId);

  // 1. Cek antrean tunggal bersamaan (concurrency lock = 1)
  if (!acquireDownloadLock()) {
    return await ctx.reply('⏳ Antrean penuh. Mohon tunggu proses unduhan sebelumnya selesai.');
  }

  // 2. Periksa ruang penyimpanan disk sementara di data/tmp/ (min 50 MB)
  const hasSpace = await checkDiskSpace(50 * 1024 * 1024);
  if (!hasSpace) {
    releaseDownloadLock();
    return await ctx.reply('⚠️ Ruang penyimpanan sementara di server tidak mencukupi untuk mengunduh.');
  }

  // Peringatan jika estimasi ukuran file melebihi 100 MB
  if (selectedOption.estSizeMB > 100) {
    await ctx.reply('⚠️ Ukuran file melebihi 100 MB karena sistem terbatas mungkin akan menyebabkan error atau membebani server.');
  }

  const rawLabel = selectedOption.rawLabel || selectedOption.label;
  await ctx.reply(
    `⏳ Sedang mengunduh *${rawLabel}* (~${selectedOption.estSizeMB} MB)...\n` +
    `Mohon bersabar, berkas akan segera dikirim setelah selesai.`
  );

  let downloadedFilePath = null;

  try {
    // 3. Eksekusi pengunduhan
    downloadedFilePath = await executeDownload(pending.url, selectedOption, pending.videoId);

    if (!fs.existsSync(downloadedFilePath)) {
      throw new Error('Berkas hasil unduhan tidak ditemukan di penyimpanan server.');
    }

    const fileStats = fs.statSync(downloadedFilePath);
    if (fileStats.size === 0) {
      throw new Error('Berkas hasil unduhan kosong (0 bytes).');
    }

    const fileBytes = fileStats.size;
    const fileMB = Math.round((fileBytes / (1024 * 1024)) * 10) / 10;

    // 4. Validasi batas maksimal ukuran file
    const maxFileMB = config.dl?.maxFileMB || 300;
    if (fileMB > maxFileMB) {
      throw new Error(`Ukuran berkas (${fileMB} MB) melebihi batas maksimal sistem (${maxFileMB} MB).`);
    }

    // 4.5. Otomatis cari & sematkan lirik dari LRCLIB untuk format audio jika tersedia
    if (selectedOption.type && selectedOption.type.startsWith('audio')) {
      try {
        const lyricsData = await fetchLyrics(pending.title);
        if (lyricsData && (lyricsData.plainLyrics || lyricsData.syncedLyrics)) {
          const textToEmbed = lyricsData.plainLyrics || lyricsData.syncedLyrics;
          const ok = await embedLyricsToAudio(downloadedFilePath, textToEmbed);
          if (ok) {
            logger.info(`[Downloader] Lirik dari LRCLIB berhasil disematkan ke berkas: ${path.basename(downloadedFilePath)}`);
          }
        }
      } catch (lyrErr) {
        logger.debug('[Downloader] Skip penyematan lirik LRCLIB:', lyrErr.message);
      }
    }

    // 5. Pengiriman berkas
    if (selectedOption.type && selectedOption.type.startsWith('audio')) {
      const ext = path.extname(downloadedFilePath).slice(1) || 'mp3';
      const mimeType = getMimeType(ext);
      const safeName = getSafeFileName(pending.title, ext);

      // Peringatan jika ukuran riil melebihi 100 MB
      if (fileMB > 100) {
        await ctx.reply('⚠️ Ukuran file melebihi 100 MB karena sistem terbatas mungkin akan menyebabkan error atau membebani server.');
      }

      // Jika format lossless (WAV/FLAC), atau ukuran > 16 MB, atau opsi bertipe dokumen: kirim sebagai dokumen
      if (ext === 'wav' || ext === 'flac' || fileMB > 16 || selectedOption.sendAs === 'dokumen') {
        if (selectedOption.sendAs === 'audio' && (fileMB > 16 || ext === 'wav' || ext === 'flac')) {
          await ctx.reply('ℹ️ Audio otomatis dikirim sebagai dokumen berkas agar kualitas dan cover art utuh serta tidak gagal diputar di WhatsApp.');
        }
        await sendAsDocument(ctx, null, downloadedFilePath, pending.title, mimeType, fileMB);
      } else {
        const audioStream = fs.createReadStream(downloadedFilePath);
        await ctx.replyRaw({
          audio: { stream: audioStream },
          mimetype: mimeType,
          fileName: safeName
        });
      }
      cleanupTmpFile(downloadedFilePath);
      downloadedFilePath = null;
      logger.info(`[Downloader] Audio berhasil dikirim ke ${chatId}: ${rawLabel} (${fileMB} MB)`);
    } else {
      // Video:
      if (selectedOption.sendAs === 'dokumen') {
        // Pilihan "Dokumen" langsung dari menu: kirim langsung tanpa konfirmasi (Aturan 12)
        await sendAsDocument(ctx, null, downloadedFilePath, pending.title, 'video/mp4', fileMB);
        cleanupTmpFile(downloadedFilePath);
        downloadedFilePath = null;
        logger.info(`[Downloader] Dokumen video berhasil dikirim ke ${chatId}: ${rawLabel} (${fileMB} MB)`);
      } else {
        // Pilihan "Video (langsung diputar)": periksa dengan ffprobe (Aturan 5 & 6)
        const probe = await probeMediaFile(downloadedFilePath);
        logger.debug(`[Downloader] Hasil ffprobe untuk ${downloadedFilePath}: ${JSON.stringify(probe)}`);

        const isH264 = probe.videoCodec === 'h264' || probe.videoCodec === 'avc1';
        const isAudioOk = !probe.audioCodec || probe.audioCodec === 'none' || probe.audioCodec === 'aac' || probe.audioCodec === 'mp3';
        const isYuv420p = probe.pixFmt === 'yuv420p';
        const isCompatible = isH264 && isAudioOk && isYuv420p;

        if (isCompatible) {
          let sentAsVideo = false;
          try {
            const videoStream = fs.createReadStream(downloadedFilePath);
            await ctx.replyRaw({
              video: { stream: videoStream },
              caption: `🎬 *${pending.title}*\nFormat: ${rawLabel} (${fileMB} MB)`,
              mimetype: 'video/mp4'
            });
            sentAsVideo = true;
            cleanupTmpFile(downloadedFilePath);
            downloadedFilePath = null;
            logger.info(`[Downloader] Video langsung berhasil dikirim ke ${chatId}: ${rawLabel} (${fileMB} MB)`);
          } catch (errVideo) {
            logger.warn(`[Downloader] Pengiriman sebagai video langsung gagal (${errVideo.message}). Lanjut ke konfirmasi Y/N.`);
          }

          if (!sentAsVideo) {
            // Pengiriman video gagal: lanjut ke konfirmasi Y/N (Aturan 7)
            const fileToPass = downloadedFilePath;
            downloadedFilePath = null; // file dikelola sesi pending
            await promptVideoResolution(ctx, pending, fileToPass, probe, fileMB);
          }
        } else {
          // Bukan H.264 + AAC/MP3 atau pix_fmt bukan yuv420p: JANGAN kirim sebagai video. Lanjut ke konfirmasi Y/N (Aturan 6 & 7)
          logger.info(`[Downloader] Video tidak kompatibel (vcodec=${probe.videoCodec}, acodec=${probe.audioCodec}, pix_fmt=${probe.pixFmt}). Menuju alur konfirmasi Y/N.`);
          const fileToPass = downloadedFilePath;
          downloadedFilePath = null; // file dikelola sesi pending
          await promptVideoResolution(ctx, pending, fileToPass, probe, fileMB);
        }
      }
    }
  } catch (err) {
    logger.error(`[Downloader] Gagal memproses unduhan untuk ${pending.url}:`, err.message);
    if (err.message.includes('yt-dlp belum terpasang') || err.code === 'ENOENT') {
      await ctx.reply('⚠️ yt-dlp belum terpasang di server bot.');
    } else {
      await ctx.reply(`❌ Gagal mengunduh: ${err.message}`);
    }
  } finally {
    // 6. Bersihkan file sementara jika masih tersisa dan buka kunci antrean unduhan
    if (downloadedFilePath) {
      cleanupTmpFile(downloadedFilePath);
    }
    releaseDownloadLock();
  }
}

/**
 * Menanyakan konfirmasi Y/N ketika video tidak kompatibel atau gagal dikirim langsung.
 */
async function promptVideoResolution(ctx, pending, filePath, probe, fileMB) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;
  const duration = pending.duration || pending.info?.duration || probe.duration || 0;
  const maxTranscodeSec = config.dl?.transcode?.maxDurationSec || 180;
  const hasFfmpeg = await isFfmpegAvailable();

  const codecDisplay = (probe.pixFmt && probe.pixFmt !== 'yuv420p' && (probe.videoCodec === 'h264' || probe.videoCodec === 'avc1'))
    ? `${probe.videoCodec.toUpperCase()} (${probe.pixFmt})`
    : (probe.videoCodec && probe.videoCodec !== 'unknown' ? probe.videoCodec.toUpperCase() : 'tidak kompatibel');

  // 1. Jika durasi melebihi batas atau ffmpeg tidak ada -> konversi tidak mungkin (Aturan 11)
  if (duration > maxTranscodeSec) {
    logger.info(`[Downloader] Konversi tidak mungkin: durasi ${duration}s melebihi batas ${maxTranscodeSec}s`);
    pendingService.set(
      chatId,
      senderId,
      {
        stage: 'confirm_doc',
        filePath,
        title: pending.title,
        fileMB,
        onExpire: async () => {
          try {
            await ctx.reply('⚠️ Pengiriman dokumen dibatalkan karena tidak ada balasan (2 menit).');
          } catch { }
        }
      },
      2 * 60 * 1000
    );

    const durText = formatDuration(duration) || `${Math.ceil(duration)} detik`;
    return await ctx.reply(
      `⚠️ Video ini kemungkinan tidak bisa diputar langsung di HP (codec: ${codecDisplay}). ` +
      `Konversi tidak dapat dilakukan karena durasi (${durText}) melebihi batas maksimal (${maxTranscodeSec} detik).\n\n` +
      `Kirim sebagai dokumen saja? (Y/N)`
    );
  }

  if (!hasFfmpeg) {
    logger.info('[Downloader] Konversi tidak mungkin: ffmpeg tidak tersedia');
    pendingService.set(
      chatId,
      senderId,
      {
        stage: 'confirm_doc',
        filePath,
        title: pending.title,
        fileMB,
        onExpire: async () => {
          try {
            await ctx.reply('⚠️ Pengiriman dokumen dibatalkan karena tidak ada balasan (2 menit).');
          } catch { }
        }
      },
      2 * 60 * 1000
    );

    return await ctx.reply(
      `⚠️ Video ini kemungkinan tidak bisa diputar langsung di HP (codec: ${codecDisplay}), ` +
      `dan ffmpeg belum terpasang di server untuk konversi.\n\n` +
      `Kirim sebagai dokumen saja? (Y/N)`
    );
  }

  // 2. Konversi mungkin dilakukan -> tanyakan konversi MP4 H.264 (Aturan 7)
  pendingService.set(
    chatId,
    senderId,
    {
      stage: 'confirm_transcode',
      filePath,
      title: pending.title,
      fileMB,
      duration,
      onExpire: async () => {
        try {
          await ctx.reply('⚠️ Konversi dibatalkan karena tidak ada balasan (2 menit).');
        } catch { }
      }
    },
    2 * 60 * 1000
  );

  await ctx.reply(
    `⚠️ Video ini kemungkinan tidak bisa diputar langsung di HP (codec: ${codecDisplay}). ` +
    `Ubah ke format yang kompatibel (MP4 H.264)? Konversi butuh beberapa saat. ` +
    `Balas Y untuk ya, N untuk batal. Tidak dibalas = dibatalkan.`
  );
}

/**
 * Handler balasan Y/N dari pengguna untuk konversi H.264 atau pengiriman sebagai dokumen.
 */
export async function handleDlConfirmation(ctx, pending, isYes) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;

  try {
    if (pending.stage === 'confirm_transcode') {
      if (!isYes) {
        // Balas N atau tidak: batalkan, bersihkan file (Aturan 10)
        cleanupTmpFile(pending.filePath);
        pendingService.clear(chatId, senderId);
        return await ctx.reply('❌ Konversi dibatalkan.');
      }

      // Balas Y: konversi dengan ffmpeg (Aturan 9)
      await ctx.reply('⏳ Mengonversi...');

      if (!acquireTranscodeLock()) {
        return await ctx.reply('⏳ Proses konversi lain sedang berlangsung. Mohon tunggu sejenak lalu balas Y kembali.');
      }

      const ext = path.extname(pending.filePath) || '.mp4';
      const outputPath = pending.filePath.replace(ext, '') + '_transcode.mp4';
      let transcodeSuccess = false;

      try {
        await transcodeToH264(pending.filePath, outputPath);
        if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
          transcodeSuccess = true;
        }
      } catch (errTrans) {
        logger.error('[Downloader] Konversi transcode gagal:', errTrans.message);
      } finally {
        releaseTranscodeLock();
      }

      if (transcodeSuccess) {
        try {
          const transStream = fs.createReadStream(outputPath);
          const transStat = fs.statSync(outputPath);
          const transMB = Math.round((transStat.size / (1024 * 1024)) * 10) / 10;
          await ctx.replyRaw({
            video: { stream: transStream },
            caption: `🎬 *${pending.title}*\nFormat: MP4 H.264 (${transMB} MB)`,
            mimetype: 'video/mp4'
          });
          logger.info(`[Downloader] Video hasil konversi MP4 H.264 berhasil dikirim ke ${chatId}`);
        } catch (errSend) {
          logger.error('[Downloader] Gagal mengirim video hasil konversi:', errSend.message);
          await ctx.reply(`❌ Gagal mengirim video hasil konversi: ${errSend.message}`);
        } finally {
          cleanupTmpFile(outputPath);
          cleanupTmpFile(pending.filePath);
          pendingService.clear(chatId, senderId);
        }
        return;
      }

      // Konversi gagal: bersihkan output transcode, tawarkan kirim sebagai dokumen (Aturan 11)
      cleanupTmpFile(outputPath);
      logger.warn('[Downloader] Konversi gagal. Menawarkan pengiriman sebagai dokumen.');

      pendingService.update(
        chatId,
        senderId,
        {
          stage: 'confirm_doc',
          onExpire: async () => {
            try {
              await ctx.reply('⚠️ Pengiriman dokumen dibatalkan karena tidak ada balasan (2 menit).');
            } catch { }
          }
        },
        2 * 60 * 1000
      );

      await ctx.reply('⚠️ Konversi video gagal. Kirim sebagai dokumen saja? (Y/N)');
      return;
    }

    if (pending.stage === 'confirm_doc') {
      if (!isYes) {
        // Balas N atau tidak: batalkan, bersihkan file (Aturan 10)
        cleanupTmpFile(pending.filePath);
        pendingService.clear(chatId, senderId);
        return await ctx.reply('❌ Pengiriman dibatalkan.');
      }

      // Balas Y: kirim sebagai dokumen (Aturan 11)
      try {
        await sendAsDocument(ctx, null, pending.filePath, pending.title, 'video/mp4', pending.fileMB);
        logger.info(`[Downloader] Dokumen video alternatif berhasil dikirim ke ${chatId}`);
      } catch (errDoc) {
        logger.error('[Downloader] Gagal mengirim dokumen:', errDoc.message);
        await ctx.reply(`❌ Gagal mengirim dokumen: ${errDoc.message}`);
      } finally {
        cleanupTmpFile(pending.filePath);
        pendingService.clear(chatId, senderId);
      }
      return;
    }
  } catch (err) {
    logger.error('[Downloader] Kesalahan saat menangani konfirmasi Y/N:', err);
    cleanupTmpFile(pending.filePath);
    pendingService.clear(chatId, senderId);
    await ctx.reply(`❌ Terjadi kendala: ${err.message}`);
  }
}

/**
 * Handler eksternal yang dipanggil oleh hook router.js ketika pengguna membalas angka
 */
export async function handleDlChoice(ctx, pending, choiceNum) {
  try {
    // Tahap 1: Pilih jenis media (1: Video, 2: Audio)
    if (pending.stage === 1) {
      if (choiceNum === 1) {
        if (!pending.videoOptions || pending.videoOptions.length === 0) {
          return await ctx.reply('❌ Pilihan video tidak tersedia untuk media ini.');
        }
        await sendVideoQualityMenu(ctx, pending);
      } else if (choiceNum === 2) {
        if (!pending.audioOptions || pending.audioOptions.length === 0) {
          return await ctx.reply('❌ Pilihan audio tidak tersedia untuk media ini.');
        }
        await sendAudioQualityMenu(ctx, pending);
      } else {
        await ctx.reply('⚠️ Pilihan tidak valid. Balas dengan angka *1* (Video) atau *2* (Audio).');
      }
      return;
    }

    // Tahap 2: Pilih kualitas
    if (pending.stage === 2) {
      const selectedQuality = pending.currentOptions[choiceNum - 1];
      if (!selectedQuality) {
        return await ctx.reply(
          `⚠️ Pilihan tidak valid. Masukkan angka antara 1 sampai ${pending.currentOptions.length}.`
        );
      }

      if (pending.mediaType === 'video') {
        // Video: masuk ke Tahap 3 (Pilih cara pengiriman video)
        await sendDeliveryMethodMenu(ctx, pending, selectedQuality);
      } else {
        // Audio: masuk ke Tahap 3 (Pilih cara pengiriman audio: Audio/VN atau Dokumen)
        await sendAudioDeliveryMethodMenu(ctx, pending, selectedQuality);
      }
      return;
    }

    // Tahap 3: Pilih bentuk kirim (1: Langsung diputar, 2: Dokumen)
    if (pending.stage === 3) {
      const deliveryChoice = pending.currentOptions[choiceNum - 1];
      if (!deliveryChoice) {
        return await ctx.reply('⚠️ Pilihan tidak valid. Balas dengan angka *1* atau *2*.');
      }

      const finalOption = {
        ...pending.selectedQuality,
        sendAs: deliveryChoice.sendAs
      };

      await executeSelectedDownload(ctx, pending, finalOption);
    }
  } catch (err) {
    logger.error('[Downloader] Kesalahan saat menangani pilihan pengguna:', err);
    await ctx.reply(`❌ Terjadi kendala: ${err.message}`);
  }
}

/**
 * Handler balasan 'back' atau 'kembali' untuk menavigasi mundur antartahap pilihan unduhan
 */
export async function handleDlBack(ctx, pending) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;

  // Jika sedang di Tahap 3 (Pilih cara pengiriman video atau audio):
  // Kembali ke Tahap 2 (Pilih resolusi video atau format audio)
  if (pending.stage === 3) {
    if (pending.mediaType === 'audio') {
      await sendAudioQualityMenu(ctx, pending);
    } else {
      await sendVideoQualityMenu(ctx, pending);
    }
    return;
  }

  // Jika sedang di Tahap 2 (Pilih kualitas video atau audio):
  if (pending.stage === 2) {
    // Jika awalnya ada pilihan jenis media (Video dan Audio):
    if (pending.hasBothMedia) {
      const stage1Options = [
        { type: 'video', label: '🎬 Video' },
        { type: 'audio', label: '🎵 Audio' }
      ];

      pendingService.update(chatId, senderId, {
        stage: 1,
        currentOptions: stage1Options
      });

      const durStr = formatDuration(pending.info?.duration);
      const hostName = pending.url ? new URL(pending.url).hostname : 'media';
      let stage1Text = `📥 *PILIH JENIS MEDIA*\n`;
      stage1Text += `📌 *Judul:* ${pending.info?.title || pending.title || 'Tanpa Judul'}\n`;
      if (durStr) stage1Text += `⏱️ *Durasi:* ${durStr} (Maks 60m)\n`;
      stage1Text += `🌐 *Platform:* ${hostName}\n\n`;
      stage1Text += `Pilih jenis:\n`;
      stage1Text += `1) 🎬 Video\n`;
      stage1Text += `2) 🎵 Audio\n\n`;
      stage1Text += `👉 Balas dengan angka *1* atau *2* (atau ketik *batal*).`;

      await ctx.reply(stage1Text.trim());
      return;
    } else {
      // Jika sejak awal hanya ada 1 jenis media yang tersedia
      await ctx.reply('ℹ️ Kamu sudah berada di menu pilihan awal. Balas angka pilihan yang tersedia, atau ketik *batal*.');
      return;
    }
  }

  // Jika di Tahap 1
  if (pending.stage === 1) {
    await ctx.reply('ℹ️ Kamu sudah berada di menu pilihan awal. Balas angka *1* (Video), *2* (Audio), atau ketik *batal*.');
  }
}

export default {
  name: 'dl',
  aliases: ['download', 'ytdl', 'ttdl', 'igdl', 'fbdl'],
  category: 'media',
  description: 'Download video/audio (bisa shortcut, mis. /dl link 720 dokumen)',
  usage: '/dl <link> [shortcut: 720/flac/mp3/dokumen/media...]',
  cooldown: 30, // Cooldown per user 30 detik
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const chatId = ctx.chatId || ctx.remoteJid;
    const senderId = ctx.sender;

    // 1. Cek izin akses: default aktif untuk owner & chat pribadi.
    // Di grup wajib dinyalakan lewat /fitur on downloader (tunduk pada /global).
    if (ctx.isGroup && !ctx.isOwner) {
      if (!db.isFeatureEnabled(ctx.groupId, 'downloader')) {
        return await ctx.reply(
          '⛔ Fitur downloader belum aktif di grup ini.\n' +
          `Admin grup atau Owner dapat mengaktifkannya dengan mengetik:\n\`${prefix}fitur on downloader\``
        );
      }
    }

    const inputUrl = ctx.args[0];
    if (!inputUrl) {
      return await ctx.reply(
        `⚠️ Masukkan tautan (link) yang ingin diunduh!\n\n` +
        `Platform yang didukung: YouTube (termasuk Shorts), Facebook, Instagram, TikTok.\n` +
        `Contoh:\n` +
        `• \`${prefix}dl https://youtu.be/xxxxxx\`\n` +
        `• Shortcut Cepat: \`${prefix}dl https://youtu.be/xxxxxx 720 dokumen\`\n` +
        `• Shortcut Audio: \`${prefix}dl https://youtu.be/xxxxxx flac dokumen\``
      );
    }

    // 2. Validasi URL (HTTPS, Host Allowlist, Anti-SSRF, Tolak playlist/live/channel)
    const val = validateUrl(inputUrl);
    if (!val.valid) {
      return await ctx.reply(`⛔ ${val.reason}`);
    }

    const tokens = ctx.args.slice(1);
    await startDownloadWorkflow(ctx, val.cleanUrl, tokens);
  }
};

/**
 * Memulai alur pilihan download (Video/Audio, Kualitas, Format, VN vs Dokumen).
 * Mendukung shortcut bebas (mis. /dl link 720 dokumen, /dl link flac dokumen, /dl link 2 1 1).
 *
 * @param {object} ctx
 * @param {string} cleanUrl
 * @param {Array<string>} tokens
 */
export async function startDownloadWorkflow(ctx, cleanUrl, tokens = []) {
  const prefix = config.prefix || '/';
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;

  // 1. Langsung balas status (reply ke pesan pengguna)
  await ctx.reply('⏳ Memproses link, sekitar 10-20 detik...');

  // 2. Jalankan pengambilan info di latar belakang (async non-blocking) dengan batas waktu 60 detik
  (async () => {
    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT_60S')), 60000)
      );

      const info = await Promise.race([
        fetchMediaInfo(cleanUrl),
        timeoutPromise
      ]);

      // Validasi batas maksimal durasi jika dikonfigurasi > 0 (Fase 17: config.dl.maxDurationMin = 0 tak terbatas)
      const maxDurationMin = config.dl?.maxDurationMin || 0;
      if (maxDurationMin > 0) {
        const maxDurationSec = maxDurationMin * 60;
        if ((info.duration || 0) > maxDurationSec) {
          return await ctx.reply(
            `⚠️ Durasi video/audio melebihi batas maksimal (${maxDurationMin} menit). Batasan ini untuk menjaga stabilitas bot, memori, dan server agar tidak crash.`
          );
        }
      }

      // Susun pilihan video dan audio (Opsi B: Smart Filter <= 100 MB)
      const mediaOpts = buildDownloadOptions(info);

      if (!mediaOpts.hasVideo && !mediaOpts.hasAudio) {
        return await ctx.reply(
          '⚠️ Tidak dapat diproses: Seluruh pilihan resolusi video dan format audio melebihi batas maksimal server (100 MB) demi menjaga memori dan stabilitas sistem agar tidak crash.'
        );
      }

      const onExpireHandler = async () => {
        try {
          await ctx.reply(
            `⚠️ Sesi pilihan unduhan untuk "${info.title || 'media'}" telah kedaluwarsa (2 menit).\n` +
            `Silakan kirim kembali perintah \`${prefix}dl <link>\`.`
          );
        } catch (e) {
          logger.debug('[Downloader] Gagal mengirim pesan kedaluwarsa:', e.message);
        }
      };

      const durStr = formatDuration(info.duration);
      const hostName = new URL(cleanUrl).hostname;

      // ====================================================
      // PARSER SHORTCUT /dl (Fase 17 Bagian D)
      // ====================================================
      if (tokens && tokens.length > 0) {
        const cleanTokens = tokens.map((t) => String(t).trim().toLowerCase());
        const isAllDigits = cleanTokens.every((t) => /^[1-9]$/.test(t));

        // Format Angka Lama (misal: /dl <link> 2 1 1)
        if (isAllDigits) {
          const numStage1 = parseInt(cleanTokens[0], 10); // 1: video, 2: audio
          const numStage2 = cleanTokens[1] ? parseInt(cleanTokens[1], 10) : null;
          const numStage3 = cleanTokens[2] ? parseInt(cleanTokens[2], 10) : null;

          if (numStage1 === 1 && mediaOpts.hasVideo) {
            // Video
            if (numStage2 && numStage2 >= 1 && numStage2 <= mediaOpts.videoOptions.length) {
              const selQuality = mediaOpts.videoOptions[numStage2 - 1];
              if (numStage3 === 1 || numStage3 === 2) {
                const sendAs = numStage3 === 2 ? 'dokumen' : 'video';
                return await executeSelectedDownload(ctx, { url: cleanUrl, title: info.title || 'Media', duration: info.duration || 0 }, {
                  ...selQuality,
                  sendAs
                });
              }
            }
          } else if (numStage1 === 2 && mediaOpts.hasAudio) {
            // Audio
            if (numStage2 && numStage2 >= 1 && numStage2 <= mediaOpts.audioOptions.length) {
              const selQuality = mediaOpts.audioOptions[numStage2 - 1];
              if (numStage3 === 1 || numStage3 === 2) {
                const sendAs = numStage3 === 2 ? 'dokumen' : 'audio';
                return await executeSelectedDownload(ctx, { url: cleanUrl, title: info.title || 'Media', duration: info.duration || 0 }, {
                  ...selQuality,
                  sendAs
                });
              }
            }
          }
        }

        // Format Kata Kunci Bebas (Resolusi, Format Audio, Bentuk Kirim)
        let resolvedMediaType = null;
        let requestedResolution = null;
        let requestedAudioFormat = null;
        let requestedSendAs = null;
        let flacNotice = false;
        let unmatchedTokens = [];

        for (const token of cleanTokens) {
          // Jenis media
          if (token === 'video') {
            resolvedMediaType = 'video';
            continue;
          }
          if (token === 'audio') {
            resolvedMediaType = 'audio';
            continue;
          }

          // Resolusi video
          const resMatch = token.match(/^(\d{3,4})p?$/);
          if (resMatch && ['144', '240', '360', '480', '720', '1080'].includes(resMatch[1])) {
            resolvedMediaType = 'video';
            requestedResolution = parseInt(resMatch[1], 10);
            continue;
          }
          if (token === 'terbaik' || token === 'best' || token === 'max') {
            resolvedMediaType = 'video';
            requestedResolution = 'terbaik';
            continue;
          }
          if (token === 'terendah' || token === 'lowest' || token === 'min') {
            resolvedMediaType = 'video';
            requestedResolution = 'terendah';
            continue;
          }

          // Format audio
          if (token === 'flac') {
            resolvedMediaType = 'audio';
            requestedAudioFormat = 'audio_flac';
            requestedSendAs = 'dokumen'; // FLAC wajib dokumen
            flacNotice = true;
            continue;
          }
          if (token === 'mp3') {
            resolvedMediaType = 'audio';
            requestedAudioFormat = 'audio_mp3_128'; // Default 128k
            continue;
          }
          if (token === 'm4a' || token === 'asli' || token === 'aac') {
            resolvedMediaType = 'audio';
            requestedAudioFormat = 'audio_m4a';
            continue;
          }
          if (token === 'opus' || token === 'vn') {
            resolvedMediaType = 'audio';
            requestedAudioFormat = 'audio_opus';
            if (token === 'vn') requestedSendAs = 'audio';
            continue;
          }
          if (token === 'wav') {
            resolvedMediaType = 'audio';
            requestedAudioFormat = 'audio_wav';
            requestedSendAs = 'dokumen';
            continue;
          }

          // Bentuk kirim
          if (token === 'dokumen' || token === 'doc' || token === 'file') {
            requestedSendAs = 'dokumen';
            continue;
          }
          if (token === 'media' || token === 'langsung') {
            requestedSendAs = 'media';
            continue;
          }

          unmatchedTokens.push(token);
        }

        // Default media type jika belum ditentukan
        if (!resolvedMediaType) {
          if (requestedResolution) resolvedMediaType = 'video';
          else if (requestedAudioFormat) resolvedMediaType = 'audio';
        }

        // 1. Eksekusi shortcut VIDEO
        if (resolvedMediaType === 'video' && mediaOpts.hasVideo) {
          let chosenVideo = null;
          let noteAdjustment = '';

          if (requestedResolution === 'terbaik') {
            chosenVideo = mediaOpts.videoOptions[mediaOpts.videoOptions.length - 1];
          } else if (requestedResolution === 'terendah') {
            chosenVideo = mediaOpts.videoOptions[0];
          } else if (typeof requestedResolution === 'number') {
            // Cari resolusi persis atau yang terdekat di bawahnya
            const exact = mediaOpts.videoOptions.find((v) => v.displayHeight === requestedResolution);
            if (exact) {
              chosenVideo = exact;
            } else {
              const lowerOptions = mediaOpts.videoOptions.filter((v) => v.displayHeight < requestedResolution);
              if (lowerOptions.length > 0) {
                chosenVideo = lowerOptions[lowerOptions.length - 1];
                noteAdjustment = `ℹ️ Resolusi ${requestedResolution}p tidak tersedia, dialihkan ke ${chosenVideo.displayHeight}p terdekat.`;
              } else {
                chosenVideo = mediaOpts.videoOptions[0];
                noteAdjustment = `ℹ️ Resolusi ${requestedResolution}p tidak tersedia, dialihkan ke ${chosenVideo.displayHeight}p.`;
              }
            }
          }

          if (chosenVideo) {
            const sendAs = requestedSendAs === 'dokumen' ? 'dokumen' : 'video';
            if (requestedSendAs || requestedResolution) {
              if (noteAdjustment) await ctx.reply(noteAdjustment);
              return await executeSelectedDownload(ctx, { url: cleanUrl, title: info.title || 'Media', duration: info.duration || 0 }, {
                ...chosenVideo,
                sendAs
              });
            }
          }
        }

        // 2. Eksekusi shortcut AUDIO
        if (resolvedMediaType === 'audio' && mediaOpts.hasAudio) {
          let chosenAudio = null;
          if (requestedAudioFormat) {
            chosenAudio = mediaOpts.audioOptions.find((a) => a.type === requestedAudioFormat);
          } else {
            chosenAudio = mediaOpts.audioOptions.find((a) => a.type === 'audio_mp3_128') || mediaOpts.audioOptions[0];
          }

          if (chosenAudio) {
            let sendAs = requestedSendAs === 'dokumen' ? 'dokumen' : (requestedSendAs === 'media' ? 'audio' : chosenAudio.sendAs);
            if (flacNotice) {
              await ctx.reply('ℹ️ Catatan: FLAC dibuat dari sumber lossy, ukuran membesar tanpa kenaikan kualitas.');
              sendAs = 'dokumen';
            }
            return await executeSelectedDownload(ctx, { url: cleanUrl, title: info.title || 'Media', duration: info.duration || 0 }, {
              ...chosenAudio,
              sendAs
            });
          }
        }

        // Jika ada token yang tidak cocok, beri tahu pengguna
        if (unmatchedTokens.length > 0) {
          await ctx.reply(`ℹ️ Pilihan '${unmatchedTokens.join(' ')}' tidak tersedia. Silakan pilih dari menu berikut:`);
        }
      }

      // KASUS 1: Hanya SATU jenis yang tersedia -> langsung ke Tahap 2
      if (mediaOpts.hasVideo && !mediaOpts.hasAudio) {
        pendingService.set(
          chatId,
          senderId,
          {
            type: 'dl',
            hasBothMedia: false,
            url: cleanUrl,
            title: info.title || 'Media',
            duration: info.duration || 0,
            videoId: info.id || 'media',
            info,
            stage: 2,
            mediaType: 'video',
            videoOptions: mediaOpts.videoOptions,
            audioOptions: [],
            excludedVideoCount: mediaOpts.excludedVideoCount,
            excludedAudioCount: mediaOpts.excludedAudioCount,
            currentOptions: mediaOpts.videoOptions,
            note: mediaOpts.excludedVideoCount > 0 ? `${mediaOpts.excludedVideoCount} resolusi >100 MB disembunyikan` : 'Audio terpisah tidak tersedia untuk link ini',
            onExpire: onExpireHandler
          },
          2 * 60 * 1000
        );

        await sendVideoQualityMenu(ctx, {
          info,
          videoOptions: mediaOpts.videoOptions,
          excludedVideoCount: mediaOpts.excludedVideoCount,
          note: mediaOpts.excludedVideoCount > 0 ? `${mediaOpts.excludedVideoCount} resolusi >100 MB disembunyikan` : 'Audio terpisah tidak tersedia untuk link ini'
        });
        return;
      }

      if (!mediaOpts.hasVideo && mediaOpts.hasAudio) {
        pendingService.set(
          chatId,
          senderId,
          {
            type: 'dl',
            hasBothMedia: false,
            url: cleanUrl,
            title: info.title || 'Media',
            duration: info.duration || 0,
            videoId: info.id || 'media',
            info,
            stage: 2,
            mediaType: 'audio',
            videoOptions: [],
            audioOptions: mediaOpts.audioOptions,
            excludedVideoCount: mediaOpts.excludedVideoCount,
            excludedAudioCount: mediaOpts.excludedAudioCount,
            currentOptions: mediaOpts.audioOptions,
            note: mediaOpts.excludedAudioCount > 0 ? `${mediaOpts.excludedAudioCount} format audio >100 MB disembunyikan` : 'Video tidak tersedia untuk link ini',
            onExpire: onExpireHandler
          },
          2 * 60 * 1000
        );

        await sendAudioQualityMenu(ctx, {
          info,
          audioOptions: mediaOpts.audioOptions,
          excludedAudioCount: mediaOpts.excludedAudioCount,
          note: mediaOpts.excludedAudioCount > 0 ? `${mediaOpts.excludedAudioCount} format audio >100 MB disembunyikan` : 'Video tidak tersedia untuk link ini'
        });
        return;
      }

      // KASUS 2: Kedua jenis tersedia (Video & Audio) -> Tahap 1
      const stage1Options = [
        { type: 'video', label: '🎬 Video' },
        { type: 'audio', label: '🎵 Audio' }
      ];

      pendingService.set(
        chatId,
        senderId,
        {
          type: 'dl',
          hasBothMedia: true,
          url: cleanUrl,
          title: info.title || 'Media',
          duration: info.duration || 0,
          videoId: info.id || 'media',
          info,
          stage: 1,
          videoOptions: mediaOpts.videoOptions,
          audioOptions: mediaOpts.audioOptions,
          excludedVideoCount: mediaOpts.excludedVideoCount,
          excludedAudioCount: mediaOpts.excludedAudioCount,
          currentOptions: stage1Options,
          onExpire: onExpireHandler
        },
        2 * 60 * 1000
      );

      let stage1Text = `📥 *PILIH JENIS MEDIA*\n`;
      stage1Text += `📌 *Judul:* ${info.title || 'Tanpa Judul'}\n`;
      if (durStr) stage1Text += `⏱️ *Durasi:* ${durStr}\n`;
      stage1Text += `🌐 *Platform:* ${hostName}\n\n`;
      stage1Text += `Pilih jenis:\n`;
      stage1Text += `1) 🎬 Video\n`;
      stage1Text += `2) 🎵 Audio\n\n`;
      stage1Text += `👉 Balas dengan angka *1* atau *2* (atau ketik *batal*).`;

      await ctx.reply(stage1Text.trim());
    } catch (err) {
      logger.error(`[Downloader Async] Gagal memproses ${cleanUrl}:`, err.message);

      // Bersihkan sesi jika terjadi kegagalan
      pendingService.clear(chatId, senderId);

      if (err.message === 'TIMEOUT_60S') {
        return await ctx.reply('❌ Gagal memproses link: Waktu proses melebihi 60 detik. Silakan coba lagi nanti.');
      }

      if (err.message.includes('yt-dlp belum terpasang') || err.code === 'ENOENT') {
        return await ctx.reply('⚠️ yt-dlp belum terpasang di server bot.');
      }

      return await ctx.reply(`❌ ${err.message}`);
    }
  })();
}
