import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import config from '../../config/default.js';
import logger from '../core/logger.js';

let cvInstance = null;
let cvLoadPromise = null;
let isBgRemoveBusy = false;

/**
 * Memuat instance OpenCV.js (WASM) secara dinamis & aman.
 * Jika paket belum terpasang atau gagal di-load, kembalikan null tanpa crash.
 */
export async function getOpenCV() {
  if (cvInstance) return cvInstance;
  if (cvLoadPromise) return await cvLoadPromise;

  cvLoadPromise = (async () => {
    try {
      const mod = await import('@techstark/opencv-js');
      const cvModule = mod.default || mod;
      if (cvModule instanceof Promise) {
        cvInstance = await cvModule;
      } else if (typeof cvModule === 'function') {
        cvInstance = await cvModule();
      } else {
        cvInstance = cvModule;
      }
      logger.info('[BgRemove] OpenCV.js (WASM) berhasil dimuat dan siap digunakan.');
      return cvInstance;
    } catch (err) {
      logger.warn('[BgRemove] Gagal memuat @techstark/opencv-js (WASM):', err.message);
      return null;
    } finally {
      cvLoadPromise = null;
    }
  })();

  return await cvLoadPromise;
}

/**
 * Mengonversi buffer gambar (JPG, PNG, WebP) ke raw RGBA buffer + dimensi via FFmpeg stream.
 */
export async function imageBufferToRawRgba(buffer, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = config.ffmpegPath || 'ffmpeg';
    // scale maxSide jika resolusi asli lebih besar
    const vf = `scale='if(gt(max(iw,ih),${maxSide}),if(gt(iw,ih),${maxSide},-2),iw)':'if(gt(max(iw,ih),${maxSide}),if(gt(iw,ih),-2,${maxSide}),ih)'`;

    const args = [
      '-i', 'pipe:0',
      '-vf', vf,
      '-vframes', '1',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      'pipe:1'
    ];

    const proc = spawn(ffmpegBin, args, { shell: false });
    const chunks = [];
    let stderr = '';

    proc.stdout.on('data', (d) => chunks.push(d));
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`FFmpeg decode gagal: ${stderr.slice(-200)}`));
      }
      const rawBuf = Buffer.concat(chunks);
      // Baca dimensi w x h dari stderr FFmpeg
      // Contoh output stderr: Stream #0:0: Video: rawvideo (RGBA / 0x41424752), rgba, 800x600 [SAR 1:1 DAR 4:3]
      const match = stderr.match(/Video:\s+rawvideo[^,]+,\s+rgba,\s+(\d+)x(\d+)/i) ||
                    stderr.match(/,\s+(\d+)x(\d+)\s+\[SAR/i) ||
                    stderr.match(/Stream #0:0[^:]*:\s+Video:.*,\s+(\d+)x(\d+)/i);

      let width = 0;
      let height = 0;
      if (match) {
        width = parseInt(match[1], 10);
        height = parseInt(match[2], 10);
      }

      // Verifikasi konsistensi bytes
      if (width > 0 && height > 0 && width * height * 4 === rawBuf.length) {
        return resolve({ buffer: rawBuf, width, height });
      }

      // Fallback: cari pasangan faktor w x h yang cocok dengan rawBuf.length / 4
      const totalPixels = rawBuf.length / 4;
      const allDimMatches = [...stderr.matchAll(/(\d{2,5})x(\d{2,5})/g)];
      for (const m of allDimMatches) {
        const tw = parseInt(m[1], 10);
        const th = parseInt(m[2], 10);
        if (tw * th === totalPixels) {
          return resolve({ buffer: rawBuf, width: tw, height: th });
        }
      }

      reject(new Error(`Gagal mendeteksi dimensi gambar dari stream raw RGBA (${rawBuf.length} bytes)`));
    });

    proc.on('error', (err) => reject(err));
    proc.stdin.end(buffer);
  });
}

/**
 * Mengonversi raw RGBA buffer ke PNG buffer via FFmpeg stream.
 */
