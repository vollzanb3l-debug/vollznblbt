import config from '../../../config/default.js';
import pendingService from '../../services/pending.js';
import {
  extractTimeFromEnd,
  parseReminderArgs,
  calculateDueTime,
  formatIntervalLabel,
  formatReminderDisplay,
  getUserReminders,
  addReminder,
  deleteReminderById
} from '../../services/reminder.js';

/**
 * Handler ketika pengguna membalas jam yang ditanyakan bot (melalui hook router.js).
 */
export async function handleReminderTimeInput(ctx, pending, input) {
  const extracted = extractTimeFromEnd(input);
  if (!extracted || extracted.hour === undefined) {
    return await ctx.reply(
      '⚠️ Format jam tidak valid. Masukkan jam seperti contoh *10.30* atau *jam 10:30* (atau ketik *batal*).'
    );
  }

  const due = calculateDueTime(extracted.hour, extracted.minute, config.timezone);
  const totalCount = pending.totalCount || 1;
  const intervalSec = pending.intervalSec || config.reminder?.defaultIntervalSec || 120;

  await addReminder({
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    chat: pending.chatId || ctx.chatId || ctx.remoteJid,
    pengguna: pending.userId || ctx.sender,
    teks: pending.teks,
    waktuJatuhTempoUtc: due.targetUtcIso,
    dueTimestamp: due.targetUtcMs,
    waktuDibuat: new Date().toISOString(),
    totalCount,
    currentCount: 1,
    intervalSec,
    lastMessageId: null
  });

  pendingService.clear(ctx.chatId || ctx.remoteJid, ctx.sender);

  const dayLabel = due.isTomorrow ? 'besok ' : 'hari ini ';
  const repLabel = totalCount > 1
    ? ` (berulang ${totalCount}x tiap ${formatIntervalLabel(intervalSec)})`
    : '';

  await ctx.reply(
    `✅ Pengingat disetel untuk ${dayLabel}pukul *${due.timeFormatted} WIB*${repLabel}:\n📌 "${pending.teks}"`
  );
}

