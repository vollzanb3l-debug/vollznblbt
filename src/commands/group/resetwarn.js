import db from '../../services/db.js';
import config from '../../../config/default.js';
import { normalizeNumber } from '../../utils/index.js';

function getTargetUser(ctx) {
  const contextInfo = ctx.rawMessage?.message?.extendedTextMessage?.contextInfo;
  if (contextInfo?.participant) {
    return contextInfo.participant;
  }
  if (contextInfo?.mentionedJid && contextInfo.mentionedJid.length > 0) {
    return contextInfo.mentionedJid[0];
  }
  if (ctx.args[0]) {
    const raw = ctx.args[0].replace(/[^0-9]/g, '');
    if (raw.length >= 8) {
      return `${raw}@s.whatsapp.net`;
    }
  }
  return null;
}

export default {
  name: 'resetwarn',
  aliases: ['unwarn', 'hapuswarn'],
  category: 'group',
  groupOnly: true,
  hidden: true,
  description: 'Mereset jumlah poin peringatan anggota grup kembali ke 0',
  usage: '/resetwarn [@user/reply]',
  cooldown: 2,
  execute: async (ctx) => {
    // 1. Validasi hak akses: Hanya Admin grup atau Owner bot
    if (!ctx.isAdmin && !ctx.isOwner) {
      return await ctx.reply('⛔ Perintah ini hanya dapat dijalankan oleh Admin Grup atau Owner bot.');
    }

    // 2. Tentukan target user
    const targetUser = getTargetUser(ctx);
    if (!targetUser) {
      return await ctx.reply(
        `⚠️ Tentukan anggota yang ingin direset peringatannya!\n\n` +
        `• Tag anggota: \`${config.prefix}resetwarn @user\`\n` +
        `• Atau balas (reply) pesan anggota dengan \`${config.prefix}resetwarn\``
      );
    }

    const userNum = normalizeNumber(targetUser);
    await db.resetGroupWarnings(ctx.groupId, targetUser);

    await ctx.reply(`✅ Seluruh poin peringatan untuk @${userNum} di grup ini telah direset ke 0.`, {
      mentions: [targetUser]
    });
  }
};
