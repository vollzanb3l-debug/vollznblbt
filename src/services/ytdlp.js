import { spawn, exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import config from '../../config/default.js';
import logger from '../core/logger.js';

let isDownloading = false;

/**
 * Mematikan proses anak beserta seluruh proses pohon turunannya (anti-freeze & anti-zombie process).
 * Pada Windows: taskkill /pid <PID> /T /F.
 * Pada Linux / Android Termux: process.kill(-pid, 'SIGKILL') jika group leader, atau child.kill('SIGKILL').
 */
export function killProcessTree(child) {
  if (!child || !child.pid) return;
  const pid = child.pid;
  try {
    if (process.platform === 'win32') {
      exec(`taskkill /pid ${pid} /T /F`, { windowsHide: true }, (err) => {
        if (err) {
          try { child.kill('SIGKILL'); } catch {}
        }
      });
    } else {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        try { child.kill('SIGKILL'); } catch {}
      }
    }
  } catch (err) {
    logger.debug(`[Downloader] Error saat mematikan proses pohon (${pid}):`, err.message);
  }
}

/**
 * Mengecek apakah yt-dlp dan ffmpeg terpasang di sistem saat inisialisasi / startup.
 * Pada Windows, otomatis mencoba mengunduh/memasang via pip jika belum ada.
 * Menampilkan petunjuk instalasi Termux dan Windows jika tidak ditemukan.
 */
export async function checkYtDlpStartup() {
  const tryAutoInstallYtDlp = () =>
    new Promise((resolve) => {
      if (process.platform !== 'win32') return resolve(false);

      logger.info('[Downloader] ⏳ yt-dlp belum terdeteksi. Mencoba memasang otomatis via pip...');
      // Coba py -m pip atau pip
      const pyCmd = 'py';
      const child = spawn(pyCmd, ['-m', 'pip', 'install', '-U', 'yt-dlp[default]'], { shell: false });

      child.on('close', (code) => {
        if (code === 0) {
          logger.info('[Downloader] ✅ yt-dlp berhasil dipasang secara otomatis via pip!');
          resolve(true);
        } else {
          resolve(false);
        }
      });
      child.on('error', () => resolve(false));
    });

  const checkYtDlp = async () => {
    let ok = await new Promise((resolve) => {
      try {
        const child = spawn(config.ytdlpPath || 'yt-dlp', ['--version'], { shell: false });
        let output = '';

        child.stdout.on('data', (data) => {
          output += data.toString();
        });

        child.on('close', (code) => {
          if (code === 0) {
            logger.info(`[Downloader] yt-dlp terdeteksi versi ${output.trim()}`);
            resolve(true);
          } else {
            resolve(false);
          }
        });

        child.on('error', () => resolve(false));
      } catch {
        resolve(false);
      }
    });

    if (!ok && process.platform === 'win32') {
      const installed = await tryAutoInstallYtDlp();
      if (installed) {
        ok = await new Promise((resolve) => {
          try {
            const child = spawn(config.ytdlpPath || 'yt-dlp', ['--version'], { shell: false });
            let output = '';
            child.stdout.on('data', (d) => { output += d.toString(); });
            child.on('close', (code) => {
              if (code === 0) {
                logger.info(`[Downloader] yt-dlp aktif versi ${output.trim()}`);
                resolve(true);
              } else {
                resolve(false);
              }
            });
            child.on('error', () => resolve(false));
          } catch {
            resolve(false);
          }
        });
      }
    }

    if (!ok) {
      logger.warn(
        '[Downloader] ⚠️ yt-dlp belum terpasang di sistem.\n' +
        '• Di Windows: jalankan perintah: py -m pip install -U "yt-dlp[default]"\n' +
        '• Di Termux Android: jalankan: pkg update && pkg install python ffmpeg -y && pip install -U "yt-dlp[default]"'
      );
    }
    return ok;
  };

  const checkFfmpeg = () =>
    new Promise((resolve) => {
      try {
        const child = spawn(config.ffmpegPath || 'ffmpeg', ['-version'], { shell: false });
        child.on('close', (code) => {
          if (code === 0) {
            resolve(true);
          } else {
            logger.warn(
              '[Downloader] ⚠️ ffmpeg belum terpasang di sistem.\n' +
              '• Di Windows: jalankan di CMD/PowerShell: winget install Gyan.FFmpeg.Essentials\n' +
              '• Di Termux Android: jalankan: pkg install ffmpeg -y'
            );
            resolve(false);
          }
        });
        child.on('error', () => {
          logger.warn(
            '[Downloader] ⚠️ ffmpeg belum terpasang di sistem.\n' +
            '• Di Windows: jalankan di CMD/PowerShell: winget install Gyan.FFmpeg.Essentials\n' +
            '• Di Termux Android: jalankan: pkg install ffmpeg -y'
          );
          resolve(false);
        });
      } catch {
        logger.warn(
          '[Downloader] ⚠️ ffmpeg belum terpasang di sistem.\n' +
          '• Di Windows: jalankan di CMD/PowerShell: winget install Gyan.FFmpeg.Essentials\n' +
          '• Di Termux Android: jalankan: pkg install ffmpeg -y'
        );
        resolve(false);
      }
    });

  const [ytdlpOk, ffmpegOk] = await Promise.all([checkYtDlp(), checkFfmpeg()]);
  return ytdlpOk && ffmpegOk;
}

