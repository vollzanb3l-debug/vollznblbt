import fs from 'fs';
import path from 'path';
import { loadEnv } from '../src/utils/index.js';

// Pastikan .env langsung dimuat saat config diakses
loadEnv();

function resolveYtDlpPath() {
  if (process.env.YTDLP_PATH && process.env.YTDLP_PATH !== 'yt-dlp') {
    return process.env.YTDLP_PATH;
  }
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python313', 'Scripts', 'yt-dlp.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'Scripts', 'yt-dlp.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'Scripts', 'yt-dlp.exe'),
      path.join(process.env.APPDATA || '', 'Python', 'Scripts', 'yt-dlp.exe'),
      path.join(process.cwd(), 'bin', 'yt-dlp.exe')
    ];
    for (const p of candidates) {
      if (p && fs.existsSync(p)) return p;
    }
  }
  return process.env.YTDLP_PATH || 'yt-dlp';
}

function resolveFfmpegPath() {
  if (process.env.FFMPEG_PATH && process.env.FFMPEG_PATH !== 'ffmpeg') {
    return process.env.FFMPEG_PATH;
  }
  if (process.platform === 'win32') {
    const wingetPkg = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkg)) {
      try {
        const dirs = fs.readdirSync(wingetPkg);
        for (const d of dirs) {
          if (d.toLowerCase().includes('ffmpeg')) {
            const base = path.join(wingetPkg, d);
            const tryPaths = [
              path.join(base, 'bin', 'ffmpeg.exe'),
              path.join(base, 'ffmpeg.exe')
            ];
            try {
              const subs = fs.readdirSync(base);
              for (const s of subs) {
                tryPaths.push(path.join(base, s, 'bin', 'ffmpeg.exe'));
                tryPaths.push(path.join(base, s, 'ffmpeg.exe'));
              }
            } catch { }
            for (const tp of tryPaths) {
              if (fs.existsSync(tp)) return tp;
            }
          }
        }
      } catch { }
    }
    const standardPaths = [
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      path.join(process.env.ProgramFiles || '', 'ffmpeg', 'bin', 'ffmpeg.exe'),
      path.join(process.cwd(), 'bin', 'ffmpeg.exe')
    ];
    for (const sp of standardPaths) {
      if (fs.existsSync(sp)) return sp;
    }
  }
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

function resolveFfprobePath() {
  if (process.env.FFPROBE_PATH && process.env.FFPROBE_PATH !== 'ffprobe') {
    return process.env.FFPROBE_PATH;
  }
  if (process.platform === 'win32') {
    const wingetPkg = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkg)) {
      try {
        const dirs = fs.readdirSync(wingetPkg);
        for (const d of dirs) {
          if (d.toLowerCase().includes('ffmpeg')) {
            const base = path.join(wingetPkg, d);
            const tryPaths = [
              path.join(base, 'bin', 'ffprobe.exe'),
              path.join(base, 'ffprobe.exe')
            ];
            try {
              const subs = fs.readdirSync(base);
              for (const s of subs) {
                tryPaths.push(path.join(base, s, 'bin', 'ffprobe.exe'));
                tryPaths.push(path.join(base, s, 'ffprobe.exe'));
              }
            } catch { }
            for (const tp of tryPaths) {
              if (fs.existsSync(tp)) return tp;
            }
          }
        }
      } catch { }
    }
    const standardPaths = [
      'C:\\ffmpeg\\bin\\ffprobe.exe',
      path.join(process.env.ProgramFiles || '', 'ffmpeg', 'bin', 'ffprobe.exe'),
      path.join(process.cwd(), 'bin', 'ffprobe.exe')
    ];
    for (const sp of standardPaths) {
      if (fs.existsSync(sp)) return sp;
    }
  }
  return process.env.FFPROBE_PATH || 'ffprobe';
}

