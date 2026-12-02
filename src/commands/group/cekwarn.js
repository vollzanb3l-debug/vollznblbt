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
  name: 'cekwarn',
  aliases: ['statuswarn', 'warns', 'cekperingatan'],
  category: 'group',
  groupOnly: true,
  hidden: true,
  description: 'Mengecek jumlah poin peringatan pelanggaran yang aktif di grup',
  usage: '/cekwarn [@user/reply]',
  cooldown: 2,
  execute: async (ctx) => {
    // 1. Target: user yang di-tag/reply, atau diri sendiri jika tanpa argumen
    const targetUser = getTargetUser(ctx) || ctx.sender;
    const userNum = normalizeNumber(targetUser);

    const expiryDays = config.moderation?.warnExpiryDays || 7;
    const { count, history } = db.getGroupWarnings(ctx.groupId, targetUser, expiryDays);

    let text = `📋 *STATUS PERINGATAN GRUP*\n\n`;
    text += `• Pengguna: @${userNum}\n`;
    text += `• Total Peringatan Aktif: *${count}/3*\n`;
    text += `• Masa Kedaluwarsa: *${expiryDays} hari*\n\n`;

    if (count === 0) {
      text += `Status bersih! Pengguna ini belum memiliki catatan pelanggaran aktif ✅`;
    } else {
      text += `*Riwayat Pelanggaran:*\n`;
      history.forEach((h, idx) => {
        const dateStr = new Date(h.timestamp).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        });
        text += `${idx + 1}. [${dateStr}] ${h.reason}\n`;
      });
      text += `\n_Catatan: Peringatan ke-4 akan berakibat dikeluarkan dari grup._`;
    }

    await ctx.reply(text.trim(), {
      mentions: [targetUser]
    });
  }
};
