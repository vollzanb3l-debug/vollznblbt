import config from '../../../config/default.js';
import loader from '../../core/loader.js';

export default {
  name: 'menu',
  aliases: ['help', 'bantuan'],
  category: 'general',
  description: 'Semua daftar fitur bot',
  usage: '/menu',
  cooldown: 3,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';

    // Nama tampilan pengirim dengan fallback "kamu"
    const rawPushName = ctx.pushName || ctx.rawMessage?.pushName || '';
    const displayName = (rawPushName && rawPushName.trim() && rawPushName.trim() !== '?')
      ? rawPushName.trim()
      : (ctx.senderName && ctx.senderName !== '?' ? ctx.senderName : 'kamu');

    // ====================================================
    // Kumpulkan command dari kategori general + media + meme
    // (JANGAN pindahkan file; hanya gabungkan tampilan menu)
    // ====================================================
    const allVisible = [];

    for (const cmd of loader.commands.values()) {
      const cat = cmd.category || 'general';
      // play3 dan play4 disembunyikan dari menu agar menu tetap ringkas sesuai instruksi user
      if (['play3', 'play4'].includes(cmd.name)) {
        continue;
      }
      if (['general', 'media', 'meme'].includes(cat) && !cmd.hidden) {
        allVisible.push(cmd);
      }
    }

    // Urutan tampil yang ditentukan (info, menu, ping, stiker, dl, play, cari, lrc, pdf, on, reminder, secure, sisanya, lalu dev)
    const ORDER = ['info', 'menu', 'ping', 'stiker', 'dl', 'play', 'cari', 'lrc', 'pdf', 'on', 'reminder', 'secure'];

    const normalCmds = allVisible.filter((c) => c.status !== 'dev');
    const devCmds = allVisible.filter((c) => c.status === 'dev');

    // Urutkan: ikuti ORDER dulu, sisanya alfabet
    normalCmds.sort((a, b) => {
      const ia = ORDER.indexOf(a.name);
      const ib = ORDER.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });

    // Dev: urutkan alfabetis
    devCmds.sort((a, b) => a.name.localeCompare(b.name));

    // ====================================================
    // Susun teks menu
    // ====================================================
    let text = `*${config.botName}*\n`;
    text += `Halo, *${displayName}*!\n`;
    text += `Gunakan perintah dengan prefix ${prefix}.\n\n`;

    text += `📌 *UMUM (GENERAL)*\n`;

    // Command normal (diapit backtick)
    for (const cmd of normalCmds) {
      text += `• \`${prefix}${cmd.name}\` → ${cmd.description || 'Tidak ada deskripsi'}\n`;
    }

    // Command dev (dicoret format WhatsApp ~teks~ tanpa backtick)
    for (const cmd of devCmds) {
      text += `• ~${prefix}${cmd.name}~ → ~${cmd.description || 'Dalam pengembangan'}~ 🚧\n`;
    }

    if (devCmds.length > 0) {
      text += `\n🚧 = dalam pengembangan\n`;
    }

    text += `\n_Tips: Ketik ${prefix}ping untuk mengecek respon bot & ${prefix}menu untuk lihat daftar fitur nya_\n_${prefix}supp - support me_`;

    await ctx.reply(text.trim());
  }
};
