/**
 * services/pending.js
 * Manajemen sesi pilihan interaktif pengguna (downloader dll).
 * Aturan: Satu sesi pending per pengguna per chat, kedaluwarsa 2 menit sejak pesan terakhir bot,
 * memberi tahu pengguna saat kedaluwarsa, dihapus setelah selesai/gagal/batal.
 */

import fs from 'fs';
import logger from '../core/logger.js';

class PendingService {
  constructor() {
    this.pendingMap = new Map();
  }

  _makeKey(chatId, userId) {
    if (!userId) return String(chatId);
    return `${chatId}:${userId}`;
  }

  _cleanupFile(filePath) {
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.debug(`[PendingService] Berkas sementara berhasil dibersihkan: ${filePath}`);
      }
    } catch (err) {
      logger.warn(`[PendingService] Gagal membersihkan berkas (${filePath}):`, err.message);
    }
  }

  /**
   * Menyimpan sesi pending pengguna per chat dengan timer otomatis 2 menit.
   * @param {string} chatId - ID Obrolan / remoteJid
   * @param {string} userId - JID pengguna pengirim
   * @param {object} data - Data sesi pending (url, stage, options, onExpire, dll)
   * @param {number} ttlMs - Masa kedaluwarsa milidetik (default 2 menit)
   */
  set(chatId, userId, data, ttlMs = 2 * 60 * 1000) {
    const key = this._makeKey(chatId, userId);
    this.clear(chatId, userId);

    const timer = setTimeout(async () => {
      const current = this.pendingMap.get(key);
      this.pendingMap.delete(key);
      if (current) {
        if (current.filePath) {
          this._cleanupFile(current.filePath);
        }
        if (typeof current.onExpire === 'function') {
          try {
            await current.onExpire();
          } catch (err) {
            logger.warn(`[PendingService] Gagal menjalankan onExpire untuk ${key}:`, err.message);
          }
        }
      }
    }, ttlMs);

    if (timer.unref) {
      timer.unref();
    }

    this.pendingMap.set(key, {
      ...data,
      chatId,
      userId,
      expiresAt: Date.now() + ttlMs,
      timer
    });
  }

  /**
   * Mengambil sesi pending pengguna jika belum kedaluwarsa.
   * @param {string} chatId
   * @param {string} userId
   * @returns {object|null}
   */
  get(chatId, userId) {
    const key = this._makeKey(chatId, userId);
    const item = this.pendingMap.get(key);
    if (!item) return null;

    if (Date.now() > item.expiresAt) {
      this.clear(chatId, userId);
      return null;
    }

    return item;
  }

  /**
   * Memperbarui timer kedaluwarsa 2 menit sejak pesan terakhir bot (misal saat berganti tahap).
   * @param {string} chatId
   * @param {string} userId
   * @param {object} updates - Objek pembaruan data
   * @param {number} ttlMs
   */
  update(chatId, userId, updates = {}, ttlMs = 2 * 60 * 1000) {
    const key = this._makeKey(chatId, userId);
    const existing = this.pendingMap.get(key);
    if (!existing) return;

    if (existing.timer) {
      clearTimeout(existing.timer);
    }

    const merged = { ...existing, ...updates };

    const timer = setTimeout(async () => {
      const current = this.pendingMap.get(key);
      this.pendingMap.delete(key);
      if (current) {
        if (current.filePath) {
          this._cleanupFile(current.filePath);
        }
        if (typeof current.onExpire === 'function') {
          try {
            await current.onExpire();
          } catch (err) {
            logger.warn(`[PendingService] Gagal menjalankan onExpire untuk ${key}:`, err.message);
          }
        }
      }
    }, ttlMs);

    if (timer.unref) {
      timer.unref();
    }

    this.pendingMap.set(key, {
      ...merged,
      expiresAt: Date.now() + ttlMs,
      timer
    });
  }

  /**
   * Menghapus sesi pending pengguna secara instan dan membersihkan timer serta berkas jika ada.
   * @param {string} chatId
   * @param {string} userId
   * @param {object} options { cleanupFile: boolean }
   */
  clear(chatId, userId, { cleanupFile = true } = {}) {
    const key = this._makeKey(chatId, userId);
    const item = this.pendingMap.get(key);
    if (item) {
      if (item.timer) {
        clearTimeout(item.timer);
      }
      if (cleanupFile && item.filePath) {
        this._cleanupFile(item.filePath);
      }
    }
    this.pendingMap.delete(key);
  }
}

export const pendingService = new PendingService();
export default pendingService;
