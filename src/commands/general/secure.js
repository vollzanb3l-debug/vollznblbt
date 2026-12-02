import config from '../../../config/default.js';
import loader from '../../core/loader.js';
import db from '../../services/db.js';

export default {
  name: 'secure',
  aliases: ['guard'],
  category: 'general',
  adminOnly: true,
  description: 'Daftar fitur keamanan grup (khusus admin/owner)',
  usage: '/secure',
  cooldown: 3,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';

    // 1. Kumpulkan seluruh perintah berkategori group secara dinamis dari loader
    const groupCommands = [];
    const seen = new Set();

    for (const cmd of loader.commands.values()) {
      if (cmd.category === 'group' && !seen.has(cmd.name)) {
        seen.add(cmd.name);
        groupCommands.push(cmd);
      }
    }

    // Urutkan alfabetis
    groupCommands.sort((a, b) => a.name.localeCompare(b.name));

    let text = `🛡️ *FITUR KEAMANAN & PENGATURAN GRUP*\n\n`;
    text += `*Daftar Perintah Admin Grup:*\n`;
    for (const cmd of groupCommands) {
      text += `• \`${prefix}${cmd.name}\` → ${cmd.description || 'Tidak ada deskripsi'}\n`;
    }

    // 2. Jika dipanggil di dalam grup: tampilkan status on/off fitur otomatis
    if (ctx.isGroup) {
      text += `\n*Status Fitur Otomatis di Grup Ini:*\n`;
      const currentFeatures = db.getGroupFeatures(ctx.groupId);
      const featureList = ['autoreply', 'antitoxic', 'antispam', 'antilink', 'downloader'];

      for (const feat of featureList) {
        const isGroupOn = Boolean(currentFeatures[feat]);
        const isGlobalOn = db.getGlobalFeature(feat);

        let statusText = isGroupOn ? 'AKTIF ✅' : 'NONAKTIF ❌';
        if (!isGlobalOn) {
          statusText += ' _(Terkunci Global ⛔)_';
        }
        text += `• *${feat}*: ${statusText}\n`;
      }

      text += `\n_Catatan: Eksekusi perintah di atas tetap dibatasi khusus Admin grup / Owner._`;
    } else {
      // 3. Di chat pribadi: tampilkan catatan
      text += `\n_Catatan: Fitur ini untuk grup. Jalankan di dalam grup untuk melihat status aktif dan mengelola saklar keamanan._`;
    }

    await ctx.reply(text.trim());
  }
};
