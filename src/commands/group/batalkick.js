import { cancelPendingKick } from '../../features/moderation/kickflow.js';
import { normalizeNumber } from '../../utils/index.js';

export default {
  name: 'batalkick',
  aliases: ['cancelkick'],
  category: 'group',
  groupOnly: true,
  adminOnly: true,
  hidden: true,
  description: 'Batalkan proses kick yang sedang menunggu jeda',
  usage: '/batalkick @user',
  cooldown: 3,
  execute: async (ctx) => {
    // 1. Dapatkan target JID dari mention, pesan yang dibalas (quoted), atau argumen
    let targetJid = null;

    if (ctx.mentions && ctx.mentions.length > 0) {
      targetJid = ctx.mentions[0];
    } else {
      const quoted = ctx.rawMessage?.message?.extendedTextMessage?.contextInfo;
      if (quoted?.participant) {
        targetJid = quoted.participant;
      } else if (ctx.args && ctx.args[0]) {
        const cleanArg = ctx.args[0].replace(/[@\s+-]/g, '');
        if (/^\d{8,16}$/.test(cleanArg)) {
          targetJid = `${cleanArg}@s.whatsapp.net`;
        }
      }
    }

    if (!targetJid) {
      return await ctx.reply(
        '⚠️ Sebutkan atau tag pengguna yang ingin dibatalkan kick-nya.\n' +
        'Contoh: `/batalkick @user` atau balas pesan pengguna dengan `/batalkick`.'
      );
    }

    const userNum = normalizeNumber(targetJid);

    // 2. Batalkan kick yang tertunda melalui kickflow
    const isCancelled = cancelPendingKick(ctx.groupId, targetJid);

    if (isCancelled) {
      return await ctx.reply(
        `✅ Berhasil membatalkan proses kick untuk @${userNum}. Pengguna tidak akan dikeluarkan.`,
        { mentions: [targetJid] }
      );
    } else {
      return await ctx.reply(
        `ℹ️ Tidak ada proses kick yang sedang menunggu untuk @${userNum}.`,
        { mentions: [targetJid] }
      );
    }
  }
};
