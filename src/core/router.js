import config from '../../config/default.js';
import logger from './logger.js';
import loader from './loader.js';
import { createContext } from './context.js';
import cooldown from '../services/cooldown.js';
import db from '../services/db.js';
import pendingService from '../services/pending.js';
import { handleDlChoice, handleDlConfirmation, handleDlBack } from '../commands/media/dl.js';
import { handleReminderTimeInput } from '../commands/general/reminder.js';
import presenceService from '../services/presence.js';
import { handleReminderQuoteReply } from '../services/reminder.js';
import { handleTopdfSessionInput } from '../commands/media/topdf.js';
import { handlePlayCandidateNext } from '../commands/media/play.js';
import { handleCariNextPage, handleCariSelectNumber, handleCariAction, handleCariBack } from '../commands/media/cari.js';
import { handleBotGreeting } from '../services/greeting.js';

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isValidCommandPrefix(text, prefix) {
  if (!text || typeof text !== 'string') return false;
  // Boleh berisi angka setelah huruf pertama (misal /play3, /play4)
  const regex = new RegExp(`^${escapeRegex(prefix)}[a-zA-Z][a-zA-Z0-9]*`);
  return regex.test(text);
}

export async function handleIncomingMessage(sock, m) {
  if (!m || !m.messages || !m.messages[0]) return;
  const rawMessage = m.messages[0];

  if (rawMessage.key?.fromMe) return;
  if (rawMessage.key?.remoteJid === 'status@broadcast') return;

  const ctx = await createContext(sock, rawMessage);

  // Hook pelacakan keaktifan owner (Fase 13)
  if (ctx.isOwner && !ctx.isFromMe) {
    presenceService.recordOwnerActivity(ctx);
  }

  // Hook penghentian pengingat berulang via quote reply (Fase 14)
  const isReminderStopped = await handleReminderQuoteReply(ctx);
  if (isReminderStopped) {
    return;
  }

  if (!ctx.text && !ctx.isSticker && !ctx.isImage) return;

  const prefix = config.prefix || '/';
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;
  const trimmedText = (ctx.text || '').trim();

  // 1. Hook pilihan interaktif (Downloader /dl, Reminder, Topdf, Play/Yts dll)
  const pending = (ctx.text || ctx.isImage) ? pendingService.get(chatId, senderId) : null;
  if (pending) {
    const lowerText = trimmedText.toLowerCase();

    // Menerima perintah pembatalan
    if (lowerText === 'batal' || lowerText === 'cancel') {
      pendingService.clear(chatId, senderId);
      if (pending.type === 'reminder') {
        await ctx.reply('❌ Penyetelan pengingat dibatalkan.');
      } else if (pending.type === 'topdf') {
        await ctx.reply('❌ Sesi pembuatan PDF dibatalkan.');
      } else if (pending.type === 'cari') {
        await ctx.reply('❌ Pencarian YouTube dibatalkan.');
      } else if (pending.type === 'play_candidate') {
        await ctx.reply('❌ Pemutaran media selesai/dibatalkan.');
      } else {
        await ctx.reply('❌ Pemilihan unduhan dibatalkan.');
      }
      return;
    }

    // Menerima perintah kembali (back) antartahap pilihan unduhan atau pencarian
    if (lowerText === 'back' || lowerText === 'kembali') {
      if (pending.type === 'cari') {
        const handled = await handleCariBack(ctx, pending);
        if (handled) return;
      }
      if (pending.type === 'dl' || pending.stage === 1 || pending.stage === 2 || pending.stage === 3) {
        await handleDlBack(ctx, pending);
        return;
      }
    }

    // Hook sesi Play Candidate (/play3 /play4): navigasi 'lagi' / 'next'
    if (pending.type === 'play_candidate') {
      if (lowerText === 'lagi' || lowerText === 'next' || lowerText === 'more' || lowerText === 'lainnya') {
        await handlePlayCandidateNext(ctx, pending);
        return;
      }
    }

    // Hook sesi Cari (/cari): navigasi 'lagi' / 'next', pilih angka 1-5, atau pilih menu aksi 1-3
    if (pending.type === 'cari') {
      if (pending.stage === 'list_results') {
        if (lowerText === 'lagi' || lowerText === 'next' || lowerText === 'more' || lowerText === 'lainnya') {
          await handleCariNextPage(ctx, pending);
          return;
        }
        if (/^\d+$/.test(trimmedText)) {
          const num = parseInt(trimmedText, 10);
          await handleCariSelectNumber(ctx, pending, num);
          return;
        }
      } else if (pending.stage === 'action_menu') {
        if (/^\d+$/.test(trimmedText)) {
          const actionNum = parseInt(trimmedText, 10);
          await handleCariAction(ctx, pending, actionNum);
          return;
        }
      }
    }

    // Hook sesi Topdf: pengumpulan gambar atau kata 'selesai'
    if (pending.type === 'topdf') {
      if (isValidCommandPrefix(trimmedText, prefix)) {
        pendingService.clear(chatId, senderId);
      } else {
        const handled = await handleTopdfSessionInput(ctx, pending, trimmedText);
        if (handled) return;
      }
    }

    // Hook pengingat jam (Reminder: await_time)
    if (pending.type === 'reminder' && pending.stage === 'await_time') {
      if (isValidCommandPrefix(trimmedText, prefix)) {
        pendingService.clear(chatId, senderId);
      } else {
        await handleReminderTimeInput(ctx, pending, trimmedText);
        return;
      }
    }

    // Hook konfirmasi Y/N (Stage: confirm_transcode atau confirm_doc)
    if (pending.stage === 'confirm_transcode' || pending.stage === 'confirm_doc') {
      const isYes = lowerText === 'y' || lowerText === 'ya' || lowerText === 'yes';
      const isNo = lowerText === 'n' || lowerText === 'tidak' || lowerText === 'no';

      if (isYes || isNo) {
        await handleDlConfirmation(ctx, pending, isYes);
        return;
      }

      // Jika dalam mode konfirmasi dan bukan perintah berprefix, abaikan agar tidak mengganggu obrolan grup
      if (!isValidCommandPrefix(trimmedText, prefix)) {
        return;
      }
    }

    // Jika pesan persis angka dalam rentang pilihan downloader
    if (/^\d+$/.test(trimmedText) && pending.type === 'dl') {
      const choiceNum = parseInt(trimmedText, 10);
      const maxOpt = pending.currentOptions ? pending.currentOptions.length : 0;
      if (choiceNum >= 1 && choiceNum <= maxOpt) {
        await handleDlChoice(ctx, pending, choiceNum);
        return;
      }
    }

    // Jika perintah baru berprefix dijalankan (misal /dl baru), bersihkan sesi pending lama dan lanjut
    if (isValidCommandPrefix(trimmedText, prefix)) {
      pendingService.clear(chatId, senderId);
    } else {
      // Jika bukan awalan perintah berprefix, abaikan agar tidak mengganggu obrolan grup
      return;
    }
  }

  if (!ctx.text || !isValidCommandPrefix(ctx.text, prefix)) {
    // Hook panggilan bot (hei/hai/woi vollzanbel / vollz / zanbel / tag bot)
    try {
      const greeted = await handleBotGreeting(ctx);
      if (greeted) return;
    } catch (err) {
      logger.error('[Router] Error pada handleBotGreeting:', err.message);
    }

    // Jika bukan perintah dan berada di dalam grup: jalankan fitur otomatis yang aktif
    if (ctx.isGroup) {
      for (const feat of loader.features.values()) {
        try {
          if (db.isFeatureEnabled(ctx.groupId, feat.name)) {
            await feat.execute(ctx);
          }
        } catch (err) {
          logger.error(`[Router] Error pada feature '${feat.name}':`, err.message);
        }
      }
    }
    return;
  }

  const textWithoutPrefix = ctx.text.slice(prefix.length).trim();
  const tokens = textWithoutPrefix.split(/\s+/);
  const commandName = tokens[0].toLowerCase();
  const args = tokens.slice(1);

  const cmd = loader.getCommand(commandName);
  if (!cmd) {
    return;
  }

  if (cmd.ownerOnly && !ctx.isOwner) {
    logger.warn(`[OwnerOnly Ditolak] Percobaan akses perintah /${commandName} oleh pengirim: ${ctx.sender}`);
    await ctx.reply('⛔ Perintah ini khusus owner.');
    return;
  }

  if (cmd.groupOnly && !ctx.isGroup) {
    await ctx.reply('⛔ Perintah ini hanya dapat digunakan di dalam grup.');
    return;
  }

  if (cmd.adminOnly && !ctx.isAdmin && !ctx.isOwner) {
    await ctx.reply('⛔ Perintah ini hanya dapat dijalankan oleh Admin grup.');
    return;
  }

  if (cmd.cooldown && typeof cmd.cooldown === 'number') {
    const cdKey = `${cmd.name}:${ctx.sender}`;
    const cd = cooldown.check(cdKey);
    if (cd.onCooldown) {
      await ctx.reply(`⏳ Mohon tunggu ${cd.remainingSec} detik sebelum menggunakan perintah ini lagi.`);
      return;
    }
    cooldown.set(cdKey, cmd.cooldown);
  }

  logger.info(`[Command] /${commandName} dijalankan oleh ${ctx.senderName} (${ctx.senderNumber || ctx.sender}) di ${ctx.isGroup ? 'Grup' : 'Private'}`);

  const currentCount = db.get('stats.commandsUsed', 0);
  db.set('stats.commandsUsed', currentCount + 1);

  try {
    ctx.command = commandName;
    ctx.args = args;
    await cmd.execute(ctx);
  } catch (err) {
    logger.error(`[Router] Error saat mengeksekusi /${commandName}:`, err.message);
    await ctx.reply(`Terjadi kesalahan saat memproses perintah /${commandName}. Silakan coba lagi nanti.`);
  }
}

export default {
  isValidCommandPrefix,
  handleIncomingMessage
};
