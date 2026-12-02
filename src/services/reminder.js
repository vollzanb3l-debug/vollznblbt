/**
 * services/reminder.js
 * Scheduler dan utilitas manajemen pengingat otomatis (/reminder).
 * Memantau pengingat jatuh tempo setiap 20-30 detik dan mengirimkannya via antrean ratelimit.
 * Mendukung pengingat berulang (xN tiap <durasi>) dan penghentian otomatis via quote reply / stop.
 */

import config from '../../config/default.js';
import db from './db.js';
import rateLimiter from './ratelimit.js';
import logger from '../core/logger.js';
import { normalizeNumber } from '../utils/index.js';

let schedulerInterval = null;
let currentSock = null;
let schedulerStartTime = 0;

/**
 * Mengurai durasi interval (contoh: 2m, 120s, 1j, 2 menit, 60 detik).
 *
 * @param {string} raw
 * @returns {number | null} Durasi dalam detik
 */
export function parseDurationToSeconds(raw) {
  if (!raw) return null;
  const match = String(raw).trim().match(/^(\d+)\s*(s|dtk|detik|m|min|menit|j|jam)?$/i);
  if (!match) return null;

  const num = parseInt(match[1], 10);
  const unit = (match[2] || '').toLowerCase();

  if (unit.startsWith('j')) {
    return num * 3600;
  }
  if (unit.startsWith('m')) {
    return num * 60;
  }
  if (unit.startsWith('s') || unit.startsWith('d')) {
    return num;
  }

  // Jika tanpa satuan
  return num < 60 ? num * 60 : num;
}

/**
 * Mengurai waktu (jam & menit) di akhir teks input.
 * Mendukung format: 10.30, 10:30, jam 10.30, jam 10:30.
 *
 * @param {string} input - Teks input dari pengguna
 * @returns {{ hour: number, minute: number, text: string, rawMatch: string } | null}
 */
export function extractTimeFromEnd(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = trimmed.match(/(?:^|\s+)(?:jam\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)$/i);
  if (!match) return null;

  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const text = trimmed.slice(0, match.index).trim();
  return {
    hour,
    minute,
    text,
    rawMatch: match[0].trim()
  };
}

/**
 * Mengurai parameter tambahan pengulangan: [xN] dan [tiap <durasi>].
 * Sintaks: <teks> <jam> [xN] [tiap <durasi>]
 *
 * @param {string} input - Seluruh input teks
 * @returns {object}
 */
export function parseReminderArgs(input) {
  if (!input || typeof input !== 'string') {
    return {
      reminderText: '',
      hour: undefined,
      minute: undefined,
      totalCount: 1,
      intervalSec: config.reminder?.defaultIntervalSec || 120,
      hasExplicitRepeat: false,
      hasExplicitInterval: false,
      invalidRepeat: false,
      invalidInterval: false
    };
  }

  let text = input.trim();
  let totalCount = 1;
  let hasExplicitRepeat = false;
  let intervalSec = config.reminder?.defaultIntervalSec || 120;
  let hasExplicitInterval = false;
  let invalidRepeat = false;
  let invalidInterval = false;

  const maxRepeat = config.reminder?.maxRepeat || 10;
  const minInterval = config.reminder?.minIntervalSec || 60;

  // 1. Ekstrak "tiap <durasi>" di posisi manapun pada bagian akhir
  const intervalMatch = text.match(/(?:^|\s+)tiap\s+(\d+\s*(?:s|dtk|detik|m|min|menit|j|jam)?)(?:\s+|$)/i);
  if (intervalMatch) {
    hasExplicitInterval = true;
    const sec = parseDurationToSeconds(intervalMatch[1]);
    if (sec !== null) {
      if (sec < minInterval) {
        invalidInterval = true;
      } else {
        intervalSec = sec;
      }
    } else {
      invalidInterval = true;
    }
    // Hapus bagian "tiap ..." dari teks
    text = (text.slice(0, intervalMatch.index) + ' ' + text.slice(intervalMatch.index + intervalMatch[0].length)).trim();
  }

  // 2. Ekstrak "xN" (misal: x5, x10)
  const repeatMatch = text.match(/(?:^|\s+)x(\d+)(?:\s+|$)/i);
  if (repeatMatch) {
    hasExplicitRepeat = true;
    const count = parseInt(repeatMatch[1], 10);
    if (count < 1 || count > maxRepeat) {
      invalidRepeat = true;
    } else {
      totalCount = count;
    }
    // Hapus bagian "xN" dari teks
    text = (text.slice(0, repeatMatch.index) + ' ' + text.slice(repeatMatch.index + repeatMatch[0].length)).trim();
  }

  // 3. Ekstrak waktu di akhir teks
  const timeExtracted = extractTimeFromEnd(text);

  return {
    reminderText: timeExtracted ? timeExtracted.text : text,
    hour: timeExtracted ? timeExtracted.hour : undefined,
    minute: timeExtracted ? timeExtracted.minute : undefined,
    totalCount,
    intervalSec,
    hasExplicitRepeat,
    hasExplicitInterval,
    invalidRepeat,
    invalidInterval
  };
}