export default {
  name: 'reminder',
  aliases: ['ingat', 'remind'],
  category: 'general',
  description: 'Pengingat otomatis (contoh: /reminder absen 10.30 x5 tiap 2m)',
  usage: '/reminder <teks> <jam> [xN] [tiap <durasi>] | /reminder list | /reminder stop <nomor>',
  cooldown: 3,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const sub = (ctx.args[0] || '').toLowerCase();

    // 1. Sub-command: list
    if (sub === 'list') {
      const userReminders = getUserReminders(ctx.sender);
      if (userReminders.length === 0) {
        return await ctx.reply('📭 Kamu tidak memiliki pengingat aktif saat ini.');
      }

      // Urutkan berdasarkan waktu jatuh tempo terdekat
      userReminders.sort((a, b) => a.dueTimestamp - b.dueTimestamp);

      let text = `⏰ *DAFTAR PENGINGAT AKTIF KAMU*\n\n`;
      userReminders.forEach((r, idx) => {
        const timeDisplay = formatReminderDisplay(r, config.timezone);
        text += `*${idx + 1}.* "${r.teks}" — ${timeDisplay}\n`;
      });
      text += `\n_Ketik \`${prefix}reminder stop <nomor>\` untuk membatalkan pengingat._`;

      return await ctx.reply(text.trim());
    }

    // 2. Sub-command: hapus / stop / batal / delete
    if (sub === 'hapus' || sub === 'stop' || sub === 'delete' || sub === 'batal') {
      const num = parseInt(ctx.args[1], 10);
      const userReminders = getUserReminders(ctx.sender);
      userReminders.sort((a, b) => a.dueTimestamp - b.dueTimestamp);

      if (isNaN(num) || num < 1 || num > userReminders.length) {
        return await ctx.reply(
          `⚠️ Nomor pengingat tidak valid.\n` +
          `Ketik \`${prefix}reminder list\` untuk melihat daftar nomor pengingat kamu.`
        );
      }

      const target = userReminders[num - 1];
      await deleteReminderById(target.id);

      return await ctx.reply(
        `✅ Pengingat nomor *${num}* ("${target.teks}") berhasil dihentikan/dihapus.`
      );
    }

    // 3. Tambah Pengingat Baru
    const fullInput = ctx.args.join(' ').trim();
    if (!fullInput) {
      return await ctx.reply(
        `⚠️ Format tidak valid.\n\n` +
        `📌 *Contoh Penggunaan:*\n` +
        `• \`${prefix}reminder jangan lupa absen 10.30\`\n` +
        `• \`${prefix}reminder absen 10.30 x5 tiap 2m\`\n` +
        `• \`${prefix}reminder rapat jam 14:00 x3 tiap 1m\`\n` +
        `• \`${prefix}reminder list\` (melihat daftar)\n` +
        `• \`${prefix}reminder stop 1\` (menghentikan pengingat)`
      );
    }

    // Periksa batas maksimal 10 pengingat aktif per pengguna
    const currentList = getUserReminders(ctx.sender);
    if (currentList.length >= 10) {
      return await ctx.reply(
        `⚠️ Batas maksimal 10 pengingat aktif telah tercapai.\n` +
        `Hentikan pengingat lama dengan mengetik \`${prefix}reminder stop <nomor>\`.`
      );
    }

    const parsed = parseReminderArgs(fullInput);

    // Validasi batas pengulangan (maks config.reminder.maxRepeat)
    if (parsed.invalidRepeat) {
      const maxRepeat = config.reminder?.maxRepeat || 10;
      return await ctx.reply(
        `⚠️ Jumlah pengulangan maksimal ${maxRepeat}x (termasuk yang pertama).\n` +
        `Contoh pemakaian: \`${prefix}reminder absen 10.30 x5 tiap 2m\``
      );
    }

    // Validasi interval minimal (min config.reminder.minIntervalSec = 60s)
    if (parsed.invalidInterval) {
      return await ctx.reply(
        `⚠️ Interval pengulangan minimal 60 detik / 1 menit.\n` +
        `Contoh pemakaian: \`${prefix}reminder absen 10.30 x5 tiap 2m\``
      );
    }

    // KASUS A: Jam ditulis langsung di teks
    if (parsed.hour !== undefined) {
      const reminderText = parsed.reminderText;

      // Jika teks kosong (misal pengguna hanya mengetik /reminder 10.30 x5)
      if (!reminderText) {
        return await ctx.reply(
          `⚠️ Teks pengingat tidak boleh kosong.\n` +
          `Contoh: \`${prefix}reminder jangan lupa absen 10.30 x5 tiap 2m\``
        );
      }

      // Validasi batas maksimal 200 karakter
      if (reminderText.length > 200) {
        return await ctx.reply(
          `⚠️ Teks pengingat terlalu panjang (maksimal 200 karakter, saat ini ${reminderText.length} karakter).`
        );
      }

      const due = calculateDueTime(parsed.hour, parsed.minute, config.timezone);

      await addReminder({
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        chat: ctx.chatId || ctx.remoteJid,
        pengguna: ctx.sender,
        teks: reminderText,
        waktuJatuhTempoUtc: due.targetUtcIso,
        dueTimestamp: due.targetUtcMs,
        waktuDibuat: new Date().toISOString(),
        totalCount: parsed.totalCount,
        currentCount: 1,
        intervalSec: parsed.intervalSec,
        lastMessageId: null
      });

      const dayLabel = due.isTomorrow ? 'besok ' : 'hari ini ';
      const repLabel = parsed.totalCount > 1
        ? ` (berulang ${parsed.totalCount}x tiap ${formatIntervalLabel(parsed.intervalSec)})`
        : '';

      return await ctx.reply(
        `✅ Pengingat disetel untuk ${dayLabel}pukul *${due.timeFormatted} WIB*${repLabel}:\n📌 "${reminderText}"`
      );
    }

    // KASUS B: Jam tidak ditulis -> Bot bertanya "Jam berapa? (contoh 10.30)"
    const reminderText = parsed.reminderText;

    if (!reminderText) {
      return await ctx.reply(
        `⚠️ Teks pengingat tidak boleh kosong.\n` +
        `Contoh: \`${prefix}reminder absen 10.30 x5 tiap 2m\``
      );
    }

    if (reminderText.length > 200) {
      return await ctx.reply(
        `⚠️ Teks pengingat terlalu panjang (maksimal 200 karakter, saat ini ${reminderText.length} karakter).`
      );
    }

    const chatId = ctx.chatId || ctx.remoteJid;
    const senderId = ctx.sender;

    pendingService.set(
      chatId,
      senderId,
      {
        type: 'reminder',
        stage: 'await_time',
        teks: reminderText,
        totalCount: parsed.totalCount,
        intervalSec: parsed.intervalSec,
        chatId,
        userId: senderId,
        onExpire: async () => {
          try {
            await ctx.reply(
              `⚠️ Sesi penyetelan jam untuk pengingat "${reminderText}" telah kedaluwarsa (2 menit dibatalkan).`
            );
          } catch {}
        }
      },
      2 * 60 * 1000
    );

    await ctx.reply('Jam berapa? (contoh 10.30)');
  }
};
