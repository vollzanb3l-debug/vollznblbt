import presenceService, { formatLocalTime } from '../../services/presence.js';

export default {
  name: 'away',
  aliases: ['afk'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Setel status tidak aktif (away) dengan alasan dan durasi opsional',
  usage: '/away <alasan> [durasi (contoh: 30m, 1j)]',
  cooldown: 2,
  execute: async (ctx) => {
    if (!ctx.args || ctx.args.length === 0) {
      return await ctx.reply(
        '⚠️ Masukkan alasan away.\n\n' +
        'Contoh:\n' +
        '• `/away lagi sholat 30m`\n' +
        '• `/away meeting di kantor 1j`\n' +
        '• `/away istirahat` (tanpa durasi)'
      );
    }

    const fullText = ctx.args.join(' ').trim();

    // Deteksi durasi opsional di akhir teks (contoh: 30m, 1j, 2 jam, 45 menit)
    const durationMatch = fullText.match(/\s+(\d+)\s*(m|menit|j|jam)$/i);
    let durationMs = null;
    let reason = fullText;
    let durationLabel = '';

    if (durationMatch) {
      const amount = parseInt(durationMatch[1], 10);
      const unit = durationMatch[2].toLowerCase();

      if (unit.startsWith('m')) {
        durationMs = amount * 60 * 1000;
        durationLabel = `${amount} menit`;
      } else if (unit.startsWith('j')) {
        durationMs = amount * 60 * 60 * 1000;
        durationLabel = `${amount} jam`;
      }

      reason = fullText.slice(0, durationMatch.index).trim();
    }

    if (!reason) {
      reason = 'Sedang ada urusan';
    }

    // Alasan maksimal 100 karakter
    reason = reason.slice(0, 100);

    const awayData = await presenceService.setAway(reason, durationMs);

    let replyText = `🔕 *Status Away Diatur*\n\n`;
    replyText += `• Alasan: ${awayData.reason}\n`;
    if (awayData.estimatedReturn) {
      replyText += `• Durasi: ${durationLabel}\n`;
      replyText += `• Perkiraan kembali: ${formatLocalTime(awayData.estimatedReturn)}\n`;
    }
    replyText += `\n_Pengguna yang mengetik /on akan diberi tahu status ini._`;

    await ctx.reply(replyText.trim());
  }
};
