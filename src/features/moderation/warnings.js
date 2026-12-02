import config from '../../../config/default.js';
import db from '../../services/db.js';
import cooldown from '../../services/cooldown.js';
import logger from '../../core/logger.js';
import { normalizeNumber } from '../../utils/index.js';
import responder, { normalizeViolationType } from './responder.js';
import kickflow from './kickflow.js';

/**
 * Menangani alur sanksi dan peringatan pelanggaran di grup.
 *
 * @param {object} ctx Context pesan WhatsApp
 * @param {string} reason Alasan pelanggaran (misal: 'kata kasar', 'spam pesan/stiker', 'kirim link terlarang')
 * @param {string} violationLabel Label pelanggaran untuk teks peringatan (misal: 'toxic', 'spam', 'link')
 */
export async function handleViolation(ctx, reason, violationLabel) {
  try {
    // 1. Kebal sanksi: Jangan pernah menindak admin grup, owner bot, atau pesan dari bot sendiri
    if (ctx.isAdmin || ctx.isOwner || ctx.isFromMe) {
      return;
    }

    const normViolation = normalizeViolationType(violationLabel);
    const waveCdSec = config.moderation?.cooldownSec || 30;
    const waveKey = `mod_wave:${ctx.groupId}:${ctx.sender}:${normViolation}`;

    // Abaikan jika user masih dalam masa cooldown gelombang pelanggaran sejenis
    if (cooldown.check(waveKey).onCooldown) {
      logger.debug(`[Moderasi] Mengabaikan pelanggaran '${normViolation}' dari ${ctx.sender} di ${ctx.groupId} karena masih cooldown gelombang.`);
      return;
    }
    cooldown.set(waveKey, waveCdSec);

    const expiryDays = config.moderation?.warnExpiryDays || 7;
    const userNum = ctx.senderNumber || normalizeNumber(ctx.sender);

    // 3. Tambah hitungan peringatan di database (dengan kedaluwarsa 7 hari)
    const warnCount = await db.addGroupWarning(ctx.groupId, ctx.sender, reason, expiryDays, normViolation);
    logger.info(`[Moderasi] ${ctx.sender} di grup ${ctx.groupId} melanggar (${reason}). Peringatan saat ini: ${warnCount}`);

    const isDryRun = Boolean(config.moderation?.dryRun);

    // Hapus pesan pelanggar jika bot adalah admin di grup
    if (ctx.isBotAdmin && ctx.rawMessage?.key) {
      if (isDryRun) {
        logger.debug(`[DRY-RUN] Seharusnya menghapus pesan dari ${ctx.sender} di grup ${ctx.groupId}`);
      } else {
        try {
          await ctx.sock.sendMessage(ctx.groupId, { delete: ctx.rawMessage.key });
        } catch (err) {
          logger.error('[Moderasi] Gagal menghapus pesan pelanggar:', err.message);
        }
      }
    }

    // 4. Pelanggaran 1 - 3: Teguran bertingkat dengan kalimat + stiker acak
    if (warnCount <= 3) {
      await responder.sendModerationReply(ctx, ctx.sender, warnCount, normViolation, {
        n: warnCount,
        max: config.moderation?.maxWarn || 3
      });
      return;
    }

    // 5. Pelanggaran ke-4 (Batas Maksimal): Jalankan alur kickflow
    await kickflow.handleMaxViolation(ctx, ctx.sender, warnCount, normViolation, reason);
  } catch (err) {
    logger.error(`[Moderasi] Error pada handleViolation untuk ${ctx.sender}:`, err.message);
  }
}

export default {
  name: 'warnings',
  category: 'moderation',
  description: 'Pengelola alur sanksi peringatan moderasi grup',
  handleViolation
};
