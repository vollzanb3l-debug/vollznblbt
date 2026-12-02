import config from '../../../config/default.js';
import { handleViolation } from './warnings.js';

// In-memory sliding window tracker untuk stiker per user per grup
const stickerTracker = new Map();

export default {
  name: 'antispam',
  category: 'moderation',
  description: 'Pendeteksi spam stiker melebihi batas toleransi waktu',
  enabled: true,
  execute: async (ctx) => {
    // 1. Kebal sanksi: admin, owner, bot sendiri
    if (ctx.isAdmin || ctx.isOwner || ctx.isFromMe) return;
    if (!ctx.isGroup || !ctx.groupId || !ctx.sender) return;

    // 2. Hanya deteksi jika pesan adalah stiker
    if (!ctx.isSticker) return;

    // 3. Toleransi: config.moderation.stiker = { max: 5, windowSec: 20 }
    // Lebih dari 5 stiker dalam 20 detik memicu peringatan (stiker ke-6). Jeda mereset.
    const max = config.moderation?.stiker?.max ?? 5;
    const windowSec = config.moderation?.stiker?.windowSec ?? 20;
    const windowMs = windowSec * 1000;
    const now = Date.now();

    const trackerKey = `${ctx.groupId}:${ctx.sender}`;
    let timestamps = stickerTracker.get(trackerKey) || [];

    // Filter stiker yang masih dalam rentang waktu windowSec
    timestamps = timestamps.filter((ts) => now - ts < windowMs);
    timestamps.push(now);
    stickerTracker.set(trackerKey, timestamps);

    // Jika jumlah stiker dalam rentang waktu melebihi batas (stiker ke-6)
    if (timestamps.length > max) {
      stickerTracker.delete(trackerKey);
      await handleViolation(ctx, 'spam stiker', 'stiker');
    }
  }
};