/**
 * Menghitung waktu jatuh tempo UTC berdasarkan jam dan menit pada zona waktu config.timezone.
 * Jika jam pada hari ini sudah lewat, otomatis dijadwalkan untuk besok.
 *
 * @param {number} hour - Jam (0-23)
 * @param {number} minute - Menit (0-59)
 * @param {string} tz - Zona waktu (default config.timezone / 'Asia/Jakarta')
 * @returns {{ targetUtcMs: number, targetUtcIso: string, isTomorrow: boolean, timeFormatted: string }}
 */
export function calculateDueTime(hour, minute, tz = config.timezone || 'Asia/Jakarta') {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false
  });

  const parts = {};
  for (const p of fmt.formatToParts(now)) {
    parts[p.type] = p.value;
  }

  const curY = parseInt(parts.year, 10);
  const curM = parseInt(parts.month, 10);
  const curD = parseInt(parts.day, 10);
  const curH = parseInt(parts.hour, 10) % 24;
  const curMin = parseInt(parts.minute, 10);

  let isTomorrow = false;
  if (hour < curH || (hour === curH && minute <= curMin)) {
    isTomorrow = true;
  }

  const targetDay = isTomorrow ? curD + 1 : curD;
  const testDate = new Date(Date.UTC(curY, curM - 1, targetDay, hour, minute, 0));

  const tzParts = {};
  for (const p of fmt.formatToParts(testDate)) {
    tzParts[p.type] = p.value;
  }

  const asTzUtc = Date.UTC(
    parseInt(tzParts.year, 10),
    parseInt(tzParts.month, 10) - 1,
    parseInt(tzParts.day, 10),
    parseInt(tzParts.hour, 10) % 24,
    parseInt(tzParts.minute, 10),
    parseInt(tzParts.second, 10)
  );

  const offsetMs = asTzUtc - testDate.getTime();
  const targetUtcMs = testDate.getTime() - offsetMs;
  const timeFormatted = `${String(hour).padStart(2, '0')}.${String(minute).padStart(2, '0')}`;

  return {
    targetUtcMs,
    targetUtcIso: new Date(targetUtcMs).toISOString(),
    isTomorrow,
    timeFormatted
  };
}

/**
 * Memformat interval detik ke teks ramah (contoh: 2m, 90s).
 *
 * @param {number} sec
 * @returns {string}
 */
export function formatIntervalLabel(sec) {
  if (!sec) return '2m';
  if (sec % 60 === 0) {
    return `${sec / 60}m`;
  }
  return `${sec}s`;
}

/**
 * Memformat timestamp jatuh tempo ke teks tampilan untuk /reminder list.
 */
export function formatReminderDisplay(reminder, tz = config.timezone || 'Asia/Jakarta') {
  const dueTimestamp = reminder.dueTimestamp;
  const date = new Date(dueTimestamp);
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const timeStr = timeFmt.format(date).replace(':', '.');

  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  });

  const isToday = dateFmt.format(now) === dateFmt.format(date);
  const dayLabel = isToday ? 'hari ini' : 'besok';

  let base = `${timeStr} WIB (${dayLabel})`;

  if (reminder.totalCount && reminder.totalCount > 1) {
    const cur = reminder.currentCount || 1;
    const remaining = reminder.totalCount - cur + 1;
    const intervalStr = formatIntervalLabel(reminder.intervalSec);
    base += ` [sisa ${remaining}x lagi, tiap ${intervalStr}]`;
  }

  return base;
}

