import db, { DEFAULT_FEATURES } from '../../services/db.js';
import config from '../../../config/default.js';

export default {
  name: 'fitur',
  aliases: ['toggle', 'setting', 'settings'],
  category: 'group',
  groupOnly: true,
  hidden: true,
  description: 'Kelola saklar fitur bot di grup (on/off per fitur)',
  usage: '/fitur [list | on <nama> | off <nama>]',
  cooldown: 2,
  execute: async (ctx) => {
    // 1. Validasi akses: Hanya Admin grup atau Owner bot
    if (!ctx.isAdmin && !ctx.isOwner) {
      return await ctx.reply('⛔ Perintah ini hanya dapat dijalankan oleh Admin Grup atau Owner bot.');
    }

    const validFeatures = Object.keys(DEFAULT_FEATURES);
    const subAction = ctx.args[0]?.toLowerCase();
    const featureName = ctx.args[1]?.toLowerCase();

    const currentFeatures = db.getGroupFeatures(ctx.groupId);

    // 2. Aksi: List (Default jika tanpa argumen atau /fitur list)
    if (!subAction || subAction === 'list' || subAction === 'status') {
      let text = `⚙️ *SAKLAR FITUR GRUP*\n`;
      text += `ID Grup: \`${ctx.groupId}\`\n\n`;

      for (const feat of validFeatures) {
        const isGroupOn = Boolean(currentFeatures[feat]);
        const isGlobalOn = db.getGlobalFeature(feat);

        let statusText = isGroupOn ? 'AKTIF ✅' : 'NONAKTIF ❌';
        if (!isGlobalOn) {
          statusText += ' _(Terkunci: Dimatikan Global oleh Owner ⛔)_';
        }

        text += `• *${feat}*: ${statusText}\n`;
      }

      text += `\n*Cara Mengubah:*\n`;
      text += `• \`${config.prefix}fitur on <nama>\` ➔ Aktifkan fitur\n`;
      text += `• \`${config.prefix}fitur off <nama>\` ➔ Matikan fitur\n\n`;
      text += `_Contoh: \`${config.prefix}fitur on autoreply\`_`;

      return await ctx.reply(text.trim());
    }

    // 3. Aksi: ON / OFF
    if (subAction === 'on' || subAction === 'off' || subAction === 'aktif' || subAction === 'mati') {
      if (!featureName) {
        return await ctx.reply(
          `⚠️ Masukkan nama fitur yang ingin diubah!\n\n` +
          `Fitur yang tersedia: ${validFeatures.map((f) => `\`${f}\``).join(', ')}\n` +
          `_Contoh: \`${config.prefix}fitur ${subAction} autoreply\`_`
        );
      }

      if (!validFeatures.includes(featureName)) {
        return await ctx.reply(
          `⚠️ Fitur *"${featureName}"* tidak ditemukan.\n\n` +
          `Fitur yang tersedia: ${validFeatures.map((f) => `\`${f}\``).join(', ')}`
        );
      }

      const turnOn = subAction === 'on' || subAction === 'aktif';
      await db.setGroupFeature(ctx.groupId, featureName, turnOn);

      const isGlobalOn = db.getGlobalFeature(featureName);
      let replyMsg = turnOn
        ? `✅ Fitur *${featureName}* berhasil *DIAKTIFKAN* untuk grup ini.`
        : `❌ Fitur *${featureName}* berhasil *DINONAKTIFKAN* untuk grup ini.`;

      if (turnOn && !isGlobalOn) {
        replyMsg += `\n\n⚠️ _Catatan: Fitur ini saat ini dinonaktifkan secara global oleh Owner melalui \`${config.prefix}global\`. Fitur baru akan berjalan saat kill switch global diaktifkan._`;
      }

      return await ctx.reply(replyMsg);
    }

    // Perintah tidak dikenal
    await ctx.reply(
      `Perintah tidak dikenal. Ketik \`${config.prefix}fitur list\` untuk melihat daftar fitur grup.`
    );
  }
};
