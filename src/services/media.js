import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import config from '../../config/default.js';
import logger from '../core/logger.js';

const MAX_STIKER_SIZE = 100 * 1024; // 100 KB
const DEFAULT_TIMEOUT_MS = 20000;    // 20 Detik

/**
 * Konversi berkas gambar ke WebP 512x512 via child_process.spawn ffmpeg.
 *
 * @param {string} inputPath Path file gambar input
 * @param {string} outputPath Path file webp output
 * @param {object} options Opsi mode ('default' atau 'crop'), kualitas (1-100), dan timeout
 */
export function convertToWebp(inputPath, outputPath, options = {}) {
  const mode = options.mode === 'crop' ? 'crop' : 'default';
  const quality = options.quality ?? 75;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  // Filter WebP 512x512
  // Mode default: gambar muat utuh dengan padding latar transparan
  // Mode crop: potong tengah menjadi kotak 512x512 penuh
  const vfFilter = mode === 'crop'
    ? 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512'
    : 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';

  const args = [
    '-y',
    '-i', inputPath,
    '-vf', vfFilter,
    '-vcodec', 'libwebp',
    '-lossless', '0',
    '-qscale', String(quality),
    '-preset', 'default',
    '-an',
    outputPath
  ];

  return new Promise((resolve, reject) => {
    let proc;
    let timer;

    try {
      proc = spawn(config.ffmpegPath || 'ffmpeg', args);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return reject(new Error('FFMPEG_NOT_FOUND'));
      }
      return reject(err);
    }

    let stderr = '';

    // Timeout penjaga 20 detik
    timer = setTimeout(() => {
      if (proc && !proc.killed) {
        proc.kill('SIGKILL');
        reject(new Error('TIMEOUT'));
      }
    }, timeoutMs);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(new Error('FFMPEG_NOT_FOUND'));
      } else {
        reject(err);
      }
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        const errorMsg = `ffmpeg exited with code ${code}. Stderr: ${stderr.slice(-300)}`;
        reject(new Error(errorMsg));
      }
    });
  });
}

/**
 * Memproses buffer gambar menjadi stiker WebP 512x512 dengan optimasi ukuran <= 100 KB.
 * Seluruh file sementara di data/tmp/ dipastikan dihapus setelah proses selesai.
 *
 * @param {Buffer} buffer Buffer data gambar mentah
 * @param {object} options { mode: 'default' | 'crop' }
 * @returns {Promise<{ buffer: Buffer, size: number }>}
 */
export async function createStickerFromBuffer(buffer, options = {}) {
  const tmpDir = path.resolve(process.cwd(), config.paths.tmp);
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const randomId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const inputPath = path.join(tmpDir, `stiker_in_${randomId}.tmp`);
  const outputPath = path.join(tmpDir, `stiker_out_${randomId}.webp`);

  const qualities = [75, 50, 25]; // Penurunan kualitas bertahap maksimal 3 kali

  try {
    // 1. Tulis buffer input ke direktori data/tmp/
    await fs.promises.writeFile(inputPath, buffer);

    let finalBuffer = null;
    let finalSize = 0;

    // 2. Coba konversi dengan penurunan kualitas bertahap jika ukuran melebihi 100 KB
    for (let i = 0; i < qualities.length; i++) {
      const q = qualities[i];
      await convertToWebp(inputPath, outputPath, {
        mode: options.mode,
        quality: q,
        timeoutMs: DEFAULT_TIMEOUT_MS
      });

      const stat = await fs.promises.stat(outputPath);
      finalSize = stat.size;
      finalBuffer = await fs.promises.readFile(outputPath);

      logger.debug(`[Sticker] Percobaan ke-${i + 1} (kualitas ${q}): ukuran ${Math.round(finalSize / 1024)} KB`);

      if (finalSize <= MAX_STIKER_SIZE) {
        break; // Ukuran sudah memenuhi target <= 100 KB
      }
    }

    return {
      buffer: finalBuffer,
      size: finalSize
    };
  } finally {
    // 3. Pembersihan wajib seluruh file sementara di data/tmp/
    try {
      if (fs.existsSync(inputPath)) {
        await fs.promises.unlink(inputPath);
      }
    } catch {}
    try {
      if (fs.existsSync(outputPath)) {
        await fs.promises.unlink(outputPath);
      }
    } catch {}
  }
}

export { probeMediaFile, transcodeToH264 } from './ytdlp.js';

/**
 * Konversi berkas audio menjadi OGG/Opus voice note kompatibel WhatsApp (PTT).
 *
 * @param {string} inputPath Path file audio sumber
 * @param {string} outputPath Path file ogg output
 * @param {number} kbps Bitrate audio (default 64k)
 * @param {number} timeoutMs Batas waktu proses (default 60s)
 */
export function convertToVoiceNote(inputPath, outputPath, kbps = 64, timeoutMs = 60000) {
  const args = [
    '-y',
    '-i', inputPath,
    '-c:a', 'libopus',
    '-b:a', `${kbps}k`,
    '-vbr', 'on',
    '-compression_level', '10',
    outputPath
  ];

  return new Promise((resolve, reject) => {
    let proc;
    let timer;

    try {
      proc = spawn(config.ffmpegPath || 'ffmpeg', args);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return reject(new Error('FFMPEG_NOT_FOUND'));
      }
      return reject(err);
    }

    let stderr = '';

    timer = setTimeout(() => {
      if (proc && !proc.killed) {
        proc.kill('SIGKILL');
        reject(new Error('TIMEOUT'));
      }
    }, timeoutMs);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(new Error('FFMPEG_NOT_FOUND'));
      } else {
        reject(err);
      }
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(outputPath);
      } else {
        const errorMsg = `ffmpeg VN exited with code ${code}. Stderr: ${stderr.slice(-300)}`;
        reject(new Error(errorMsg));
      }
    });
  });
}

export default {
  convertToWebp,
  createStickerFromBuffer,
  convertToVoiceNote
};