/**
 * Memvalidasi URL: wajib HTTPS, host ada di allowlist, tolak playlist/live/channel.
 * Mencegah serangan SSRF dan akses ke resource tak berizin.
 */
export function validateUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') {
    return { valid: false, reason: 'URL tidak boleh kosong.' };
  }

  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }

  // 1. Wajib protokol HTTPS
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Hanya URL dengan protokol HTTPS yang diizinkan.' };
  }

  // 2. Cek Hostname terhadap Allowlist
  const hostname = parsed.hostname.toLowerCase();
  const allowed = (config.dl?.allowedHosts || []).map((h) => h.toLowerCase());
  const isHostAllowed = allowed.includes(hostname) || allowed.some((h) => hostname.endsWith('.' + h));

  if (!isHostAllowed) {
    return {
      valid: false,
      reason: 'Domain tidak didukung. Bot hanya mendukung platform YouTube, Facebook, Instagram, dan TikTok.'
    };
  }

  // 3. Tolak Playlist, Siaran Langsung (Live), Channel, User Profile
  const pathname = parsed.pathname.toLowerCase();
  const search = parsed.search.toLowerCase();
  const isYoutube = hostname.includes('youtube') || hostname.includes('youtu.be');
  const isTiktok = hostname.includes('tiktok');

  if (
    pathname.includes('/playlist') ||
    search.includes('list=') ||
    pathname.includes('/live') ||
    pathname.includes('/channel/') ||
    pathname.includes('/c/') ||
    (pathname.includes('/user/') && !pathname.includes('/video/')) ||
    (isYoutube && pathname.startsWith('/@')) ||
    (isTiktok && pathname.startsWith('/@') && !pathname.includes('/video/'))
  ) {
    return {
      valid: false,
      reason: 'Tautan berupa playlist, siaran langsung (live), akun/channel, atau daftar putar tidak didukung.'
    };
  }

  return { valid: true, cleanUrl: parsed.href };
}

/**
 * Memeriksa ruang kosong pada direktori data/tmp/ sebelum mengunduh.
 */
export async function checkDiskSpace(minFreeBytes = 50 * 1024 * 1024) {
  try {
    const tmpDir = path.resolve(process.cwd(), config.paths?.tmp || './data/tmp');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    if (fs.promises.statfs) {
      const stats = await fs.promises.statfs(tmpDir);
      const freeBytes = stats.bavail * stats.bsize;
      return freeBytes >= minFreeBytes;
    }
  } catch (err) {
    logger.warn('[Downloader] Gagal memeriksa statfs:', err.message);
  }
  return true;
}

/**
 * Mengambil metadata saja dari video/audio tanpa mengunduh konten (--dump-single-json).
 * Mengaktifkan Node.js sebagai JavaScript runtime (--js-runtimes node).
 */
export async function fetchMediaInfo(url) {
  return new Promise((resolve, reject) => {
    const ytdlpBin = config.ytdlpPath || 'yt-dlp';
    const args = [
      '--dump-single-json',
      '--no-playlist',
      '--ignore-config',
      '--js-runtimes',
      'node',
      url
    ];

    const child = spawn(ytdlpBin, args, { shell: false });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Waktu pengambilan info media melebihi batas waktu (timeout).'));
    }, 45000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        const errLower = stderr.toLowerCase();
        logger.error(`[Downloader] yt-dlp info error (code ${code}):`, stderr);

        if (
          errLower.includes('js runtime') ||
          errLower.includes('javascript runtime') ||
          errLower.includes('ejs') ||
          errLower.includes('missing component') ||
          errLower.includes('no supported javascript runtime')
        ) {
          return reject(new Error('YouTube butuh pembaruan yt-dlp, owner: jalankan /ytupdate'));
        }

        if (
          errLower.includes('private video') ||
          errLower.includes('sign in') ||
          errLower.includes('login') ||
          errLower.includes('age-restricted') ||
          errLower.includes('geo-restricted') ||
          errLower.includes('members-only')
        ) {
          return reject(new Error('Konten tidak didukung (bersifat privat, dibatasi umur, atau memerlukan login).'));
        }
        if (errLower.includes('blocked') || errLower.includes('bot detected') || errLower.includes('captcha')) {
          return reject(new Error('Akses diblokir oleh platform penyedia konten.'));
        }
        return reject(new Error('Gagal mengambil informasi media. Pastikan tautan publik dan aktif.'));
      }

      try {
        const info = JSON.parse(stdout);

        // 1. Validasi siaran langsung
        if (info.is_live) {
          return reject(new Error('Konten siaran langsung (Live) tidak didukung.'));
        }

        // 2. Validasi durasi (maksimal 60 menit)
        const maxDurationSec = (config.dl?.maxDurationMin || 60) * 60;
        const duration = info.duration || 0;
        if (duration > maxDurationSec) {
          return reject(
            new Error(`⚠️ Durasi video/audio melebihi batas maksimal (${config.dl?.maxDurationMin || 60} menit). Batasan ini untuk menjaga stabilitas bot, memori, dan server agar tidak crash.`)
          );
        }

        resolve(info);
      } catch {
        reject(new Error('Gagal mengurai respons informasi media dari yt-dlp.'));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT' || err.message?.includes('ENOENT')) {
        logger.warn(
          '[Downloader] yt-dlp belum terpasang di server bot. Pasang di Termux dengan: pkg update && pkg install python ffmpeg -y && pip install -U "yt-dlp[default]"'
        );
        return reject(new Error('⚠️ yt-dlp belum terpasang di server bot.'));
      }
      reject(new Error(`Gagal menjalankan yt-dlp: ${err.message}`));
    });
  });
}

