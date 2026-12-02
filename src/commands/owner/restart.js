import logger from '../../core/logger.js';

export default {
  name: 'restart',
  aliases: ['reboot', 'restartbot'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Memulai ulang proses bot secara aman (exit code 0 untuk auto-restart Termux/PM2)',
  usage: '/restart',
  cooldown: 10,
  execute: async (ctx) => {
    logger.info(`[Restart] Perintah restart diterima dari Owner: ${ctx.sender}`);

    await ctx.reply(
      '🔄 *MEMULAI ULANG BOT...*\n\n' +
      'Proses bot dihentikan secara aman (exit code 0).\n' +
      'Pengawas auto-restart Termux (`scripts/start.sh`) atau PM2 akan otomatis menyalakan kembali bot dalam ~3 detik.'
    );

    // Beri jeda 1.5 detik agar pesan terkirim ke server WhatsApp sebelum proses keluar
    setTimeout(() => {
      logger.info('[Restart] Keluar dengan kode 0 untuk restart...');
      process.exit(0);
    }, 1500);
  }
};
