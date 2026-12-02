import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import randomPicker from '../../services/randompick.js';
import rateLimiter from '../../services/ratelimit.js';
import cooldown from '../../services/cooldown.js';
import logger from '../../core/logger.js';
import { normalizeNumber } from '../../utils/index.js';

const AUDIO_EXTENSIONS = ['.mp3', '.ogg', '.opus', '.m4a', '.wav'];

// Riwayat pengiriman pesan moderasi per grup untuk throttling maxMsgPerMin (default: 6 per menit)
const groupMessageTimestamps = new Map();

/**
 * Kalimat bawaan sebagai cadangan (fallback) jika file aset TXT/JSON tidak ada atau kosong.
 */
const DEFAULT_FALLBACK_TEXTS = {
  kasar: {
    1: ['Woi, santai ngab. Jaga omongan, jangan kasar gitu 😭'],
    2: ['Woi, tadi udah gw ingetin ya. Jangan bikin gw ngulang warning yang sama terus 😭'],
    3: ['Woi, ini warning terakhir. Habis ini jangan bilang lu nggak dikasih kesempatan.'],
    final: ['Oke ngab, kesempatan udah habis. Lu udah dikasih beberapa warning tapi masih lanjut. Sampai sini dulu ya, see you 👋']
  },
  stiker: {
    1: ['Woi ngab, stikernya satu-satu napa 😭 grup jadi galeri lu.'],
    2: ['Oi ngab, tadi udah gw ingetin. Jangan dijadiin grup ini tempat pembuangan stiker 😭'],
    3: ['Woi ngab, ini warning terakhir. Stop spam stikernya sebelum lu dikeluarin.'],
    final: ['Oke ngab, koleksi stiker lu resmi dipensiunkan dari grup ini 💀. See you 👋']
  },
  link: {
    1: ['Woi ngab, link-nya jangan spam gitu dong 😭'],
    2: ['Oi ngab, tadi udah gw ingetin ya. Jangan spam link terus'],
    3: ['Woi, ini warning terakhir. Stop spam link sekarang sebelum lu dikeluarin.'],
    final: ['Oke ngab, link lu udah sampai tujuan terakhir: pintu keluar grup 💀. See you 👋']
  }
};

const DEFAULT_BOT_TEXTS = {
  notadmin: [
    'WOI ADMIN GRUP MANA WOI 😭 Jadiin gw admin dulu njir, mana bisa gw kick member kocak kalau gw bukan admin, ah elah'
  ],
  jadiadmin: [
    'Nah gini dong dari tadi 🫡 Mulai sekarang gw siap jaga grup. Jangan macem-macem ya, ngab.'
  ]
};

/**
 * Normalisasi jenis pelanggaran:
 * - 'kasar' (alias lama: 'toxic')
 * - 'stiker' (alias lama: 'spam')
 * - 'link' (alias: 'kirim link')
 */
export function normalizeViolationType(type) {
  if (!type) return 'kasar';
  const lower = String(type).toLowerCase().trim();
  if (lower === 'toxic' || lower.includes('kasar')) return 'kasar';
  if (lower === 'spam' || lower.includes('stiker')) return 'stiker';
  if (lower.includes('link')) return 'link';
  return 'kasar';
}

/**
 * Parser file template berformat sekat [sekat] dari teks (.txt).
 * Mengabaikan baris kosong dan baris yang diawali dengan '#'.
 *
 * @param {string} content
 * @returns {Record<string, string[]>}
 */
export function parseWarningTxt(content) {
  const sections = {};
  let currentSection = null;

  const lines = String(content).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const sectionMatch = trimmed.match(/^\[([a-zA-Z0-9_-]+)\]$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].toLowerCase();
      if (!sections[currentSection]) {
        sections[currentSection] = [];
      }
      continue;
    }

    if (currentSection) {
      sections[currentSection].push(trimmed);
    }
  }

  return sections;
}

/**
 * Cek pembatasan frekuensi pengiriman pesan moderasi per grup (maxMsgPerMin).
 * Return true jika diperbolehkan kirim, false jika harus dibisukan (hanya log/hapus pesan).
 */
export function checkGroupRateLimit(groupId) {
  const maxPerMin = config.moderation?.maxMsgPerMin || 6;
  const now = Date.now();
  const windowMs = 60 * 1000;

  let timestamps = groupMessageTimestamps.get(groupId);
  if (!timestamps) {
    timestamps = [];
    groupMessageTimestamps.set(groupId, timestamps);
  }

  const validTimestamps = timestamps.filter((t) => now - t < windowMs);
  groupMessageTimestamps.set(groupId, validTimestamps);

  if (validTimestamps.length >= maxPerMin) {
    logger.warn(`[Responder] Grup ${groupId} mencapai batas maxMsgPerMin (${maxPerMin}). Pesan moderasi diskip.`);
    return false;
  }

  validTimestamps.push(now);
  return true;
}