export async function rawRgbaToPngBuffer(rawRgbaBuffer, width, height) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = config.ffmpegPath || 'ffmpeg';
    const args = [
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${width}x${height}`,
      '-i', 'pipe:0',
      '-vframes', '1',
      '-f', 'image2',
      '-c:v', 'png',
      'pipe:1'
    ];

    const proc = spawn(ffmpegBin, args, { shell: false });
    const chunks = [];
    let stderr = '';

    proc.stdout.on('data', (d) => chunks.push(d));
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`FFmpeg encode PNG gagal: ${stderr.slice(-200)}`));
      }
      resolve(Buffer.concat(chunks));
    });

    proc.on('error', (err) => reject(err));
    proc.stdin.end(rawRgbaBuffer);
  });
}

/**
 * Deteksi piksel merah murni pada gambar RGBA dan deteksi kurva tertutup (loop seleksi) jika ada.
 * Ambang HSV: hue sekitar 0 (0-15 atau 345-360), saturasi > 0.7, value > 0.6.
 * Porsi piksel merah harus antara 0.1% hingga 15% area.
 */
export function analyzeRedStrokes(rgbaBuffer, width, height) {
  const totalPixels = width * height;
  const redMask = new Uint8Array(totalPixels);
  let redCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    const r = rgbaBuffer[off];
    const g = rgbaBuffer[off + 1];
    const b = rgbaBuffer[off + 2];
    const a = rgbaBuffer[off + 3];

    if (a < 128) continue;

    // Hitung HSV
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const v = max / 255;
    const s = max === 0 ? 0 : delta / max;

    if (v > 0.6 && s > 0.7) {
      let h = 0;
      if (delta > 0) {
        if (max === r) {
          h = ((g - b) / delta) % 6;
        } else if (max === g) {
          h = (b - r) / delta + 2;
        } else {
          h = (r - g) / delta + 4;
        }
        h = h * 60;
        if (h < 0) h += 360;
      }
      // Hue merah sekitar 0 (0..15 atau 345..360)
      if (h <= 15 || h >= 345) {
        redMask[i] = 1;
        redCount++;
      }
    }
  }

  const redRatio = redCount / totalPixels;

  // Jika porsi merah di luar rentang 0.1% - 15%, anggap bukan tanda goresan
  if (redRatio < 0.001 || redRatio > 0.15) {
    return {
      hasRedStrokes: false,
      isEnclosed: false,
      redMask: null,
      enclosedMask: null,
      redCount,
      redRatio
    };
  }

  // Cek apakah goresan merah membentuk kurva tertutup (flood-fill dari 4 tepi batas)
  // Buat grid flood fill dengan batas 8-arah (termasuk toleransi celah 1-2px)
  const reachableFromEdge = new Uint8Array(totalPixels);
  const queue = [];

  // Masukkan semua piksel tepi ke antrean
  for (let x = 0; x < width; x++) {
    const topIdx = x;
    const botIdx = (height - 1) * width + x;
    if (!redMask[topIdx] && !reachableFromEdge[topIdx]) {
      reachableFromEdge[topIdx] = 1;
      queue.push(topIdx);
    }
    if (!redMask[botIdx] && !reachableFromEdge[botIdx]) {
      reachableFromEdge[botIdx] = 1;
      queue.push(botIdx);
    }
  }
  for (let y = 0; y < height; y++) {
    const leftIdx = y * width;
    const rightIdx = y * width + (width - 1);
    if (!redMask[leftIdx] && !reachableFromEdge[leftIdx]) {
      reachableFromEdge[leftIdx] = 1;
      queue.push(leftIdx);
    }
    if (!redMask[rightIdx] && !reachableFromEdge[rightIdx]) {
      reachableFromEdge[rightIdx] = 1;
      queue.push(rightIdx);
    }
  }

  // BFS flood-fill 4-arah
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = Math.floor(curr / width);

    // Tetangga 4-arah
    const neighbors = [
      cy > 0 ? curr - width : -1,
      cy < height - 1 ? curr + width : -1,
      cx > 0 ? curr - 1 : -1,
      cx < width - 1 ? curr + 1 : -1
    ];

    for (const nb of neighbors) {
      if (nb >= 0 && !redMask[nb] && !reachableFromEdge[nb]) {
        reachableFromEdge[nb] = 1;
        queue.push(nb);
      }
    }
  }

  // Area bagian dalam (enclosed) adalah piksel bukan merah yang tidak dapat dijangkau dari tepi
  const enclosedMask = new Uint8Array(totalPixels);
  let enclosedCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    if (!redMask[i] && !reachableFromEdge[i]) {
      enclosedMask[i] = 1;
      enclosedCount++;
    }
  }

  // Jika area tertutup memiliki ukuran signifikan (misal > 0.5% area gambar), anggap sebagai kurva tertutup
  const isEnclosed = (enclosedCount / totalPixels) > 0.005;

  return {
    hasRedStrokes: true,
    isEnclosed,
    redMask,
    enclosedMask: isEnclosed ? enclosedMask : null,
    enclosedCount,
    redCount,
    redRatio
  };
}

/**
 * Eksekusi GrabCut menggunakan OpenCV.js (WASM).
 * Mendukung mode otomatis dan mode tanda merah (goresan terbuka maupun kurva tertutup).
 */
export async function executeGrabCutSegmentation(rgbaBuffer, width, height, options = {}) {
  const cv = await getOpenCV();
  if (!cv) {
    throw new Error('MODUL_WASM_UNAVAILABLE: OpenCV.js WASM belum siap atau gagal dimuat.');
  }

  const { isHapus = false, strokeInfo = null } = options;

  // 1. Buat Mat RGBA dan konversi ke BGR 8UC3 (format yang dibutuhkan cv.grabCut)
  const srcRgba = new cv.Mat(height, width, cv.CV_8UC4);
  srcRgba.data.set(rgbaBuffer);

  const srcBgr = new cv.Mat();
  cv.cvtColor(srcRgba, srcBgr, cv.COLOR_RGBA2BGR);

  // 2. Siapkan Mask GrabCut
  const mask = new cv.Mat(height, width, cv.CV_8UC1);
  const bgdModel = new cv.Mat();
  const fgdModel = new cv.Mat();

  let iterCount = 3; // 3-4 iterasi cukup cepat dan akurat
  let note = '';

  if (strokeInfo && strokeInfo.hasRedStrokes) {
    // Mode dengan tanda merah
    if (strokeInfo.isEnclosed && strokeInfo.enclosedMask) {
      // Kurva tertutup (lingkaran/oval)
      // Default: bagian dalam = GC_PR_FGD (objek dipertahankan), luar = GC_PR_BGD, goresan = GC_BGD
      // Mode 'hapus': bagian dalam = GC_BGD (area dibuang), luar = GC_PR_FGD
      const maskData = mask.data;
      const total = width * height;
      for (let i = 0; i < total; i++) {
        if (strokeInfo.redMask[i]) {
          maskData[i] = cv.GC_BGD; // Goresan merah selalu diabaikan/dibuang dari objek
        } else if (strokeInfo.enclosedMask[i]) {
          maskData[i] = isHapus ? cv.GC_BGD : cv.GC_PR_FGD;
        } else {
          maskData[i] = isHapus ? cv.GC_PR_FGD : cv.GC_PR_BGD;
        }
      }
      const rect = new cv.Rect(0, 0, width, height);
      cv.grabCut(srcBgr, mask, rect, bgdModel, fgdModel, iterCount, cv.GC_INIT_WITH_MASK);
      note = isHapus ? 'Seleksi lingkaran: area dalam dibuang' : 'Seleksi lingkaran: area dalam dipertahankan';
    } else {
      // Goresan terbuka (garis / titik)
      // Inisialisasi awal seluruh gambar sebagai probable foreground/background
      const maskData = mask.data;
      const total = width * height;
      // Persegi pembatas dengan margin 3% dari tepi
      const marginX = Math.max(1, Math.floor(width * 0.03));
      const marginY = Math.max(1, Math.floor(height * 0.03));

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          if (x < marginX || x >= width - marginX || y < marginY || y >= height - marginY) {
            maskData[idx] = cv.GC_BGD;
          } else {
            maskData[idx] = cv.GC_PR_FGD;
          }

          if (strokeInfo.redMask[idx]) {
            maskData[idx] = isHapus ? cv.GC_BGD : cv.GC_FGD;
          }
        }
      }
      const rect = new cv.Rect(0, 0, width, height);
      cv.grabCut(srcBgr, mask, rect, bgdModel, fgdModel, iterCount, cv.GC_INIT_WITH_MASK);
      note = isHapus ? 'Tanda merah: area coretan dibuang' : 'Tanda merah: area coretan dipertahankan';
    }
  } else {
    // Mode Otomatis: inisialisasi persegi panjang hampir seluruh gambar (margin 5%)
    const marginX = Math.max(2, Math.floor(width * 0.05));
    const marginY = Math.max(2, Math.floor(height * 0.05));
    const rect = new cv.Rect(marginX, marginY, width - 2 * marginX, height - 2 * marginY);

    cv.grabCut(srcBgr, mask, rect, bgdModel, fgdModel, iterCount, cv.GC_INIT_WITH_RECT);
    note = (strokeInfo && !strokeInfo.hasRedStrokes && strokeInfo.redCount > 0)
      ? 'Tanda merah tidak terdeteksi, memakai mode otomatis'
      : 'Mode otomatis';
  }

  // 3. Haluskan tepian mask (GaussianBlur ringan) agar tepian objek lembut
  const binMask = new cv.Mat(height, width, cv.CV_8UC1);
  const maskData = mask.data;
  const binData = binMask.data;
  const total = width * height;

  for (let i = 0; i < total; i++) {
    const val = maskData[i];
    // Pasti atau kemungkinan foreground (GC_FGD = 1, GC_PR_FGD = 3)
    if (val === cv.GC_FGD || val === cv.GC_PR_FGD) {
      // Pastikan piksel goresan merah tidak pernah tembus ke hasil akhir
      if (strokeInfo && strokeInfo.redMask && strokeInfo.redMask[i]) {
        binData[i] = 0;
      } else {
        binData[i] = 255;
      }
    } else {
      binData[i] = 0;
    }
  }

  const smoothMask = new cv.Mat();
  const ksize = new cv.Size(3, 3);
  cv.GaussianBlur(binMask, smoothMask, ksize, 0, 0, cv.BORDER_DEFAULT);

  // 4. Salin hasil alpha ke output RGBA buffer
  const outRgbaBuffer = Buffer.from(rgbaBuffer);
  const smoothData = smoothMask.data;

  for (let i = 0; i < total; i++) {
    const off = i * 4;
    const alphaVal = smoothData[i];
    outRgbaBuffer[off + 3] = alphaVal;

    // Bersihkan residu goresan merah
    if (strokeInfo && strokeInfo.redMask && strokeInfo.redMask[i]) {
      outRgbaBuffer[off + 3] = 0;
    }
  }

  // Bersihkan memori OpenCV Mat
  srcRgba.delete();
  srcBgr.delete();
  mask.delete();
  bgdModel.delete();
  fgdModel.delete();
  binMask.delete();
  smoothMask.delete();

  return {
    outputRgba: outRgbaBuffer,
    width,
    height,
    note
  };
}

/**
 * Alur utama penghapusan latar belakang gambar (Pipeline Background Remover).
 *
 * @param {Buffer} inputImageBuffer Buffer gambar input (JPG/PNG/WebP)
 * @param {object} options { isHapus: boolean, isSticker: boolean }
 * @returns {Promise<{ pngBuffer: Buffer, note: string }>}
 */
export async function removeBackground(inputImageBuffer, options = {}) {
  // Cek antrean tunggal proses
  if (isBgRemoveBusy) {
    throw new Error('BUSY: Sedang memproses penghapusan latar belakang lain. Silakan tunggu antrean selesai.');
  }

  isBgRemoveBusy = true;
  const timeoutMs = (config.bgremove?.timeoutSec || 60) * 1000;

  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT: Pemrosesan melebihi batas waktu maksimal (60 detik).')), timeoutMs)
    );

    const workPromise = (async () => {
      // 1. Ekstrak gambar input ke raw RGBA (dibatasi maxSide 1024)
      const maxSide = config.bgremove?.maxSide || 1024;
      const decoded = await imageBufferToRawRgba(inputImageBuffer, maxSide);

      // 2. Analisis keberadaan goresan merah / kurva tertutup
      const strokeInfo = analyzeRedStrokes(decoded.buffer, decoded.width, decoded.height);

      // 3. Eksekusi GrabCut
      const result = await executeGrabCutSegmentation(decoded.buffer, decoded.width, decoded.height, {
        isHapus: Boolean(options.isHapus),
        strokeInfo
      });

      // 4. Encode kembali ke PNG Buffer dengan transparansi penuh
      const pngBuffer = await rawRgbaToPngBuffer(result.outputRgba, result.width, result.height);

      return {
        pngBuffer,
        note: result.note
      };
    })();

    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    isBgRemoveBusy = false;
  }
}

export default {
  getOpenCV,
  imageBufferToRawRgba,
  rawRgbaToPngBuffer,
  analyzeRedStrokes,
  executeGrabCutSegmentation,
  removeBackground
};

