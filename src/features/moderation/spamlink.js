import config from '../../../config/default.js';
import { handleViolation } from './warnings.js';

const LINK_REGEX = /((https?:\/\/)|(www\.))[^\s/$.?#].[^\s]*/gi;
const DOMAIN_REGEX = /^(?:https?:\/\/)?(?:www\.)?([^/:]+)/i;

// In-memory sliding window tracker untuk pesan link per user per grup
const linkTracker = new Map();

export default {
  name: 'antilink',
  category: 'moderation',
  description: 'Pendeteksi tautan / link dengan proteksi whitelist domain dan toleransi batas waktu',
  enabled: true,
  execute: async (ctx) => {
    // 1. Kebal sanksi: admin, owner, bot sendiri
    if (ctx.isAdmin || ctx.isOwner || ctx.isFromMe) return;
    if (!ctx.isGroup || !ctx.groupId || !ctx.sender) return;
    if (!ctx.text) return;

    // 2. Deteksi apakah pesan mengandung URL / link
    const matches = ctx.text.match(LINK_REGEX);
    if (!matches || matches.length === 0) return;

    const whitelist = (config.moderation?.whitelistDomains || []).map((d) => d.toLowerCase());

    // 3. Periksa setiap link yang ditemukan terhadap daftar whitelist
    let hasForbiddenLink = false;

    for (const rawUrl of matches) {
      const domainMatch = rawUrl.match(DOMAIN_REGEX);
      const domain = domainMatch ? domainMatch[1].toLowerCase() : '';

      const isWhitelisted = whitelist.some((allowed) => {
        return domain === allowed || domain.endsWith(`.${allowed}`);
      });

      if (!isWhitelisted) {
        hasForbiddenLink = true;
        break;
      }
    }

    if (!hasForbiddenLink) return;

    // 4. Toleransi sliding window: config.moderation.link = { max: 3, windowSec: 30 }
    // Lebih dari 3 pesan link dalam 30 detik memicu peringatan (pesan ke-4). Jeda mereset.
    const max = config.moderation?.link?.max ?? 3;
    const windowSec = config.moderation?.link?.windowSec ?? 30;
    const windowMs = windowSec * 1000;
    const now = Date.now();

    const trackerKey = `${ctx.groupId}:${ctx.sender}`;
    let timestamps = linkTracker.get(trackerKey) || [];

    // Filter pesan link yang masih dalam rentang windowSec
    timestamps = timestamps.filter((ts) => now - ts < windowMs);
    timestamps.push(now);
    linkTracker.set(trackerKey, timestamps);

    if (timestamps.length > max) {
      linkTracker.delete(trackerKey);
      await handleViolation(ctx, 'kirim link terlarang', 'link');
    }
  }
};
