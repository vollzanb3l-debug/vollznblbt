import config from '../../../config/default.js';
import loader from '../../core/loader.js';

export default {
  name: 'owner',
  aliases: ['ownermenu', 'menuowner'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Daftar semua perintah khusus pemilik bot',
  usage: '/owner',
  cooldown: 3,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';

    // 1. Kumpulkan seluruh perintah khusus owner secara dinamis
    const ownerCommands = [];
    const seen = new Set();

    for (const cmd of loader.commands.values()) {
      if ((cmd.category === 'owner' || cmd.ownerOnly) && !seen.has(cmd.name)) {
        seen.add(cmd.name);
        ownerCommands.push(cmd);
      }
    }

    // 2. Urutkan secara alfabetis berdasarkan nama command
    ownerCommands.sort((a, b) => a.name.localeCompare(b.name));

    // 3. Susun teks balasan
    let text = `👑 *MENU KHUSUS OWNER (PEMILIK BOT)*\n\n`;
    text += `Daftar perintah pemeliharaan & kontrol sistem:\n\n`;

    for (const cmd of ownerCommands) {
      const usageText = cmd.usage || `${prefix}${cmd.name}`;
      const descText = cmd.description || 'Tidak ada deskripsi';
      text += `• *${prefix}${cmd.name}*\n`;
      text += `  Penggunaan: \`${usageText}\`\n`;
      text += `  Fungsi: ${descText}\n`;
      if (cmd.aliases && cmd.aliases.length > 0) {
        text += `  Alias: ${cmd.aliases.map((a) => `${prefix}${a}`).join(', ')}\n`;
      }
      text += `\n`;
    }

    text += `_Total: ${ownerCommands.length} perintah khusus owner._\n`;
    text += `_Catatan: Perintah di atas tersembunyi dari menu publik._`;

    await ctx.reply(text.trim());
  }
};
