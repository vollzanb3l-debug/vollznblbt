import presenceService from '../../services/presence.js';

export default {
  name: 'back',
  aliases: ['kembali'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Hapus status away dan tandai owner kembali aktif',
  usage: '/back',
  cooldown: 2,
  execute: async (ctx) => {
    const isCleared = await presenceService.clearAway();

    if (isCleared) {
      await ctx.reply('✅ Status away berhasil dihapus. Owner ditandai kembali aktif.');
    } else {
      await ctx.reply('ℹ️ Anda saat ini tidak sedang dalam status away.');
    }
  }
};
