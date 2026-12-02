import presenceService, { formatRelativeTime, formatLocalTime } from '../../services/presence.js';

export default {
  name: 'on',
  aliases: ['cekowner'],
  category: 'general',
  description: 'Cek owner aktif atau tidak',
  usage: '/on',
  cooldown: 30, // Cooldown 30 detik per pengguna
  execute: async (ctx) => {
    try {
      const now = Date.now();
      const status = presenceService.getOwnerStatus();

      // D. Jika belum ada data aktivitas
      if (!status.hasData) {
        return await ctx.reply('Belum ada data aktivitas owner');
      }

      // 1. Kondisi: Owner sedang away (tidak aktif secara manual)
      if (status.isAway) {
        const sejakKapan = formatRelativeTime(now - status.startTime);
        const terakhirAktif = formatRelativeTime(now - status.lastActive);

        let replyText = `🔕 *Owner sedang tidak aktif*\n`;
        replyText += `• Alasan: ${status.reason}\n`;
        replyText += `• Sejak: ${sejakKapan}\n`;

        if (status.estimatedReturn) {
          const sisaMs = status.estimatedReturn - now;
          let sisaWaktu = '';
          if (sisaMs > 0) {
            const sisaMin = Math.ceil(sisaMs / (60 * 1000));
            sisaWaktu = sisaMin >= 60
              ? ` (sekitar ${(sisaMin / 60).toFixed(1)} jam lagi)`
              : ` (sekitar ${sisaMin} menit lagi)`;
          }
          replyText += `• Perkiraan kembali: ${formatLocalTime(status.estimatedReturn)}${sisaWaktu}\n`;
        }

        replyText += `• Terakhir aktif: ${terakhirAktif}`;
        return await ctx.reply(replyText.trim());
      }

      // 2. Kondisi: Owner sedang aktif (aktivitas <= activeWindowMin)
      if (status.isOnline) {
        return await ctx.reply('🟢 Owner sedang aktif');
      }

      // 3. Kondisi: Owner tidak aktif (di luar window aktif)
      const terakhirAktif = formatRelativeTime(now - status.lastActive);
      const lokasiChat = status.chatType === 'grup'
        ? `Grup (${status.groupName || 'WhatsApp'})`
        : 'Chat Pribadi';

      let replyText = `🟡 *Owner terakhir aktif ${terakhirAktif}*\n`;
      replyText += `• Waktu: ${formatLocalTime(status.lastActive)}\n`;
      replyText += `• Asal aktivitas: ${lokasiChat}`;

      return await ctx.reply(replyText.trim());
    } catch (err) {
      return await ctx.reply('Belum ada data aktivitas owner');
    }
  }
};