/**
 * Mengambil semua daftar pengingat dari database.
 */
export function getAllReminders() {
  const list = db.get('reminders', []);
  return Array.isArray(list) ? list : [];
}

/**
 * Mengambil daftar pengingat milik satu pengguna tertentu.
 */
export function getUserReminders(userId) {
  if (!userId) return [];
  const all = getAllReminders();
  const userNum = normalizeNumber(userId);
  return all.filter((r) => {
    return r.pengguna === userId || (userNum && normalizeNumber(r.pengguna) === userNum);
  });
}

/**
 * Menambahkan data pengingat baru ke database.
 */
export async function addReminder(reminder) {
  const all = getAllReminders();
  all.push(reminder);
  db.set('reminders', all);
  await db.save();
}

/**
 * Menghapus pengingat dari database berdasarkan ID uniknya.
 */
export async function deleteReminderById(id) {
  const all = getAllReminders();
  const filtered = all.filter((r) => r.id !== id);
  db.set('reminders', filtered);
  await db.save();
  return filtered.length < all.length;
}

/**
 * Memeriksa daftar pengingat dan mengirimkan yang sudah jatuh tempo ke chat masing-masing.
 * Menangani pengulangan berulang, pencegahan flooding saat bot mati lama, dan update DB.
 */
export async function checkDueReminders() {
  if (!currentSock) return;

  const now = Date.now();
  const all = getAllReminders();
  if (all.length === 0) return;

  const dueList = [];
  const remainingList = [];

  for (const item of all) {
    if (item.dueTimestamp <= now) {
      dueList.push(item);
    } else {
      remainingList.push(item);
    }
  }

  if (dueList.length === 0) return;

  // Pisahkan dulu dari database agar tidak dieksekusi berulang jika proses lama
  db.set('reminders', remainingList);
  await db.save();

  const toKeepInDb = [];

  for (const item of dueList) {
    try {
      const isGroup = String(item.chat || '').endsWith('@g.us');
      // Jika waktu jatuh tempo terjadi sebelum bot menyala (atau lewat > 90 detik), tandai terlambat
      const isLate = item.dueTimestamp < schedulerStartTime || (now - item.dueTimestamp > 90000);
      const mentionNum = item.pengguna ? normalizeNumber(item.pengguna) : '';
      const mentionText = (isGroup && mentionNum) ? `@${mentionNum} ` : '';
      const lateTag = isLate ? ' (terlambat)' : '';

      const total = item.totalCount || 1;
      const current = item.currentCount || 1;

      // Format teks: "⏰ Pengingat (2/5): <teks>" jika total > 1, atau "⏰ Pengingat: <teks>" jika 1x
      const countTag = total > 1 ? ` (${current}/${total})` : '';
      const messageText = `${mentionText}⏰ Pengingat${countTag}: ${item.teks}${lateTag}`;

      const sentMsg = await rateLimiter.enqueue(() =>
        currentSock.sendMessage(item.chat, {
          text: messageText,
          mentions: (isGroup && item.pengguna) ? [item.pengguna] : []
        })
      );

      const sentStanzaId = sentMsg?.key?.id || null;

      logger.info(
        `[Reminder] Terkirim ke ${item.chat} (${item.pengguna}): "${item.teks}"${countTag}${lateTag}`
      );

      // Evaluasi apakah pengingat berulang perlu dijadwalkan kembali
      if (current < total) {
        const intervalSec = item.intervalSec || config.reminder?.defaultIntervalSec || 120;
        const nextDue = now + (intervalSec * 1000);

        item.currentCount = current + 1;
        item.dueTimestamp = nextDue;
        item.waktuJatuhTempoUtc = new Date(nextDue).toISOString();
        if (sentStanzaId) {
          item.lastMessageId = sentStanzaId;
        }

        toKeepInDb.push(item);
        logger.debug(
          `[Reminder] Pengulangan berikutnya (${item.currentCount}/${total}) untuk id ${item.id} dijadwalkan pada ${new Date(nextDue).toISOString()}`
        );
      } else {
        logger.info(`[Reminder] Pengingat id ${item.id} selesai setelah ${total} pengiriman.`);
      }
    } catch (err) {
      logger.error(`[Reminder] Gagal memproses pengingat id ${item.id} ke ${item.chat}:`, err.message);
      // Jika gagal kirim, tetap pertahankan agar tidak hilang
      toKeepInDb.push(item);
    }
  }

  if (toKeepInDb.length > 0) {
    const currentReminders = getAllReminders();
    db.set('reminders', [...currentReminders, ...toKeepInDb]);
    await db.save();
  }
}

