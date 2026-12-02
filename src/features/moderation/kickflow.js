import config from '../../../config/default.js';
import db from '../../services/db.js';
import cooldown from '../../services/cooldown.js';
import rateLimiter from '../../services/ratelimit.js';
import logger from '../../core/logger.js';
import { checkIsOwner } from '../../core/context.js';
import { normalizeNumber } from '../../utils/index.js';
import responder from './responder.js';

/**
 * Penyimpanan status kick yang tertunda (in-memory saja).
 * Map<string, { timer: NodeJS.Timeout, groupId: string, targetJid: string, violationType: string, reason: string, startedAt: number }>
 * Kunci: `${groupId}:${targetJid}`
 * Jika bot di-restart, otomatis batal dan di-log.
 */
const pendingKicks = new Map();

logger.info('[Kickflow] Inisialisasi antrean pending kicks (memori bersih saat restart).');

/**
 * Batalkan antrean kick yang sedang menunggu jeda waktu.
 *
 * @param {string} groupId ID grup WhatsApp
 * @param {string} targetJid JID pengguna target
 * @returns {boolean} true jika berhasil dibatalkan, false jika tidak ditemukan
 */
export function cancelPendingKick(groupId, targetJid) {
  const key = `${groupId}:${targetJid}`;
  const pending = pendingKicks.get(key);

  if (pending) {
    clearTimeout(pending.timer);
    pendingKicks.delete(key);
    logger.info(`[Kickflow] Kick untuk ${targetJid} di grup ${groupId} berhasil dibatalkan via /batalkick.`);
    return true;
  }

  return false;
}

/**
 * Mengecek apakah ada antrean kick yang sedang menunggu untuk user di grup tertentu.
 */
export function isKickPending(groupId, targetJid) {
  const key = `${groupId}:${targetJid}`;
  return pendingKicks.has(key);
}

/**
 * Menangani pelanggaran batas maksimal (peringatan ke-4 / final)
 *
 * @param {object} ctx Context Baileys
 * @param {string} targetJid JID pelanggar
 * @param {number} warnCount Total peringatan saat ini
 * @param {string} violationType 'toxic', 'spam', 'link'
 * @param {string} reason Alasan pelanggaran
 */