/**
 * Membaca template kalimat dari file assets/warnings/<jenis>.txt dengan fallback ke .json.
 */
function loadWarningTemplates(violationType) {
  const warningsDir = path.resolve(process.cwd(), config.paths.assetsWarnings || './assets/warnings');
  const normType = normalizeViolationType(violationType);

  // Mapping nama alias file
  const fileCandidates = [
    `${normType}.txt`,
    normType === 'kasar' ? 'toxic.txt' : (normType === 'stiker' ? 'spam.txt' : 'link.txt'),
    `${normType}.json`,
    normType === 'kasar' ? 'toxic.json' : (normType === 'stiker' ? 'spam.json' : 'link.json')
  ];

  for (const fileName of fileCandidates) {
    const filePath = path.join(warningsDir, fileName);
    if (fs.existsSync(filePath)) {
      try {
        const rawContent = fs.readFileSync(filePath, 'utf-8');
        if (fileName.endsWith('.txt')) {
          return parseWarningTxt(rawContent);
        } else {
          return JSON.parse(rawContent);
        }
      } catch (err) {
        logger.error(`[Responder] Gagal memuat file template ${fileName}:`, err.message);
      }
    }
  }

  return null;
}

/**
 * Membaca kalimat umum dari assets/warnings/bot.txt (sekat: notadmin, jadiadmin).
 */
export function getBotWarningText(section, placeholders = {}) {
  const warningsDir = path.resolve(process.cwd(), config.paths.assetsWarnings || './assets/warnings');
  const botTxtPath = path.join(warningsDir, 'bot.txt');
  const secKey = String(section).toLowerCase();

  let list = null;
  if (fs.existsSync(botTxtPath)) {
    try {
      const raw = fs.readFileSync(botTxtPath, 'utf-8');
      const parsed = parseWarningTxt(raw);
      if (parsed[secKey] && parsed[secKey].length > 0) {
        list = parsed[secKey];
      }
    } catch (err) {
      logger.error('[Responder] Gagal memuat bot.txt:', err.message);
    }
  }

  if (!list || list.length === 0) {
    list = DEFAULT_BOT_TEXTS[secKey] || ['Bot bertindak.'];
  }

  const pickKey = `bot_${secKey}`;
  let sentence = randomPicker.pick(pickKey, list);
  if (!sentence) sentence = list[0];

  // Placeholder replacement
  const userTag = placeholders.user || '@user';
  if (sentence.includes('{user}')) {
    sentence = sentence.replace(/{user}/g, userTag);
  }
  sentence = sentence
    .replace(/{n}/g, String(placeholders.n ?? ''))
    .replace(/{max}/g, String(placeholders.max ?? '3'))
    .replace(/{jeda}/g, String(placeholders.jeda ?? '30'));

  return sentence;
}

/**
 * Memilih kalimat peringatan sesuai jenis dan tier, lalu mengganti placeholder.
 * Jika kalimat tidak mengandung {user}, otomatis awali dengan mention pelanggar.
 */
export function getFormattedWarningText(violationType, tier, placeholders = {}) {
  const normType = normalizeViolationType(violationType);
  const tierKey = String(tier).toLowerCase();

  const templates = loadWarningTemplates(normType);
  let list = templates && Array.isArray(templates[tierKey]) && templates[tierKey].length > 0
    ? templates[tierKey]
    : null;

  // Fallback ke daftar default
  if (!list || list.length === 0) {
    const fallbackCategory = DEFAULT_FALLBACK_TEXTS[normType] || DEFAULT_FALLBACK_TEXTS.kasar;
    list = fallbackCategory[tierKey] || fallbackCategory['1'] || ['Woi jangan melanggar aturan grup!'];
  }

  const pickKey = `warn_${normType}_${tierKey}`;
  let sentence = randomPicker.pick(pickKey, list);
  if (!sentence) {
    sentence = list[0];
  }

  const userReplacement = placeholders.user || '@user';

  // Jika kalimat tidak mengandung {user}, otomatis awali dengan mention pelanggar
  if (!sentence.includes('{user}')) {
    sentence = `${userReplacement} ${sentence}`;
  } else {
    sentence = sentence.replace(/{user}/g, userReplacement);
  }

  const nReplacement = placeholders.n ?? tierKey;
  const maxReplacement = placeholders.max ?? (config.moderation?.maxWarn || 3);
  const jedaReplacement = placeholders.jeda ?? (config.moderation?.kickDelaySec || 30);

  sentence = sentence
    .replace(/{n}/g, String(nReplacement))
    .replace(/{max}/g, String(maxReplacement))
    .replace(/{jeda}/g, String(jedaReplacement));

  return sentence;
}