/**
 * Menyusun daftar pilihan format yang tersedia (Video & Audio) dari objek metadata info.
 * Menerapkan Opsi B: Smart Filter maksimal 100 MB demi kestabilan memori dan server.
 */
export function buildDownloadOptions(info) {
  const duration = info.duration || 0;
  const maxHeight = config.dl?.maxHeight || 1080;
  const maxInlineMB = config.dl?.maxInlineMB || 16;
  const maxSafeMB = config.dl?.maxSafeMB || 100;

  const rawFormats = Array.isArray(info.formats) ? info.formats : [];

  // Catat daftar format mentah ke logs/ pada level debug
  logger.debug(
    `[Downloader] Daftar format mentah (${rawFormats.length}): ` +
    JSON.stringify(
      rawFormats.map((f) => ({
        id: f.format_id,
        ext: f.ext,
        height: f.height,
        vcodec: f.vcodec,
        acodec: f.acodec,
        note: f.format_note
      }))
    )
  );

  const isH264 = (vc) => {
    const s = String(vc || '').toLowerCase();
    return s.startsWith('avc') || s.includes('h264') || s.includes('x264');
  };

  const isAV1 = (vc) => {
    const s = String(vc || '').toLowerCase();
    return s.includes('av01') || s.includes('av1');
  };

  const isVP9 = (vc) => {
    const s = String(vc || '').toLowerCase();
    return s.includes('vp9') || s.includes('vp09');
  };

  const isHEVC = (vc) => {
    const s = String(vc || '').toLowerCase();
    return s.includes('hevc') || s.includes('h265') || s.includes('hev1');
  };

  const isProblematic = (vc) => isAV1(vc) || isVP9(vc) || isHEVC(vc);

  const hasAudio = (f) => f.acodec && f.acodec !== 'none';

  // 1. Ekstrak format Video:
  const isVideoCandidate = (f) => {
    if (f.vcodec && f.vcodec !== 'none') return true;
    const fid = String(f.format_id || '').toLowerCase();
    const fn = String(f.format_note || '').toLowerCase();
    if (fid === 'hd' || fid === 'sd' || fn.includes('hd') || fn.includes('sd')) return true;
    return false;
  };

  const rawVideos = rawFormats.filter(isVideoCandidate);

  const groups = new Map();
  for (const f of rawVideos) {
    if (f.height && f.height > maxHeight) continue;

    let groupKey;
    let displayHeight = f.height || 0;

    if (f.height) {
      groupKey = `${f.height}p`;
    } else if (f.format_note) {
      groupKey = String(f.format_note).trim().toUpperCase();
      displayHeight = groupKey.includes('HD') ? 720 : 360;
    } else if (f.format_id) {
      groupKey = String(f.format_id).trim().toUpperCase();
      displayHeight = groupKey.includes('HD') ? 720 : 360;
    } else {
      groupKey = 'Standar';
      displayHeight = 360;
    }

    if (!groups.has(groupKey)) {
      groups.set(groupKey, { key: groupKey, displayHeight, formats: [] });
    }
    groups.get(groupKey).formats.push(f);
  }

  let excludedVideoCount = 0;
  const videoOptions = [];

  for (const [key, group] of groups.entries()) {
    const fmts = group.formats;

    let chosen = fmts.find((f) => hasAudio(f) && f.ext === 'mp4' && isH264(f.vcodec));
    let tier = 'h264_muxed';

    if (!chosen) {
      chosen = fmts.find((f) => isH264(f.vcodec));
      tier = 'h264_video_only';
    }

    if (!chosen) {
      chosen = fmts.find((f) => {
        const fid = String(f.format_id || '').toLowerCase();
        const fn = String(f.format_note || '').toLowerCase();
        const isUnknown = !f.vcodec || f.vcodec === 'none' || f.vcodec === 'unknown';
        return (fid === 'hd' || fid === 'sd' || fn.includes('hd') || fn.includes('sd')) && isUnknown;
      });
      if (chosen) tier = 'unknown_muxed';
    }

    if (!chosen) {
      chosen = fmts.find((f) => !isProblematic(f.vcodec));
      if (chosen) tier = 'other_non_problematic';
    }

    if (!chosen) {
      chosen = fmts[fmts.length - 1];
      tier = 'problematic';
    }

    if (!chosen) continue;

    let estBytes = chosen.filesize || chosen.filesize_approx;
    if (!estBytes && duration > 0) {
      const tbr = chosen.tbr || (group.displayHeight >= 1080 ? 3000 : group.displayHeight >= 720 ? 1500 : 800);
      estBytes = Math.round((tbr * 1000 * duration) / 8);
    }
    const estMB = estBytes ? Math.round((estBytes / (1024 * 1024)) * 10) / 10 : 0;

    // Opsi B: Saring kualitas yang melebihi batas 100 MB
    if (estMB > maxSafeMB) {
      excludedVideoCount++;
      continue;
    }

    let formatSelector;
    if (tier === 'h264_muxed' || tier === 'unknown_muxed') {
      formatSelector = chosen.format_id;
    } else if (tier === 'h264_video_only') {
      formatSelector = `${chosen.format_id}+bestaudio[acodec^=mp4a]/bestaudio[ext=m4a]/bestaudio`;
    } else {
      formatSelector = `${chosen.format_id}+bestaudio/best`;
    }

    let codecName = '';
    if (isH264(chosen.vcodec)) {
      codecName = 'H.264';
    } else if (isAV1(chosen.vcodec)) {
      codecName = 'AV1';
    } else if (isVP9(chosen.vcodec)) {
      codecName = 'VP9';
    } else if (isHEVC(chosen.vcodec)) {
      codecName = 'HEVC';
    } else if (chosen.vcodec && chosen.vcodec !== 'none') {
      codecName = String(chosen.vcodec).split('.')[0].toUpperCase();
    }

    const getVideoNote = (displayHeight, mb) => {
      if (displayHeight <= 144) return 'Ukuran sangat kecil (aman)';
      if (displayHeight <= 240) return 'Hemat kuota (aman)';
      if (displayHeight <= 360) return 'Kualitas rendah';
      if (displayHeight <= 480) return 'Kualitas standar';
      if (displayHeight <= 720) {
        return mb > 40 ? 'HD (disarankan bentuk dokumen)' : 'HD';
      }
      if (displayHeight >= 1080) {
        return 'Full HD (disarankan bentuk dokumen)';
      }
      return '';
    };

    const resNote = getVideoNote(group.displayHeight, estMB);
    let label = resNote
      ? `${key} • ${resNote} (~${estMB} MB)`
      : `${key} (~${estMB} MB)`;

    if (codecName && codecName !== 'H.264') {
      label += ` [${codecName}]`;
    }

    if (isProblematic(chosen.vcodec)) {
      label += ' ⚠️ mungkin tidak bisa diputar di HP';
    }

    videoOptions.push({
      type: 'video',
      tier,
      key,
      displayHeight: group.displayHeight,
      label,
      rawLabel: resNote ? `${key} • ${resNote}` : key,
      estSizeMB: estMB,
      sendAs: 'video',
      formatSelector,
      codec: chosen.vcodec || 'unknown',
      isProblematic: isProblematic(chosen.vcodec)
    });
  }

  // Urutkan video dari resolusi terendah ke tertinggi
  videoOptions.sort((a, b) => a.displayHeight - b.displayHeight);

  // 2. Ekstrak format Audio (7 Pilihan Lengkap Sesuai Permintaan):
  const estOpusMB = Math.round(((96 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estM4aMB = Math.round(((128 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estMp3_128MB = Math.round(((128 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estMp3_192MB = Math.round(((192 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estMp3_320MB = Math.round(((320 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estWavMB = Math.round(((1411.2 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;
  const estFlacMB = Math.round(((800 * 1000 * duration) / 8 / (1024 * 1024)) * 10) / 10 || 0.1;

  const rawAudioCandidates = [
    {
      type: 'audio_opus',
      name: 'OPUS',
      desc: 'Efisien, kualitas bagus dengan ukuran kecil',
      estSizeMB: estOpusMB,
      sendAs: estOpusMB <= maxInlineMB ? 'audio' : 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_m4a',
      name: 'M4A / AAC',
      desc: 'Format standar Apple & streaming, jernih & kompatibel',
      estSizeMB: estM4aMB,
      sendAs: estM4aMB <= maxInlineMB ? 'audio' : 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_mp3_128',
      name: 'MP3 128 kbps',
      desc: 'Standar hemat memori, cukup untuk percakapan/lagu biasa',
      estSizeMB: estMp3_128MB,
      sendAs: estMp3_128MB <= maxInlineMB ? 'audio' : 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_mp3_192',
      name: 'MP3 192 kbps',
      desc: 'Keseimbangan ideal antara kualitas dan ukuran file',
      estSizeMB: estMp3_192MB,
      sendAs: estMp3_192MB <= maxInlineMB ? 'audio' : 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_mp3_320',
      name: 'MP3 320 kbps',
      desc: 'Kualitas terbaik MP3, detail tajam mendekati CD',
      estSizeMB: estMp3_320MB,
      sendAs: estMp3_320MB <= maxInlineMB ? 'audio' : 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_wav',
      name: 'WAV',
      desc: 'Format mentah tanpa kompresi, kualitas sempurna (ukuran besar)',
      estSizeMB: estWavMB,
      sendAs: 'dokumen',
      formatSelector: 'bestaudio/best'
    },
    {
      type: 'audio_flac',
      name: 'FLAC',
      desc: 'Kualitas studio tanpa penurunan kualitas (Lossless, ukuran besar)',
      estSizeMB: estFlacMB,
      sendAs: 'dokumen',
      formatSelector: 'bestaudio/best'
    }
  ];

  let excludedAudioCount = 0;
  const audioOptions = [];

  for (const a of rawAudioCandidates) {
    if (a.estSizeMB > maxSafeMB) {
      excludedAudioCount++;
      continue;
    }
    audioOptions.push({
      type: a.type,
      name: a.name,
      desc: a.desc,
      label: `${a.name} (~${a.estSizeMB} MB)\n   • ${a.desc}`,
      rawLabel: a.name,
      estSizeMB: a.estSizeMB,
      sendAs: a.sendAs,
      formatSelector: a.formatSelector
    });
  }

  return {
    videoOptions,
    audioOptions,
    excludedVideoCount,
    excludedAudioCount,
    hasVideo: videoOptions.length > 0,
    hasAudio: audioOptions.length > 0
  };
}

/**
 * Status antrean: mengecek apakah saat ini ada unduhan aktif yang sedang berjalan.
 */
export function isDownloadBusy() {
  return isDownloading;
}

/**
 * Mengunci antrean unduhan (hanya 1 unduhan bersamaan).
 */
export function acquireDownloadLock() {
  if (isDownloading) return false;
  isDownloading = true;
  return true;
}

/**
 * Membuka kunci antrean unduhan.
 */
export function releaseDownloadLock() {
  isDownloading = false;
}

/**
 * Mengeksekusi pengunduhan media dengan parameter aman dan batas waktu maksimal 5 menit.
 */
export async function executeDownload(url, selectedOption, videoId = 'dl') {
  const tmpDir = path.resolve(process.cwd(), config.paths?.tmp || './data/tmp');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const safeId = String(videoId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  const filePrefix = `dl_${safeId}_${Date.now()}`;
  const outputTemplate = path.join(tmpDir, `${filePrefix}.%(ext)s`);

  const timeoutMs = config.dl?.timeoutMs || 5 * 60 * 1000; // 5 menit

  let dlArgs = [
    '--no-playlist',
    '--ignore-config',
    '--restrict-filenames',
    '--js-runtimes',
    'node'
  ];

  if (config.ffmpegPath && config.ffmpegPath !== 'ffmpeg') {
    dlArgs.push('--ffmpeg-location', config.ffmpegPath);
  }

  // Menambahkan -movflags +faststart saat ffmpeg menggabungkan video dan audio
  dlArgs.push('--postprocessor-args', 'ffmpeg:-movflags +faststart');

  // Fitur Cover Art & Metadata Tag (ID3) untuk Audio
  if (selectedOption.type && selectedOption.type.startsWith('audio')) {
    dlArgs.push('--embed-metadata');
    if (['audio_mp3_128', 'audio_mp3_192', 'audio_mp3_320', 'audio_m4a', 'audio_flac', 'audio_opus'].includes(selectedOption.type)) {
      dlArgs.push('--embed-thumbnail');
    }
  }

  if (selectedOption.type === 'video') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector,
      '--merge-output-format',
      'mp4',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_opus') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'opus',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_m4a') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'm4a',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_mp3_128') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '128K',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_mp3_192') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '192K',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_mp3_320') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '320K',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_wav') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'wav',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_flac') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '--audio-format',
      'flac',
      '-o',
      outputTemplate,
      url
    );
  } else if (selectedOption.type === 'audio_raw') {
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'bestaudio/best',
      '-x',
      '-o',
      outputTemplate,
      url
    );
  } else {
    // Fallback umum
    dlArgs.push(
      '-f',
      selectedOption.formatSelector || 'best',
      '-o',
      outputTemplate,
      url
    );
  }

  return new Promise((resolve, reject) => {
    logger.info(`[Downloader] Memulai unduhan: ${selectedOption.label} untuk URL: ${url}`);
    const ytdlpBin = config.ytdlpPath || 'yt-dlp';
    const child = spawn(ytdlpBin, dlArgs, { shell: false });

    let stderr = '';
    let isTerminated = false;

    // Batas keras ukuran 100 MB
    const maxFileBytes = (config.dl?.maxFileMB || 100) * 1024 * 1024;

    // Timer timeout non-blocking (config.dl.timeoutMs)
    const timer = setTimeout(() => {
      if (!isTerminated) {
        isTerminated = true;
        logger.warn('[Downloader] Unduhan melebihi batas waktu maksimal, mematikan proses...');
        killProcessTree(child);
        reject(new Error('Proses unduhan melebihi batas waktu maksimal.'));
      }
    }, timeoutMs);

    // Monitor ukuran file sementara tiap 2 detik (Fase 17: Batas 100 MB)
    const monitorInterval = setInterval(() => {
      try {
        if (!fs.existsSync(tmpDir)) return;
        const files = fs.readdirSync(tmpDir);
        for (const f of files) {
          if (f.startsWith(filePrefix)) {
            const fPath = path.join(tmpDir, f);
            const stat = fs.statSync(fPath);
            if (stat && stat.size > maxFileBytes) {
              isTerminated = true;
              clearInterval(monitorInterval);
              clearTimeout(timer);
              logger.warn(`[Downloader] File sementara melebihi batas 100 MB (${(stat.size / (1024 * 1024)).toFixed(1)} MB). Menghentikan unduhan...`);
              killProcessTree(child);
              cleanupTmpFile(fPath);
              return reject(new Error('⚠️ Ukuran file melebihi batas maksimal 100 MB saat proses unduh berlangsung.'));
            }
          }
        }
      } catch {}
    }, 2000);

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      clearInterval(monitorInterval);
      if (isTerminated) return;

      if (code !== 0) {
        const errLower = stderr.toLowerCase();
        logger.error(`[Downloader] yt-dlp download failed with code ${code}:`, stderr);

        if (
          errLower.includes('js runtime') ||
          errLower.includes('javascript runtime') ||
          errLower.includes('ejs') ||
          errLower.includes('missing component') ||
          errLower.includes('no supported javascript runtime')
        ) {
          return reject(new Error('YouTube butuh pembaruan yt-dlp, owner: jalankan /ytupdate'));
        }

        return reject(new Error('Gagal mengunduh berkas media dari platform.'));
      }

      try {
        const files = fs.readdirSync(tmpDir);
        const matched = files.find((f) => f.startsWith(filePrefix));
        if (!matched) {
          return reject(new Error('Berkas hasil unduhan tidak ditemukan di penyimpanan sementara.'));
        }
        const fullPath = path.join(tmpDir, matched);

        // Verifikasi akhir ukuran file <= 100 MB
        const finalStat = fs.statSync(fullPath);
        if (finalStat.size > maxFileBytes) {
          cleanupTmpFile(fullPath);
          return reject(new Error('⚠️ Ukuran akhir berkas melebihi batas maksimal 100 MB.'));
        }

        resolve(fullPath);
      } catch (err) {
        reject(new Error(`Gagal membaca berkas hasil unduhan: ${err.message}`));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      clearInterval(monitorInterval);
      if (err.code === 'ENOENT' || err.message?.includes('ENOENT')) {
        logger.warn(
          '[Downloader] yt-dlp belum terpasang di server bot. Pasang di Termux dengan: pkg update && pkg install python ffmpeg -y && pip install -U "yt-dlp[default]"'
        );
        return reject(new Error('⚠️ yt-dlp belum terpasang di server bot.'));
      }
      reject(new Error(`Gagal mengeksekusi yt-dlp: ${err.message}`));
    });
  });
}

/**
 * Menghapus berkas sementara dari data/tmp/.
 */
export function cleanupTmpFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      logger.debug(`[Downloader] Berkas sementara berhasil dibersihkan: ${filePath}`);
    }
  } catch (err) {
    logger.warn(`[Downloader] Gagal menghapus berkas sementara (${filePath}):`, err.message);
  }
}

/**
 * Memperbarui yt-dlp ke versi terbaru (khusus perintah Owner /ytupdate).
 * Menggunakan perintah: pip install -U "yt-dlp[default]"
 */
export async function updateYtDlp() {
  return new Promise((resolve, reject) => {
    const ytdlpBin = config.ytdlpPath || 'yt-dlp';

    // 1. Ambil versi saat ini
    const vCheck = spawn(ytdlpBin, ['--version'], { shell: false });
    let oldVersion = 'Tidak terpasang';

    vCheck.stdout.on('data', (d) => {
      oldVersion = d.toString().trim();
    });

    vCheck.on('close', () => {
      // 2. Jalankan pembaruan via pip install -U "yt-dlp[default]"
      let updater = spawn('pip', ['install', '-U', 'yt-dlp[default]'], { shell: false });
      let output = '';

      updater.stdout.on('data', (d) => { output += d.toString(); });
      updater.stderr.on('data', (d) => { output += d.toString(); });

      updater.on('error', () => {
        // Coba alternatif dengan yt-dlp -U langsung
        const fallback = spawn(ytdlpBin, ['-U'], { shell: false });
        let fallbackOut = '';
        fallback.stdout.on('data', (d) => { fallbackOut += d.toString(); });
        fallback.stderr.on('data', (d) => { fallbackOut += d.toString(); });

        fallback.on('close', () => {
          checkNewVersion(ytdlpBin, oldVersion, fallbackOut, resolve);
        });
        fallback.on('error', (err2) => {
          reject(new Error(`Gagal memperbarui yt-dlp: ${err2.message}`));
        });
      });

      updater.on('close', () => {
        checkNewVersion(ytdlpBin, oldVersion, output, resolve);
      });
    });

    vCheck.on('error', () => {
      // Coba tetap install via pip
      let updater = spawn('pip', ['install', '-U', 'yt-dlp[default]'], { shell: false });
      let output = '';
      updater.stdout.on('data', (d) => { output += d.toString(); });
      updater.stderr.on('data', (d) => { output += d.toString(); });
      updater.on('close', () => {
        checkNewVersion(ytdlpBin, oldVersion, output, resolve);
      });
      updater.on('error', (err) => {
        reject(new Error(`yt-dlp belum terpasang. Pasang dengan: pkg update && pkg install python ffmpeg -y && pip install -U "yt-dlp[default]"`));
      });
    });
  });
}

function checkNewVersion(ytdlpBin, oldVersion, updateLog, resolve) {
  const vCheck2 = spawn(ytdlpBin, ['--version'], { shell: false });
  let newVersion = oldVersion;
  vCheck2.stdout.on('data', (d) => {
    newVersion = d.toString().trim();
  });
  vCheck2.on('close', () => {
    resolve({
      oldVersion,
      newVersion,
      log: updateLog.slice(0, 500)
    });
  });
  vCheck2.on('error', () => {
    resolve({
      oldVersion,
      newVersion,
      log: updateLog.slice(0, 500)
    });
  });
}

/**
 * Memeriksa codec video, codec audio, pix_fmt, dan durasi berkas media menggunakan ffprobe.
 * Membaca FFPROBE_PATH dari .env / config.ffprobePath (default "ffprobe").
 * Mencatat hasil ke log level debug.
 */
export async function probeMediaFile(filePath) {
  return new Promise((resolve) => {
    const ffprobeBin = config.ffprobePath || 'ffprobe';
    const args = [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,pix_fmt:format=duration',
      '-of', 'json',
      filePath
    ];

    const child = spawn(ffprobeBin, args, { shell: false });
    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      logger.warn('[Downloader] ffprobe melebihi batas waktu (timeout 15 detik).');
      resolve({ videoCodec: 'unknown', audioCodec: 'unknown', pixFmt: 'unknown', duration: 0 });
    }, 15000);

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        logger.debug(`[Downloader] ffprobe exit code ${code}, stderr: ${stderr}`);
        return resolve({ videoCodec: 'unknown', audioCodec: 'unknown', pixFmt: 'unknown', duration: 0 });
      }
      try {
        const data = JSON.parse(stdout);
        const streams = Array.isArray(data.streams) ? data.streams : [];
        const vStream = streams.find((s) => s.codec_type === 'video');
        const aStream = streams.find((s) => s.codec_type === 'audio');
        const duration = parseFloat(data.format?.duration) || 0;
        const result = {
          videoCodec: vStream?.codec_name?.toLowerCase() || 'unknown',
          pixFmt: vStream?.pix_fmt?.toLowerCase() || 'unknown',
          audioCodec: aStream?.codec_name?.toLowerCase() || 'none',
          duration
        };
        logger.debug(`[Downloader] Hasil ffprobe (${path.basename(filePath)}): ${JSON.stringify(result)}`);
        resolve(result);
      } catch (err) {
        logger.debug('[Downloader] Gagal mengurai JSON ffprobe:', err.message);
        resolve({ videoCodec: 'unknown', audioCodec: 'unknown', pixFmt: 'unknown', duration: 0 });
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      logger.warn('[Downloader] Gagal menjalankan ffprobe:', err.message);
      resolve({ videoCodec: 'unknown', audioCodec: 'unknown', pixFmt: 'unknown', duration: 0 });
    });
  });
}

/**
 * Mengecek apakah binary ffmpeg tersedia dan dapat dijalankan.
 */
export async function isFfmpegAvailable() {
  return new Promise((resolve) => {
    const ffmpegBin = config.ffmpegPath || 'ffmpeg';
    const child = spawn(ffmpegBin, ['-version'], { shell: false });
    child.on('close', (code) => resolve(code === 0));
    child.on('error', () => resolve(false));
  });
}

// Manajemen concurrency lock konversi video (maksimal 1 konversi sekaligus)
let isTranscoding = false;

export function isTranscodeBusy() {
  return isTranscoding;
}

export function acquireTranscodeLock() {
  if (isTranscoding) return false;
  isTranscoding = true;
  return true;
}

export function releaseTranscodeLock() {
  isTranscoding = false;
}

/**
 * Mengonversi berkas video ke MP4 H.264/AAC yang kompatibel:
 * libx264, preset veryfast, crf 27, yuv420p, tinggi maks 720 (rasio terjaga, dimensi genap),
 * audio aac 128k, -movflags +faststart, timeout 5 menit.
 */
export async function transcodeToH264(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = config.ffmpegPath || 'ffmpeg';
    const args = [
      '-y',
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '27',
      '-pix_fmt', 'yuv420p',
      '-vf', "scale='if(gt(ih,720),-2,trunc(iw/2)*2)':'if(gt(ih,720),720,trunc(ih/2)*2)'",
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      outputPath
    ];

    const child = spawn(ffmpegBin, args, { shell: false });
    let stderr = '';

    const timer = setTimeout(() => {
      try { killProcessTree(child); } catch {}
      reject(new Error('Konversi video melebihi batas waktu maksimal (timeout 5 menit).'));
    }, 5 * 60 * 1000);

    // Pantau ukuran file hasil konversi tiap 2 detik (maks 100 MB)
    const maxFileBytes = (config.dl?.maxFileMB || 100) * 1024 * 1024;
    const monitorInterval = setInterval(() => {
      try {
        if (fs.existsSync(outputPath)) {
          const stat = fs.statSync(outputPath);
          if (stat && stat.size > maxFileBytes) {
            clearInterval(monitorInterval);
            clearTimeout(timer);
            killProcessTree(child);
            cleanupTmpFile(outputPath);
            reject(new Error('⚠️ Ukuran hasil konversi melebihi batas maksimal 100 MB.'));
          }
        }
      } catch {}
    }, 2000);

    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('close', (code) => {
      clearTimeout(timer);
      clearInterval(monitorInterval);
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(outputPath)) {
        logger.debug(`[Downloader] Konversi MP4 H.264 berhasil: ${outputPath}`);
        resolve(outputPath);
      } else {
        logger.error(`[Downloader] Konversi ffmpeg gagal (code ${code}):`, stderr);
        reject(new Error('Gagal mengonversi video dengan ffmpeg.'));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      logger.error('[Downloader] Error saat menjalankan ffmpeg:', err.message);
      reject(new Error(`Gagal menjalankan ffmpeg: ${err.message}`));
    });
  });
}

/**
 * Memformat angka jumlah penonton (views) ke format teks ringkas (rb, jt, M).
 */
export function formatViews(views) {
  if (!views || typeof views !== 'number') return '0 views';
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1).replace('.0', '')}M views`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace('.0', '')}jt views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace('.0', '')}rb views`;
  return `${views} views`;
}

/**
 * Mencari video di YouTube menggunakan yt-dlp flat-playlist (cepat, tanpa download video).
 */
export async function searchYouTube(query, maxResults = 15) {
  if (!query || typeof query !== 'string') return [];
  const cleanQuery = query.replace(/[\r\n\t]/g, ' ').trim();
  if (!cleanQuery) return [];

  return new Promise((resolve) => {
    const ytdlpBin = config.ytdlpPath || 'yt-dlp';
    const args = [
      `ytsearch${maxResults}:${cleanQuery}`,
      '--dump-json',
      '--flat-playlist',
      '--no-warnings',
      '--no-check-certificates'
    ];

    let output = '';
    let hasResolved = false;

    const timer = setTimeout(() => {
      if (!hasResolved) {
        hasResolved = true;
        try { child.kill('SIGKILL'); } catch {}
        resolve([]);
      }
    }, 25000);

    const child = spawn(ytdlpBin, args, { shell: false });

    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (hasResolved) return;
      hasResolved = true;

      if (code !== 0 && !output.trim()) {
        return resolve([]);
      }

      const results = [];
      const lines = output.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const item = JSON.parse(trimmed);
          if (item && (item.url || item.id)) {
            const videoId = item.id || '';
            const videoUrl = item.url && item.url.startsWith('http')
              ? item.url
              : `https://www.youtube.com/watch?v=${videoId}`;

            const thumb = item.thumbnails && item.thumbnails.length > 0
              ? item.thumbnails[item.thumbnails.length - 1].url
              : (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);

            results.push({
              id: videoId,
              title: item.title || 'Tanpa Judul',
              url: videoUrl,
              duration: item.duration || 0,
              durationString: item.duration_string || (item.duration ? `${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}` : '0:00'),
              channel: item.channel || item.uploader || 'YouTube',
              viewCount: item.view_count || 0,
              thumbnail: thumb
            });
          }
        } catch {}
      }

      resolve(results);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (hasResolved) return;
      hasResolved = true;
      logger.error('[Search] Gagal mengeksekusi yt-dlp search:', err.message);
      resolve([]);
    });
  });
}

