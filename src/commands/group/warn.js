import db from '../../services/db.js';
import config from '../../../config/default.js';
import { normalizeNumber, normalizeJid } from '../../utils/index.js';
import { checkIsOwner } from '../../core/context.js';
import responder, { normalizeViolationType } from '../../features/moderation/responder.js';
import kickflow from '../../features/moderation/kickflow.js';

function parseWarnArgs(ctx) {
  let targetUser = null;
  const contextInfo = ctx.rawMessage?.message?.extendedTextMessage?.contextInfo;

  if (contextInfo?.participant) {
    targetUser = contextInfo.participant;
  } else if (contextInfo?.mentionedJid && contextInfo.mentionedJid.length > 0) {
    targetUser = contextInfo.mentionedJid[0];
  }

  const remainingTokens = [];
  for (const token of ctx.args) {
    const numClean = token.replace(/[^0-9]/g, '');
    if (token.startsWith('@') || (numClean.length >= 8 && !targetUser)) {
      if (!targetUser) {
        targetUser = `${numClean}@s.whatsapp.net`;
      }
    } else {
      remainingTokens.push(token.toLowerCase());
    }
  }

  if (!targetUser) {
    return { error: 'NO_TARGET' };
  }

  let violationType = 'kasar';
  let stage = null;
  const validTypes = ['kasar', 'link', 'stiker', 'toxic', 'spam'];

  for (const token of remainingTokens) {
    if (validTypes.includes(token)) {
      violationType = token;
    } else if (/^[1-4]$/.test(token)) {
      stage = parseInt(token, 10);
    } else {
      return { error: 'INVALID_SYNTAX' };
    }
  }

  return { targetUser, violationType, stage };
}

export default {
  name: 'warn',
  aliases: ['peringatan'],
  category: 'group',
  groupOnly: true,
  adminOnly: true,
  hidden: true,
  description: 'Memberi peringatan manual kepada anggota yang melanggar di grup',
  usage: '/warn @user [kasar|link|stiker] [tahap 1-4]',
  cooldown: 2,
  execute: async (ctx) => {
    // 1. Validasi hak akses: Hanya Admin grup atau Owner bot
    if (!ctx.isAdmin && !ctx.isOwner) {
      return await ctx.reply('⛔ Perintah ini hanya dapat dijalankan oleh Admin Grup atau Owner bot.');
    }

    // 2. Parsing argumen
    const parsed = parseWarnArgs(ctx);
    if (parsed.error) {
      return await ctx.reply(
        `⚠️ *Format Perintah Salah*\n\n` +
        `*Penggunaan:*\n` +
        `• \`${config.prefix}warn @user [kasar|link|stiker] [tahap 1-4]\`\n` +
        `• Atau balas pesan: \`${config.prefix}warn [kasar|link|stiker] [tahap 1-4]\`\n\n` +
        `*Contoh:*\n` +
        `• \`${config.prefix}warn @user\` (default: kasar, naik 1 tahap)\n` +
        `• \`${config.prefix}warn @user stiker\`\n` +
        `• \`${config.prefix}warn @user link 3\`\n` +
        `• \`${config.prefix}warn @user kasar 4\``
      );
    }

    const { targetUser, violationType, stage } = parsed;
    const cleanTargetJid = normalizeJid(targetUser);
    const botJid = normalizeJid(ctx.sock?.user?.id || '');

    // 3. Kebal peringatan: Bot, Owner, atau Admin grup
    if (cleanTargetJid === botJid) {
      return await ctx.reply('⛔ Bot tidak dapat memberi peringatan kepada dirinya sendiri.');
    }

    if (checkIsOwner(targetUser)) {
      return await ctx.reply('⛔ Tidak boleh menargetkan Owner bot.');
    }

    const participants = ctx.groupMetadata?.participants || [];
    const targetParticipant = participants.find((p) => normalizeJid(p.id) === cleanTargetJid);
    const isTargetAdmin = targetParticipant?.admin === 'admin' || targetParticipant?.admin === 'superadmin';

    if (isTargetAdmin) {
      return await ctx.reply('⛔ Tidak boleh menargetkan Admin grup.');
    }

    const normViolation = normalizeViolationType(violationType);
    const expiryDays = config.moderation?.warnExpiryDays || 7;

    let finalStage = 1;
    if (stage === null) {
      // Tanpa tahap = naik satu tahap dari hitungan saat ini
      finalStage = await db.addGroupWarning(
        ctx.groupId,
        targetUser,
        `Peringatan manual (${normViolation})`,
        expiryDays,
        normViolation
      );
      if (finalStage > 4) finalStage = 4;
    } else {
      // Dengan tahap = atur hitungan ke tahap itu
      finalStage = stage;
      await db.setGroupWarningStage(
        ctx.groupId,
        targetUser,
        stage,
        `Peringatan manual (${normViolation})`,
        expiryDays,
        normViolation
      );
    }

    // 4. Eksekusi pengiriman pesan peringatan sesuai tahap
    if (finalStage <= 3) {
      await responder.sendModerationReply(ctx, targetUser, finalStage, normViolation, {
        n: finalStage,
        max: config.moderation?.maxWarn || 3
      });
      return;
    }

    // Tahap 4 = menjalankan alur kickflow
    await kickflow.handleMaxViolation(
      ctx,
      targetUser,
      finalStage,
      normViolation,
      `Peringatan manual tahap 4 (${normViolation})`
    );
  }
};