/**
 * Mengambil buffer stiker acak dari assets/stickers/ berdasarkan tahap (tier).
 * Mendukung pengelompokan subfolder: 1-2, 3, final, notadmin.
 */
export async function getRandomStickerBuffer(tier = null) {
  try {
    const stickersDir = path.resolve(process.cwd(), config.paths.assetsStickers || './assets/stickers');
    if (!fs.existsSync(stickersDir)) return null;

    let targetSubdir = null;
    if (tier !== null && tier !== undefined) {
      const tierStr = String(tier).toLowerCase().trim();
      if (tierStr === '1' || tierStr === '2') {
        targetSubdir = '1-2';
      } else if (tierStr === '3') {
        targetSubdir = '3';
      } else if (tierStr === '4' || tierStr === 'final') {
        targetSubdir = 'final';
      } else if (tierStr === 'notadmin') {
        targetSubdir = 'notadmin';
      }
    }

    let files = [];
    let poolKey = 'mod_sticker_pool';

    if (targetSubdir) {
      const specificDir = path.join(stickersDir, targetSubdir);
      if (fs.existsSync(specificDir)) {
        files = (await fs.promises.readdir(specificDir))
          .filter((f) => f.toLowerCase().endsWith('.webp'))
          .map((f) => path.join(specificDir, f));
        poolKey = `mod_sticker_${targetSubdir}`;
      }
    }

    // Jika subfolder kosong atau tier tidak dispesifikasikan, ambil semua file .webp
    if (files.length === 0) {
      const allWebp = [];
      const scanDir = async (dir) => {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          const res = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await scanDir(res);
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.webp')) {
            allWebp.push(res);
          }
        }
      };
      await scanDir(stickersDir);
      files = allWebp;
    }

    if (files.length === 0) return null;

    const chosen = randomPicker.pick(poolKey, files);
    if (!chosen) return null;

    return await fs.promises.readFile(chosen);
  } catch (err) {
    logger.error('[Responder] Gagal memuat stiker acak:', err.message);
    return null;
  }
}

/**
 * Mengambil buffer voice note acak dari assets/audio/ jika tersedia.
 */
async function getRandomAudioBuffer() {
  try {
    const audioDir = path.resolve(process.cwd(), config.paths.assetsAudio || './assets/audio');
    if (!fs.existsSync(audioDir)) return null;

    const files = (await fs.promises.readdir(audioDir)).filter((f) => {
      const ext = path.extname(f).toLowerCase();
      return AUDIO_EXTENSIONS.includes(ext);
    });
    if (files.length === 0) return null;

    const chosen = randomPicker.pick('mod_audio_pool', files);
    if (!chosen) return null;

    const fullPath = path.join(audioDir, chosen);
    const buffer = await fs.promises.readFile(fullPath);

    const ext = path.extname(chosen).toLowerCase();
    let mimetype = 'audio/mpeg';
    if (ext === '.ogg' || ext === '.opus') {
      mimetype = 'audio/ogg; codecs=opus';
    } else if (ext === '.m4a') {
      mimetype = 'audio/mp4';
    }

    return { buffer, mimetype };
  } catch (err) {
    logger.error('[Responder] Gagal memuat voice note acak:', err.message);
    return null;
  }
}

/**
 * Mengirim balasan peringatan moderasi (1, 2, 3, atau final).
 *
 * @param {object} ctx Context Baileys
 * @param {string} targetJid JID pengguna yang melanggar
 * @param {string|number} tier '1', '2', '3', atau 'final'
 * @param {string} violationType 'kasar', 'stiker', 'link'
 * @param {object} extraPlaceholders Nilai tambahan untuk placeholder
 */
