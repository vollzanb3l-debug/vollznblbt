import cooldown from './cooldown.js';
import randomPicker from './randompick.js';
import logger from '../core/logger.js';
import { normalizeJid, normalizeNumber } from '../utils/index.js';

// Regex untuk mendeteksi panggilan nama bot (sebagai kata utuh)
// Mendukung: vollzanbel, zanbel, vollz, voll, bell
const BOT_NAME_REGEX = /\b(vollzanbel|zanbel|vollz|voll|bell)\b/i;

// Regex untuk sapaan murni tanpa nama (hei, hai, woi, woy, halo, hello, oi, eh, p, oy, hi, hey)
const GREETING_ONLY_REGEX = /^(hei|hai|woi|woyy|woy|halo|hello|oi|eh|p|oy|hi|hey)$/i;

// Regex sapaan umum di awal pesan atau berdiri sendiri
const GREETING_START_REGEX = /^(hei|hai|woi|woyy|woy|halo|hello|oi|eh|p|oy|hi|hey)\b/i;

/**
 * Mengecek apakah pesan saat ini adalah panggilan atau mention langsung ke bot Vollzanbel.
 * Aturan cerdas:
 * 1. Di GRUP (ctx.isGroup === true):
 *    - Wajib mention/tag bot (@bot), ATAU
 *    - Menyebut nama bot (vollzanbel, zanbel, vollz, voll, bell).
 *    - Sapaan sendirian seperti "oi", "woi", "hai", "halo" DIABAIKAN di grup agar tidak mengganggu obrolan member.
 * 2. Di PRIVATE / PC (ctx.isGroup === false):
 *    - Pengguna bisa menyapa bebas dengan sapaan murni ("oi", "woi", "hi", "halo", "hai", dll),
 *    - Maupun menyebut nama bot ("vollz", "zanbel", "bell", dll) atau kombinasinya.
 */
export function isBotCall(ctx) {
  if (ctx.isFromMe) return false;

  const rawMsg = ctx.rawMessage?.message;
  const contextInfo =
    rawMsg?.extendedTextMessage?.contextInfo ||
    rawMsg?.imageMessage?.contextInfo ||
    rawMsg?.videoMessage?.contextInfo;

  const mentionedJids = contextInfo?.mentionedJid || [];
  const botJid = normalizeJid(ctx.sock?.user?.id || '');
  const botNum = normalizeNumber(ctx.sock?.user?.id || '');

  const isMentioned = Array.isArray(mentionedJids) && mentionedJids.some((j) => {
    const clean = normalizeJid(j);
    const num = normalizeNumber(j);
    return clean === botJid || (botNum && num === botNum);
  });

  // Jika bot di-tag/mention langsung (di grup maupun private)
  if (isMentioned) {
    return true;
  }

  const text = (ctx.text || '').trim();
  if (!text) return false;

  // Kasus 1: Di dalam GRUP
  if (ctx.isGroup) {
    // Di grup: sapaan murni tanpa nama bot DITOLAK
    if (GREETING_ONLY_REGEX.test(text)) {
      return false;
    }
    // Harus mengandung nama bot
    return BOT_NAME_REGEX.test(text);
  }

  // Kasus 2: Di PRIVATE CHAT (Japri)
  // Di chat pribadi, pengguna berbicara langsung berdua dengan bot:
  // Bisa sapaan murni ("oi", "woi", "hi", "halo", "hai"), diawali sapaan, atau sebut nama bot ("vollz", "bell", dll)
  if (GREETING_START_REGEX.test(text) || GREETING_ONLY_REGEX.test(text) || BOT_NAME_REGEX.test(text)) {
    return true;
  }

  return false;
}

/**
 * Menangani respon sapaan/panggilan bot dengan variasi kalimat dan proteksi cooldown.
 */
export async function handleBotGreeting(ctx) {
  if (!isBotCall(ctx)) return false;

  const senderId = ctx.sender;
  const senderNumber = ctx.senderNumber || normalizeNumber(senderId) || '';
  const cdKey = `greeting:${ctx.chatId || ctx.remoteJid}:${senderId}`;

  // Cooldown 7 detik agar tidak spam
  const cdStatus = cooldown.check(cdKey);
  if (cdStatus.onCooldown) {
    return true; // Anggap tertangani agar tidak diteruskan ke autoreply lain
  }
  cooldown.set(cdKey, 7);

  const responses = [
    `Halo @${senderNumber}! Vollzanbel siap membantu 😄 Ketik */menu* untuk melihat semua fitur yang tersedia ya!`,
    `Hadir! Ada yang bisa Vollzanbel bantu? 🫡 Ketik */menu* untuk daftar perintah lengkap.`,
    `Iyaaa? Vollzanbel aktif kok! Mau cari lagu atau video? Coba ketik */play <judul lagu>* 🎶 atau cek */menu*`,
    `Woi juga @${senderNumber}! 😄 Ada perlu apa ngab? Ketik */menu* buat cek fiturnya ya!`,
    `Halo! Vollz di sini 🤖 Butuh stiker, buat PDF, atau download video? Ketik */menu* ya!`,
    `Kenapa manggil-manggil? Kangen ya? 😜 Canda ngab! Vollzanbel siap melayani, ketik */menu* kalau butuh bantuan.`
  ];

  const pickedText = randomPicker.pick('bot_greeting_pool', responses);

  try {
    await ctx.reply(pickedText, {
      mentions: [senderId]
    });
    return true;
  } catch (err) {
    logger.error('[Greeting] Gagal mengirim respon panggilan bot:', err.message);
    return false;
  }
}

export default {
  isBotCall,
  handleBotGreeting
};