/**
 * Mencari kandidat valid untuk /play3 dan /play4:
 * - bukan siaran live
 * - perkiraan ukuran audio/video <= 100 MB
 * - menyaring video yang jelas tidak cocok (misal reaction, live, 1 hour jika kata tersebut tidak ada dalam query)
 *
 * @param {string} query
 * @param {string} targetType 'vn' (audio voice note) atau 'video360' (video 360p)
 * @param {number} limit
 */
export async function findValidPlayCandidates(query, targetType = 'vn', limit = 5) {
  const rawResults = await searchYouTube(query, 15);
  if (!rawResults || rawResults.length === 0) return [];

  const qLower = query.toLowerCase();
  const allowReaction = qLower.includes('reaction') || qLower.includes('react');
  const allowLive = qLower.includes('live') || qLower.includes('konser') || qLower.includes('concert');
  const allowHour = qLower.includes('hour') || qLower.includes('jam') || qLower.includes('1 hour') || qLower.includes('10 hour');

  const maxFileMB = config.dl?.maxFileMB || 100;
  const valid = [];

  for (const item of rawResults) {
    const titleLower = item.title.toLowerCase();

    // 1. Lewati live stream / siaran langsung
    if (item.live_status === 'is_live' || item.live_status === 'post_live') continue;
    if (!allowLive && (titleLower.includes('live stream') || titleLower.includes('siaran langsung'))) continue;

    // 2. Lewati video reaction jika tidak diminta di query
    if (!allowReaction && (titleLower.includes('reaction') || titleLower.includes('react to'))) continue;

    // 3. Lewati video 1 hour / loop jika tidak diminta
    if (!allowHour && (titleLower.includes('1 hour') || titleLower.includes('10 hours') || titleLower.includes('1 jam non stop'))) continue;

    // 4. Perkiraan ukuran file
    const duration = item.duration || 0;
    let estMB = 0;

    if (targetType === 'vn') {
      // Audio OGG/Opus 64 kbps (~0.5 MB per menit)
      estMB = duration > 0 ? (64 * 1000 * duration) / 8 / (1024 * 1024) : 5;
    } else {
      // Video 360p (~600 kbps total -> ~4.5 MB per menit)
      estMB = duration > 0 ? (600 * 1000 * duration) / 8 / (1024 * 1024) : 20;
    }

    if (estMB > maxFileMB) {
      continue; // Lewati jika melebihi 100 MB
    }

    valid.push({
      ...item,
      estMB: Math.round(estMB * 10) / 10
    });

    if (valid.length >= limit) break;
  }

  return valid;
}

export default {
  checkYtDlpStartup,
  validateUrl,
  checkDiskSpace,
  fetchMediaInfo,
  buildDownloadOptions,
  isDownloadBusy,
  acquireDownloadLock,
  releaseDownloadLock,
  executeDownload,
  cleanupTmpFile,
  killProcessTree,
  updateYtDlp,
  probeMediaFile,
  isFfmpegAvailable,
  isTranscodeBusy,
  acquireTranscodeLock,
  releaseTranscodeLock,
  transcodeToH264,
  formatViews,
  searchYouTube,
  findValidPlayCandidates
};