/**
 * Hook router untuk memeriksa apakah pesan masuk merupakan balasan (quote reply)
 * terhadap pesan pengingat terakhir dari pembuatnya.
 * Jika cocok, pengingat berulang dihentikan otomatis.
 *
 * @param {object} ctx Context pesan WhatsApp
 * @returns {Promise<boolean>} true jika pengingat berhasil dihentikan via reply
 */
export async function handleReminderQuoteReply(ctx) {
  try {
    const rawMsg = ctx.rawMessage?.message;
    if (!rawMsg) return false;

    // Ambil stanzaId pesan yang di-quote
    const contextInfo =
      rawMsg.extendedTextMessage?.contextInfo ||
      rawMsg.imageMessage?.contextInfo ||
      rawMsg.videoMessage?.contextInfo ||
      rawMsg.stickerMessage?.contextInfo ||
      rawMsg.audioMessage?.contextInfo ||
      rawMsg[Object.keys(rawMsg)[0]]?.contextInfo;

    const quotedStanzaId = contextInfo?.stanzaId;
    if (!quotedStanzaId) return false;

    const all = getAllReminders();
    const matchIndex = all.findIndex((r) => r.lastMessageId === quotedStanzaId);
    if (matchIndex === -1) return false;

    const reminder = all[matchIndex];

    // Hanya pembuat pengingat yang dapat menghentikannya melalui quote balasan
    const senderClean = normalizeNumber(ctx.sender);
    const creatorClean = normalizeNumber(reminder.pengguna);
    if (senderClean !== creatorClean) {
      return false;
    }

    // Hapus pengingat dari database
    all.splice(matchIndex, 1);
    db.set('reminders', all);
    await db.save();

    logger.info(`[Reminder] Pengingat id ${reminder.id} ("${reminder.teks}") berhasil dihentikan oleh pembuat via balasan.`);

    await ctx.reply(
      `✅ Pengingat untuk "${reminder.teks}" telah dihentikan karena kamu sudah membalas pesannya.`
    );
    return true;
  } catch (err) {
    logger.error('[Reminder] Gagal memproses hook quote reply reminder:', err.message);
    return false;
  }
}

/**
 * Menjalankan scheduler pengingat berulang setiap 25 detik saat koneksi WA aktif.
 */
export function startReminderScheduler(sock) {
  currentSock = sock;
  schedulerStartTime = Date.now();

  if (schedulerInterval) {
    clearInterval(schedulerInterval);
  }

  logger.info('[Reminder] Scheduler pengingat aktif (interval 25 detik).');

  // Segera periksa pengingat yang tertunda/jatuh tempo saat bot offline
  checkDueReminders().catch((err) => {
    logger.warn('[Reminder] Gagal pemeriksaan awal jatuh tempo:', err.message);
  });

  schedulerInterval = setInterval(() => {
    checkDueReminders().catch((err) => {
      logger.warn('[Reminder] Gagal pemeriksaan berkala jatuh tempo:', err.message);
    });
  }, 25000);

  if (schedulerInterval.unref) {
    schedulerInterval.unref();
  }
}

/**
 * Menghentikan scheduler pengingat.
 */
export function stopReminderScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  currentSock = null;
  logger.info('[Reminder] Scheduler pengingat dihentikan.');
}

export default {
  parseDurationToSeconds,
  extractTimeFromEnd,
  parseReminderArgs,
  calculateDueTime,
  formatIntervalLabel,
  formatReminderDisplay,
  getAllReminders,
  getUserReminders,
  addReminder,
  deleteReminderById,
  checkDueReminders,
  handleReminderQuoteReply,
  startReminderScheduler,
  stopReminderScheduler
};