export async function handleMaxViolation(ctx, targetJid, warnCount, violationType, reason) {
  const groupId = ctx.groupId;
  const userNum = normalizeNumber(targetJid);

  // =========================================================================
  // SKENARIO 1: BOT BUKAN ADMIN
  // =========================================================================
  if (!ctx.isBotAdmin) {
    // Batasi laporan maksimal satu kali per pengguna per 10 menit (600 detik)
    const notAdminCdKey = `mod_notadmin:${groupId}:${targetJid}`;
    if (cooldown.check(notAdminCdKey).onCooldown) {
      logger.info(`[Kickflow] Laporan notadmin untuk ${targetJid} di grup ${groupId} masih cooldown 10 menit.`);
      return;
    }
    cooldown.set(notAdminCdKey, 600);

    try {
      // Dapatkan metadata grup untuk mention admin
      let meta = ctx.groupMetadata;
      if (!meta && ctx.sock?.groupMetadata) {
        meta = await ctx.sock.groupMetadata(groupId);
      }

      const participants = meta?.participants || [];
      const admins = participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      const adminMentions = admins.map((a) => a.id);

      // Tambahkan nomor owner bot jika ada
      const extraMentions = [...adminMentions];
      if (config.ownerNumber) {
        const ownerJid = `${normalizeNumber(config.ownerNumber)}@s.whatsapp.net`;
        if (!extraMentions.includes(ownerJid)) {
          extraMentions.push(ownerJid);
        }
      }

      const placeholders = {
        user: `@${userNum}`,
        n: warnCount,
        max: config.moderation?.maxWarn || 3,
        jeda: config.moderation?.kickDelaySec || 30
      };

      const notAdminText = responder.getBotWarningText('notadmin', placeholders);

      await rateLimiter.enqueue(() =>
        ctx.sock.sendMessage(
          groupId,
          {
            text: notAdminText,
            mentions: [targetJid, ...extraMentions]
          },
          { quoted: ctx.rawMessage }
        )
      );

      // Kirim stiker notadmin jika dikonfigurasi dan stiker tersedia (urutan: text -> stiker)
      const notAdminMediaConfig = config.moderation?.media?.notadmin ?? { sticker: true };
      if (notAdminMediaConfig.sticker) {
        try {
          const stickerBuf = await responder.getRandomStickerBuffer('notadmin');
          if (stickerBuf) {
            await rateLimiter.enqueue(() =>
              ctx.sock.sendMessage(groupId, { sticker: stickerBuf })
            );
          }
        } catch (stkErr) {
          logger.error('[Kickflow] Gagal mengirim stiker notadmin:', stkErr.message);
        }
      }

      logger.info(`[Kickflow] Bot bukan admin di ${groupId}, mengirim kalimat notadmin untuk @${userNum}.`);
    } catch (err) {
      logger.error('[Kickflow] Gagal memproses laporan bot non-admin:', err.message);
    }
    return;
  }

  // =========================================================================
  // SKENARIO 2: BOT ADALAH ADMIN
  // =========================================================================
  const kickDelaySec = config.moderation?.kickDelaySec ?? 30;
  const key = `${groupId}:${targetJid}`;

  // Jika sudah ada timer aktif untuk user yang sama, batalkan dulu
  if (pendingKicks.has(key)) {
    const existing = pendingKicks.get(key);
    clearTimeout(existing.timer);
    pendingKicks.delete(key);
  }

  // 1. Kirim pesan "final" + stiker + VN lewat responder (antrean ratelimit)
  await responder.sendModerationReply(ctx, targetJid, 'final', violationType, {
    jeda: kickDelaySec
  });

  logger.info(`[Kickflow] Menjadwalkan kick untuk ${targetJid} di grup ${groupId} dalam ${kickDelaySec} detik.`);

  // 2. Simpan kick tertunda ke memori dan pasang timer
  const timer = setTimeout(async () => {
    pendingKicks.delete(key);

    try {
      // Validasi 1: Ambil data peserta terbaru grup
      let freshMeta;
      try {
        freshMeta = await ctx.sock.groupMetadata(groupId);
      } catch (metaErr) {
        logger.warn(`[Kickflow] Gagal mengambil metadata grup ${groupId}: ${metaErr.message}. Kick dibatalkan.`);
        return;
      }

      // Validasi 2: Pengguna masih anggota grup
      const participant = freshMeta.participants?.find(
        (p) => p.id === targetJid || (userNum && normalizeNumber(p.id) === userNum)
      );
      if (!participant) {
        logger.info(`[Kickflow] Batal kick: Pengguna ${targetJid} sudah tidak ada di grup ${groupId}.`);
        return;
      }

      // Validasi 3: Pengguna bukan admin atau owner
      const isTargetAdmin = participant.admin === 'admin' || participant.admin === 'superadmin';
      const isTargetOwner = checkIsOwner(participant.id);
      if (isTargetAdmin || isTargetOwner) {
        logger.warn(`[Kickflow] Batal kick: Pengguna ${targetJid} memiliki hak istimewa (admin/owner).`);
        return;
      }

      // Validasi 4: Bot masih admin di grup
      const botJid = ctx.sock?.user?.id;
      const botNum = normalizeNumber(botJid || '');
      const botPart = freshMeta.participants?.find(
        (p) => p.id === botJid || (botNum && normalizeNumber(p.id) === botNum)
      );
      const isBotStillAdmin = botPart && (botPart.admin === 'admin' || botPart.admin === 'superadmin');
      if (!isBotStillAdmin) {
        logger.warn(`[Kickflow] Batal kick: Bot bukan lagi admin di grup ${groupId}.`);
        return;
      }

      // Validasi 5: Fitur moderasi masih ON
      const groupFeatures = db.getGroupFeatures(groupId);
      const globalMod = db.getGlobalFeature('moderation');
      if (groupFeatures.moderation === false || globalMod === false) {
        logger.info(`[Kickflow] Batal kick: Fitur moderasi telah dinonaktifkan di grup ${groupId}.`);
        return;
      }

      // Validasi 6: Mode dry-run
      const isDryRun = Boolean(config.moderation?.dryRun);

      if (isDryRun) {
        logger.info(`[DRY-RUN] Seharusnya kick @${userNum} di grup ${groupId} setelah jeda ${kickDelaySec}s.`);
        await rateLimiter.enqueue(() =>
          ctx.sock.sendMessage(
            groupId,
            {
              text: `[DRY-RUN] seharusnya kick @${userNum}`,
              mentions: [participant.id]
            }
          )
        );
        return;
      }

      // Eksekusi kick nyata
      logger.info(`[Kickflow] Mengeksekusi kick ${targetJid} dari grup ${groupId}...`);
      await ctx.sock.groupParticipantsUpdate(groupId, [participant.id], 'remove');

      // Kirim satu kalimat "kicked"
      await responder.sendKickedReply(ctx, participant.id, violationType);
      logger.info(`[Kickflow] Pengguna ${targetJid} berhasil dikeluarkan dari grup ${groupId}.`);
    } catch (err) {
      logger.error(`[Kickflow] Gagal mengeksekusi kick untuk ${targetJid}:`, err.message);
    }
  }, kickDelaySec * 1000);

  pendingKicks.set(key, {
    timer,
    groupId,
    targetJid,
    violationType,
    reason,
    startedAt: Date.now()
  });
}

export default {
  cancelPendingKick,
  isKickPending,
  handleMaxViolation
};