export async function sendModerationReply(ctx, targetJid, tier, violationType, extraPlaceholders = {}) {
  const groupId = ctx.groupId;
  const userNum = normalizeNumber(targetJid);
  const mentionTag = `@${userNum}`;

  // 1. Cek kuota pengiriman grup per menit
  if (!checkGroupRateLimit(groupId)) {
    return;
  }

  // 2. Susun kalimat peringatan
  const placeholders = {
    user: mentionTag,
    n: tier === 'final' ? 4 : tier,
    max: config.moderation?.maxWarn || 3,
    jeda: config.moderation?.kickDelaySec || 30,
    ...extraPlaceholders
  };

  const textMessage = getFormattedWarningText(violationType, tier, placeholders);
  const mediaConfig = config.moderation?.media?.[tier] || { sticker: false, vn: false };

  // 3. Kirim teks melalui antrean rateLimiter
  try {
    await rateLimiter.enqueue(() =>
      ctx.sock.sendMessage(
        groupId,
        {
          text: textMessage,
          mentions: [targetJid, ...(extraPlaceholders.extraMentions || [])]
        },
        { quoted: ctx.rawMessage }
      )
    );
  } catch (err) {
    logger.error('[Responder] Gagal mengirim teks moderasi:', err.message);
  }

  // 4. Kirim stiker jika dikonfigurasi dan stiker tersedia (urutan: text -> stiker)
  if (mediaConfig.sticker) {
    try {
      const stickerBuf = await getRandomStickerBuffer(tier);
      if (stickerBuf) {
        await rateLimiter.enqueue(() =>
          ctx.sock.sendMessage(groupId, { sticker: stickerBuf })
        );
      }
    } catch (err) {
      logger.error('[Responder] Gagal mengirim stiker moderasi:', err.message);
    }
  }

  // 5. Kirim VN jika dikonfigurasi dan audio tersedia
  if (mediaConfig.vn) {
    try {
      const audioData = await getRandomAudioBuffer();
      if (audioData) {
        await rateLimiter.enqueue(() =>
          ctx.sock.sendMessage(groupId, {
            audio: audioData.buffer,
            mimetype: audioData.mimetype,
            ptt: true
          })
        );
      }
    } catch (err) {
      logger.error('[Responder] Gagal mengirim audio moderasi:', err.message);
    }
  }
}

/**
 * Mengirim notifikasi setelah pengguna dikeluarkan dari grup ("kicked").
 * Bersifat opsional: jika [kicked] tidak ada di file, tidak ada pesan yang dikirim.
 */
export async function sendKickedReply(ctx, targetJid, violationType) {
  const normType = normalizeViolationType(violationType);
  const templates = loadWarningTemplates(normType);

  // Jika tidak ada sekat [kicked], jangan kirim apa-apa
  if (!templates || !templates.kicked || templates.kicked.length === 0) {
    return;
  }

  const groupId = ctx.groupId;
  const userNum = normalizeNumber(targetJid);
  const mentionTag = `@${userNum}`;

  const placeholders = {
    user: mentionTag,
    n: 4,
    max: config.moderation?.maxWarn || 3,
    jeda: config.moderation?.kickDelaySec || 30
  };

  const kickedText = getFormattedWarningText(violationType, 'kicked', placeholders);

  try {
    await rateLimiter.enqueue(() =>
      ctx.sock.sendMessage(
        groupId,
        {
          text: kickedText,
          mentions: [targetJid]
        }
      )
    );
  } catch (err) {
    logger.error('[Responder] Gagal mengirim pesan kicked:', err.message);
  }
}

/**
 * Menangani event saat bot sendiri dipromosikan menjadi admin grup.
 * Mengirim satu kalimat acak dari [jadiadmin] (maksimal sekali per grup per 10 menit).
 */
export async function handleBotPromoted(sock, groupId) {
  try {
    const cdKey = `jadiadmin:${groupId}`;
    if (cooldown.check(cdKey).onCooldown) {
      logger.debug(`[Responder] Sambutan jadiadmin di grup ${groupId} masih cooldown 10 menit.`);
      return;
    }
    cooldown.set(cdKey, 600); // 10 menit

    const sentence = getBotWarningText('jadiadmin');
    logger.info(`[Responder] Bot dipromosikan jadi admin di ${groupId}, mengirim sambutan jadiadmin.`);

    await rateLimiter.enqueue(() =>
      sock.sendMessage(groupId, {
        text: sentence
      })
    );
  } catch (err) {
    logger.error('[Responder] Gagal mengirim pesan jadiadmin:', err.message);
  }
}

export default {
  normalizeViolationType,
  parseWarningTxt,
  checkGroupRateLimit,
  getBotWarningText,
  getFormattedWarningText,
  getRandomStickerBuffer,
  sendModerationReply,
  sendKickedReply,
  handleBotPromoted
};
