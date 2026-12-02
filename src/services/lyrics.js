import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import config from '../../config/default.js';
import logger from '../core/logger.js';

/**
 * Membersihkan judul lagu dari embel-embel video YouTube (Official Video, Lirik, MV, dll)
 * agar pencarian ke database lirik lebih akurat.
 */
export function cleanTitleForLyrics(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  return rawTitle
    .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|video\s*clip|visualizer|audio|lyric[s]?|lirik|remastered|hd|4k|mv)[\)\]]/gi, '')
    .replace(/\s*[\(\[](feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
    .replace(/[\|_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mengambil lirik lagu dari database global LRCLIB (gratis, tanpa API key).
 * Mengembalikan objek { trackName, artistName, plainLyrics, syncedLyrics } atau null jika tidak ditemukan.
 */
export async function fetchLyrics(rawTitle, artist = '') {
  const query = cleanTitleForLyrics(rawTitle);
  if (!query) return null;

  const searchQuery = artist ? `${artist} ${query}` : query;
  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000); // 6 detik batas waktu

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VollzanbelBot/1.0 (https://github.com)'
      }
    });

    clearTimeout(timeout);

    if (!res.ok) return null;

    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) {
      return null;
    }

    // Ambil hasil pertama yang memiliki lirik (plainLyrics atau syncedLyrics)
    const matched = items.find((it) => it.plainLyrics || it.syncedLyrics);
    if (!matched) return null;

    return {
      id: matched.id,
      trackName: matched.trackName || query,
      artistName: matched.artistName || 'Artis Tidak Diketahui',
      albumName: matched.albumName || '',
      duration: matched.duration || 0,
      plainLyrics: matched.plainLyrics || '',
      syncedLyrics: matched.syncedLyrics || ''
    };
  } catch (err) {
    logger.debug('[Lyrics] Gagal mengambil lirik dari LRCLIB:', err.message);
    return null;
  }
}

/**
 * Menyematkan lirik ke dalam berkas audio (MP3, M4A, FLAC, OPUS) menggunakan FFmpeg.
 * Menggunakan mode stream copy (-c copy) sehingga proses selesai instan dalam 0.2 detik tanpa re-encode.
 */
export async function embedLyricsToAudio(inputPath, lyricsText) {
  if (!inputPath || !lyricsText || typeof lyricsText !== 'string') return false;

  try {
    if (!fs.existsSync(inputPath)) return false;

    const ext = path.extname(inputPath);
    const dir = path.dirname(inputPath);
    const tempOut = path.join(dir, `tagged_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`);

    const ffmpegBin = config.ffmpegPath || 'ffmpeg';
    const cleanLyrics = lyricsText.trim();

    // Parameter -metadata lyrics=... kompatibel dengan ID3 (MP3 USLT), MP4 (M4A ©lyr), dan FLAC (LYRICS)
    const args = [
      '-y',
      '-i', inputPath,
      '-c', 'copy',
      '-metadata', `lyrics=${cleanLyrics}`,
      tempOut
    ];

    return await new Promise((resolve) => {
      const child = spawn(ffmpegBin, args, { shell: false });

      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(tempOut) && fs.statSync(tempOut).size > 0) {
          try {
            fs.unlinkSync(inputPath);
            fs.renameSync(tempOut, inputPath);
            resolve(true);
          } catch (renameErr) {
            logger.warn('[Lyrics] Gagal mengganti berkas bertag:', renameErr.message);
            if (fs.existsSync(tempOut)) try { fs.unlinkSync(tempOut); } catch {}
            resolve(false);
          }
        } else {
          if (fs.existsSync(tempOut)) try { fs.unlinkSync(tempOut); } catch {}
          resolve(false);
        }
      });

      child.on('error', () => {
        if (fs.existsSync(tempOut)) try { fs.unlinkSync(tempOut); } catch {}
        resolve(false);
      });
    });
  } catch (err) {
    logger.warn('[Lyrics] Gagal menyematkan lirik ke audio:', err.message);
    return false;
  }
}