export const config = {
  get botName() { return process.env.BOT_NAME || 'Vollzanbel Bot'; },
  get prefix() {
    const raw = process.env.BOT_PREFIX || process.env.PREFIX;
    if (!raw || raw.startsWith('/data/data') || raw.includes('/com.termux/') || raw.includes('/usr') || raw.length > 5) {
      return '/';
    }
    return raw;
  },
  get ownerNumber() { return process.env.OWNER_NUMBER || ''; },
  get ownerLid() { return process.env.OWNER_LID || ''; },
  get botPhoneNumber() { return process.env.BOT_PHONE_NUMBER || ''; },
  get logLevel() { return process.env.LOG_LEVEL || 'info'; },
  get ytdlpPath() { return resolveYtDlpPath(); },
  get ffmpegPath() { return resolveFfmpegPath(); },
  get ffprobePath() { return resolveFfprobePath(); },
  get timezone() { return process.env.TIMEZONE || 'Asia/Jakarta'; },

  // Rate Limiting (Antrean kirim global anti-banned WhatsApp)
  rateLimit: {
    minDelayMs: 1000,
    maxDelayMs: 3000
  },

  // Pengaturan Moderasi Grup
  moderation: {
    dryRun: true, // Default true: saat true, bot hanya menulis [DRY-RUN] dan TIDAK menghapus/kick
    maxWarn: 3,
    warnExpiryDays: 7,
    cooldownSec: 30, // Default 30 detik jeda abaikan pelanggaran sejenis dari user setelah peringatan
    countMode: 'total', // 'total' (semua jenis dijumlah, default) atau 'perType' (terpisah per jenis)
    link: {
      max: 3,       // Peringatan jika lebih dari 3 pesan link
      windowSec: 30 // dalam rentang 30 detik
    },
    stiker: {
      max: 5,       // Peringatan jika lebih dari 5 stiker
      windowSec: 20 // dalam rentang 20 detik
    },
    whitelistDomains: ['chat.whatsapp.com', 'whatsapp.com'],
    kickDelaySec: 30, // Default 30 detik jeda sebelum kick
    maxMsgPerMin: 6, // Maksimal pesan balasan moderasi per grup per menit
    media: {
      1: { sticker: true, vn: false },
      2: { sticker: true, vn: false },
      3: { sticker: true, vn: false },
      final: { sticker: true, vn: true },
      notadmin: { sticker: true, vn: false }
    }
  },

  // Pengaturan Keaktifan Owner (Fase 13)
  owner: {
    activeWindowMin: 5, // Batas waktu (menit) aktivitas owner dianggap sedang aktif
    usePresence: false  // Eksperimental: berlangganan status presence Baileys (default false)
  },

  // Pengaturan Pengingat Otomatis (Fase 11 & 14)
  reminder: {
    maxRepeat: 10,           // Maksimal total pengulangan kirim (termasuk yang pertama)
    defaultIntervalSec: 120, // Interval default antar pengulangan (120 detik / 2 menit)
    minIntervalSec: 60       // Interval minimal pengulangan (60 detik)
  },

  // Pengaturan Toggle Fitur Default (Grup)
  defaultToggles: {
    moderation: true,
    autoreply: true,
    toxicFilter: true,
    antiSpamSticker: true,
    antiSpamLink: true,
    downloader: false
  },

  // Pengaturan Media Downloader (Fase 8, 10, 17)
  dl: {
    allowedHosts: [
      'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be',
      'facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'fb.watch',
      'instagram.com', 'www.instagram.com', 'instagr.am',
      'tiktok.com', 'www.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'm.tiktok.com'
    ],
    maxHeight: 1080,
    maxInlineMB: 16,
    maxDurationMin: 0, // 0 = tak terbatas durasi (Fase 17)
    maxSafeMB: 100,
    maxFileMB: 100, // Batas keras 100 MB
    cooldownSec: 30,
    timeoutSec: 900, // 15 menit
    timeoutMs: 15 * 60 * 1000,
    allowTranscode: false,
    transcode: {
      maxDurationSec: 180
    }
  },

  // Pengaturan /play, /play3, /play4 (Fase 17)
  play: {
    vnKbps: 64,       // Bitrate audio OGG/Opus voice note
    videoHeight: 360  // Resolusi default video /play4
  },

  // Pengaturan /remove background (Fase 18)
  bgremove: {
    engine: 'grabcut', // Mesin default (bisa dikembangkan nanti)
    maxSide: 1024,     // Sisi terpanjang gambar saat proses GrabCut
    timeoutSec: 60     // Batas waktu pemrosesan penghapusan background (60 detik)
  },

  // Path Direktori & File Runtime
  paths: {
    db: './data/db.json',
    tmp: './data/tmp',
    sessions: './data/sessions',
    backup: './data/backup',
    logs: './logs',
    assetsText: './assets/text',
    assetsWarnings: './assets/warnings',
    assetsStickers: './assets/stickers',
    assetsAudio: './assets/audio',
    assetsImages: './assets/images'
  }
};

export default config;
