import db, { DEFAULT_FEATURES } from '../../services/db.js';
import config from '../../../config/default.js';

export default {
  name: 'global',
  aliases: ['globaltoggle', 'mastertoggle', 'killswitch'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Kill switch fitur tingkat global (mengalahkan saklar grup)',
  usage: '/global [list | on <nama> | off <nama>]',
  cooldown: 2,
  execute: async (ctx) => {
    const validFeatures = Object.keys(DEFAULT_FEATURES);
    const subAction = ctx.args[0]?.toLowerCase();
    const featureName = ctx.args[1]?.toLowerCase();

    // 1. List status kill switch global
    if (!subAction || subAction === 'list' || subAction === 'status') {
      let text = `👑 *MASTER KILL SWITCH GLOBAL (OWNER)*\n`;
      text += `_Pengaturan di sini mengalahkan saklar masing-masing grup._\n\n`;

      for (const feat of validFeatures) {
        const isGlobalOn = db.getGlobalFeature(feat);
        const statusText = isGlobalOn
          ? 'AKTIF / NORMAL ✅'
          : 'DIMATIKAN GLOBAL (KILL SWITCH) ⛔';

        text += `• *${feat}*: ${statusText}\n`;
      }

      text += `\n*Panduan Penggunaan:*\n`;
      text += `• \`${config.prefix}global on <nama>\` ➔ Izinkan fitur aktif di grup\n`;
      text += `• \`${config.prefix}global off <nama>\` ➔ Matikan paksa fitur di SELURUH grup\n\n`;
      text += `_Contoh: \`${config.prefix}global off autoreply\`_`;

      return await ctx.reply(text.trim());
    }

    // 2. Aksi: ON / OFF
    if (subAction === 'on' || subAction === 'off' || subAction === 'aktif' || subAction === 'mati') {
      if (!featureName) {
        return await ctx.reply(
          `⚠️ Masukkan nama fitur yang ingin diatur secara global!\n\n` +
          `Fitur yang tersedia: ${validFeatures.map((f) => `\`${f}\``).join(', ')}\n` +
          `_Contoh: \`${config.prefix}global ${subAction} autoreply\`_`
        );
      }

      if (!validFeatures.includes(featureName)) {
        return await ctx.reply(
          `⚠️ Fitur *"${featureName}"* tidak valid.\n\n` +
          `Pilihan fitur: ${validFeatures.map((f) => `\`${f}\``).join(', ')}`
        );
      }

      const turnOn = subAction === 'on' || subAction === 'aktif';
      await db.setGlobalFeature(featureName, turnOn);

      const replyMsg = turnOn
        ? `✅ Kill switch dicabut: Fitur *${featureName}* sekarang diizinkan aktif secara global (mengikuti saklar grup).`
        : `⛔ KILL SWITCH DIAKTIFKAN: Fitur *${featureName}* kini dipaksa *MATI* di seluruh grup WhatsApp.`;

      return await ctx.reply(replyMsg);
    }

    await ctx.reply(
      `Perintah tidak dikenal. Ketik \`${config.prefix}global list\` untuk melihat daftar saklar global.`
    );
  }
};
