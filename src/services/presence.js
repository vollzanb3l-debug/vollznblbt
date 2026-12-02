import config from '../../config/default.js';
import db from './db.js';
import logger from '../core/logger.js';

let lastDbSaveTime = 0;
const DB_SAVE_THROTTLE_MS = 30 * 1000; // Maksimal tulis ke DB sekali per 30 detik

/**
 * Format selisih waktu menjadi teks relatif dalam Bahasa Indonesia.
 *
 * @param {number} diffMs Selisih waktu dalam milidetik
 * @returns {string} Contoh: "baru saja", "5 menit yang lalu", "2 jam yang lalu", "1 hari yang lalu"
 */
export function formatRelativeTime(diffMs) {
  const diffSec = Math.floor(Math.max(0, diffMs) / 1000);

  if (diffSec < 60) {
    return 'baru saja';
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} menit yang lalu`;
  }

  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    const sisaMin = diffMin % 60;
    return sisaMin > 0 ? `${diffHour} jam ${sisaMin} menit yang lalu` : `${diffHour} jam yang lalu`;
  }

  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari yang lalu`;
}

/**
 * Format timestamp ke jam dan tanggal lokal sesuai config.timezone.
 *
 * @param {number} timestamp
 * @returns {string}
 */
export function formatLocalTime(timestamp) {
  const tz = config.timezone || 'Asia/Jakarta';
  try {
    const d = new Date(timestamp);
    const dateStr = d.toLocaleDateString('id-ID', {
      timeZone: tz,
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const timeStr = d.toLocaleTimeString('id-ID', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).replace(':', '.');

    // Label zona waktu ramah
    let tzLabel = 'WIB';
    if (tz.includes('Makassar') || tz.includes('Ujung_Pandang')) tzLabel = 'WITA';
    else if (tz.includes('Jayapura')) tzLabel = 'WIT';

    return `${dateStr}, ${timeStr} ${tzLabel}`;
  } catch (err) {
    return new Date(timestamp).toISOString();
  }
}

/**
 * Mencatat aktivitas owner saat menerima pesan.
 *
 * @param {object} ctx Context pesan
 */
export async function recordOwnerActivity(ctx) {
  try {
    // Abaikan pesan dari bot sendiri
    if (ctx.isFromMe) return;

    const now = Date.now();
    const chatType = ctx.isGroup ? 'grup' : 'pribadi';
    const groupName = ctx.isGroup
      ? (ctx.groupMetadata?.subject || 'Grup')
      : null;

    let presence = db.get('ownerPresence');
    if (!presence || typeof presence !== 'object') {
      presence = {};
    }

    presence.lastActive = now;
    presence.chatType = chatType;
    presence.groupName = groupName;

    db.set('ownerPresence', presence);

    // Throttling: tulis ke database disk maksimal sekali per 30 detik
    if (now - lastDbSaveTime >= DB_SAVE_THROTTLE_MS) {
      lastDbSaveTime = now;
      await db.save();
      logger.debug(`[Presence] Data aktivitas owner disimpan ke DB (${chatType})`);
    }
  } catch (err) {
    logger.error('[Presence] Gagal mencatat aktivitas owner:', err.message);
  }
}

/**
 * Mengatur status away manual bagi owner.
 *
 * @param {string} reason Alasan away (maks 100 karakter)
 * @param {number|null} durationMs Durasi dalam milidetik (opsional)
 */
export async function setAway(reason, durationMs = null) {
  const now = Date.now();
  const cleanReason = String(reason || 'Sedang tidak aktif').trim().slice(0, 100);

  let presence = db.get('ownerPresence');
  if (!presence || typeof presence !== 'object') {
    presence = {
      lastActive: now,
      chatType: 'pribadi',
      groupName: null
    };
  }

  presence.away = {
    isAway: true,
    reason: cleanReason,
    startTime: now,
    estimatedReturn: durationMs ? now + durationMs : null
  };

  db.set('ownerPresence', presence);
  lastDbSaveTime = now;
  await db.save();

  logger.info(`[Presence] Status away owner diatur: "${cleanReason}"`);
  return presence.away;
}

/**
 * Menghapus status away owner.
 */
export async function clearAway() {
  const now = Date.now();
  let presence = db.get('ownerPresence');
  if (presence && presence.away) {
    presence.away = null;
    db.set('ownerPresence', presence);
    lastDbSaveTime = now;
    await db.save();
    logger.info('[Presence] Status away owner telah dihapus.');
    return true;
  }
  return false;
}

/**
 * Mendapatkan status keaktifan owner saat ini.
 *
 * @returns {object}
 */
export function getOwnerStatus() {
  const now = Date.now();
  const presence = db.get('ownerPresence');

  if (!presence || !presence.lastActive) {
    return { hasData: false };
  }

  // 1. Periksa status away (apakah masih berlaku atau sudah kedaluwarsa)
  if (presence.away && presence.away.isAway) {
    if (presence.away.estimatedReturn && now >= presence.away.estimatedReturn) {
      // Durasi telah habis: hapus status away otomatis
      presence.away = null;
      db.set('ownerPresence', presence);
      db.save().catch(() => {});
    } else {
      // Away masih aktif
      return {
        hasData: true,
        isAway: true,
        reason: presence.away.reason,
        startTime: presence.away.startTime,
        estimatedReturn: presence.away.estimatedReturn,
        lastActive: presence.lastActive,
        chatType: presence.chatType,
        groupName: presence.groupName
      };
    }
  }

  // 2. Periksa keaktifan berdasarkan jendela waktu aktif
  const activeWindowMin = config.owner?.activeWindowMin ?? 5;
  const activeWindowMs = activeWindowMin * 60 * 1000;
  const diffMs = now - presence.lastActive;
  const isOnline = diffMs <= activeWindowMs;

  return {
    hasData: true,
    isAway: false,
    isOnline,
    lastActive: presence.lastActive,
    chatType: presence.chatType,
    groupName: presence.groupName,
    diffMs
  };
}

/**
 * Inisialisasi langganan presence Baileys jika config.owner.usePresence diaktifkan.
 *
 * @param {object} sock Objek socket Baileys
 */
export function initPresenceSubscription(sock) {
  if (!config.owner?.usePresence) return;
  if (!config.ownerNumber) return;

  const ownerJid = `${String(config.ownerNumber).replace(/[^0-9]/g, '')}@s.whatsapp.net`;

  try {
    if (typeof sock.presenceSubscribe === 'function') {
      sock.presenceSubscribe(ownerJid).catch(() => {});
      logger.info(`[Presence] Berlangganan presence Baileys untuk owner: ${ownerJid}`);
    }

    sock.ev.on('presence.update', (data) => {
      try {
        if (!data || !data.id) return;
        const targetId = data.id.split('@')[0].split(':')[0];
        const ownerClean = config.ownerNumber.replace(/[^0-9]/g, '');

        if (targetId === ownerClean) {
          const presences = data.presences || {};
          const ownerState = presences[data.id]?.lastKnownPresence;

          if (ownerState === 'available') {
            const now = Date.now();
            let presence = db.get('ownerPresence') || {};
            presence.lastActive = now;
            if (!presence.chatType) presence.chatType = 'pribadi';
            db.set('ownerPresence', presence);
            logger.debug('[Presence] Waktu aktif owner diperbarui via Baileys presence (available)');
          }
        }
      } catch (e) {
        // Abaikan error tanpa mengganggu proses
      }
    });
  } catch (err) {
    logger.warn('[Presence] Tidak dapat mengaktifkan langganan presence Baileys:', err.message);
  }
}

export default {
  recordOwnerActivity,
  setAway,
  clearAway,
  getOwnerStatus,
  formatRelativeTime,
  formatLocalTime,
  initPresenceSubscription
};
