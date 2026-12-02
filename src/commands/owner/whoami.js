export default {
  name: 'whoami',
  aliases: ['myid', 'cekstatus'],
  category: 'owner',
  description: 'Menampilkan detail identitas pengirim, status owner, jenis chat, dan hak admin bot',
  usage: '/whoami',
  ownerOnly: true,
  hidden: true,
  cooldown: 2,
  execute: async (ctx) => {
    const jenisChat = ctx.isGroup ? 'Grup WhatsApp' : 'Chat Pribadi (Private)';
    const statusBotAdmin = ctx.isGroup
      ? (ctx.isBotAdmin ? 'Ya, Bot adalah Admin ✅' : 'Tidak, Bot Anggota Biasa ❌')
      : 'N/A (Chat Pribadi)';

    const text = `👑 *IDENTITAS PENGGUNA (WHOAMI)*\n\n` +
      `• *Nama Pengirim:* ${ctx.senderName}\n` +
      `• *ID Pengirim Mentah:* \`${ctx.sender}\`\n` +
      `• *Nomor Pengirim:* \`${ctx.senderNumber || '-'}\`\n` +
      `• *LID Pengirim:* \`${ctx.senderLid || '-'}\`\n` +
      `• *Status Owner:* ${ctx.isOwner ? 'Owner Terdaftar ✅' : 'Bukan Owner ❌'}\n` +
      `• *Jenis Chat:* ${jenisChat}\n` +
      (ctx.isGroup ? `• *ID Grup:* \`${ctx.groupId}\`\n` : '') +
      `• *Bot Admin di Grup:* ${statusBotAdmin}\n\n` +
      `_Akses fitur level owner terverifikasi penuh._`;

    await ctx.reply(text);
  }
};
