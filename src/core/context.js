import config from '../../config/default.js';
import rateLimiter from '../services/ratelimit.js';
import { extractText, normalizeNumber, normalizeJid } from '../utils/index.js';

const groupMetadataCache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

export function checkIsOwner(senderJid, isFromMe = false) {
  if (isFromMe) return true;
  if (!senderJid) return false;

  const rawSender = String(senderJid);
  const normalizedSenderNum = normalizeNumber(rawSender);

  if (config.ownerNumber) {
    const normalizedOwnerNum = normalizeNumber(config.ownerNumber);
    if (normalizedOwnerNum && (normalizedSenderNum === normalizedOwnerNum || normalizedSenderNum.endsWith(normalizedOwnerNum))) {
      return true;
    }
  }

  if (config.ownerLid) {
    const cleanSenderLid = rawSender.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const cleanOwnerLid = String(config.ownerLid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (cleanSenderLid && cleanOwnerLid && cleanSenderLid === cleanOwnerLid) {
      return true;
    }
  }

  return false;
}

export async function createContext(sock, rawMessage) {
  const key = rawMessage.key;
  const remoteJid = key.remoteJid;
  const isGroup = remoteJid.endsWith('@g.us');
  const isFromMe = Boolean(key.fromMe);

  let sender = isGroup ? (key.participant || rawMessage.participant || remoteJid) : remoteJid;
  if (isFromMe && config.ownerNumber) {
    sender = `${config.ownerNumber}@s.whatsapp.net`;
  }

  const senderNormalized = normalizeJid(sender);
  const senderNumber = normalizeNumber(sender);
  const senderLid = sender.includes('@lid') ? sender.split('@')[0].split(':')[0] : null;
  const rawPushName = rawMessage.pushName;
  const pushName = (rawPushName && typeof rawPushName === 'string' && rawPushName.trim() !== '' && rawPushName.trim() !== '?')
    ? rawPushName.trim()
    : '';
  const senderName = pushName || 'kamu';
  const text = extractText(rawMessage);
  const isOwner = checkIsOwner(sender, isFromMe);

  let isAdmin = false;
  let isBotAdmin = false;
  let groupMetadata = null;

  if (isGroup && sock.groupMetadata) {
    try {
      const now = Date.now();
      const cached = groupMetadataCache.get(remoteJid);
      if (cached && now - cached.timestamp < CACHE_TTL) {
        groupMetadata = cached.data;
      } else {
        groupMetadata = await sock.groupMetadata(remoteJid);
        groupMetadataCache.set(remoteJid, { data: groupMetadata, timestamp: now });
      }

      if (groupMetadata && groupMetadata.participants) {
        const botJid = normalizeJid(sock.user?.id || '');
        const senderJidClean = normalizeJid(sender);

        for (const p of groupMetadata.participants) {
          const pJidClean = normalizeJid(p.id);
          const pIsAdmin = p.admin === 'admin' || p.admin === 'superadmin';

          if (pJidClean === senderJidClean && pIsAdmin) {
            isAdmin = true;
          }
          if (pJidClean === botJid && pIsAdmin) {
            isBotAdmin = true;
          }
        }
      }
    } catch {}
  }

  const isSticker = Boolean(
    rawMessage.message?.stickerMessage ||
    rawMessage.message?.ephemeralMessage?.message?.stickerMessage ||
    rawMessage.message?.viewOnceMessage?.message?.stickerMessage ||
    rawMessage.message?.viewOnceMessageV2?.message?.stickerMessage
  );

  const isImage = Boolean(
    rawMessage.message?.imageMessage ||
    rawMessage.message?.ephemeralMessage?.message?.imageMessage ||
    rawMessage.message?.viewOnceMessage?.message?.imageMessage ||
    rawMessage.message?.viewOnceMessageV2?.message?.imageMessage
  );

  const ctx = {
    sock,
    rawMessage,
    key,
    remoteJid,
    isGroup,
    groupId: isGroup ? remoteJid : null,
    groupMetadata,
    sender,
    senderNormalized,
    senderNumber,
    senderLid,
    senderName,
    pushName,
    isFromMe,
    isOwner,
    isAdmin,
    isBotAdmin,
    isSticker,
    isImage,
    text,
    command: '',
    args: [],

    async reply(replyText, options = {}) {
      if (config.dryRun) {
        console.log(`[DRY-RUN] Mengirim pesan ke ${remoteJid}:`, replyText);
        return null;
      }
      return await rateLimiter.enqueue(() =>
        sock.sendMessage(remoteJid, { text: replyText, ...options }, { quoted: rawMessage })
      );
    },

    async replyRaw(content, options = {}) {
      if (config.dryRun) {
        console.log(`[DRY-RUN] Mengirim raw ke ${remoteJid}:`, content);
        return null;
      }
      return await rateLimiter.enqueue(() =>
        sock.sendMessage(remoteJid, content, { quoted: rawMessage, ...options })
      );
    }
  };

  return ctx;
}

export default {
  createContext,
  checkIsOwner
};
