import fs from 'fs';
import path from 'path';

export function loadEnv(filePath = '.env') {
  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(filePath);
      return;
    } catch {
      // Abaikan jika node engine tidak menemukan file
    }
  }

  const resolved = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolved)) return;

  try {
    const content = fs.readFileSync(resolved, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key === 'PREFIX') {
        process.env.BOT_PREFIX = val;
      }
      if (!(key in process.env) || (key === 'PREFIX' && String(process.env.PREFIX).includes('com.termux'))) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.error('[ENV] Gagal memuat file .env:', err.message);
  }
}

export function formatUptime(seconds) {
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  const parts = [];
  if (d > 0) parts.push(`${d} hari`);
  if (h > 0) parts.push(`${h} jam`);
  if (m > 0) parts.push(`${m} menit`);
  parts.push(`${s} detik`);
  return parts.join(', ');
}

export function normalizeNumber(jidOrNumber) {
  if (!jidOrNumber) return '';
  const clean = String(jidOrNumber).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  return clean.replace(/^(\+?62|0)/, '');
}

export function normalizeJid(jid) {
  if (!jid) return '';
  const [userAndDevice, domain] = String(jid).split('@');
  const user = userAndDevice.split(':')[0];
  return domain ? `${user}@${domain}` : user;
}

export function extractText(m) {
  if (!m || !m.message) return '';
  const msg = m.message;

  const content = msg.ephemeralMessage?.message ||
                  msg.viewOnceMessage?.message ||
                  msg.viewOnceMessageV2?.message ||
                  msg.documentWithCaptionMessage?.message ||
                  msg;

  if (content.conversation) return content.conversation;
  if (content.extendedTextMessage?.text) return content.extendedTextMessage.text;
  if (content.imageMessage?.caption) return content.imageMessage.caption;
  if (content.videoMessage?.caption) return content.videoMessage.caption;
  if (content.documentMessage?.caption) return content.documentMessage.caption;

  return '';
}

export const URL_REGEX = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/gi;

/**
 * Menghitung ukuran direktori secara rekursif dalam bytes.
 */
export async function getDirSize(dirPath) {
  let total = 0;
  if (!fs.existsSync(dirPath)) return 0;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += await getDirSize(full);
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(full);
        total += stat.size;
      }
    }
  } catch {
    return 0;
  }
  return total;
}

/**
 * Format bytes ke satuan string manusiawi (B, KB, MB, GB).
 */
export function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export default {
  loadEnv,
  formatUptime,
  normalizeNumber,
  normalizeJid,
  extractText,
  URL_REGEX,
  getDirSize,
  formatBytes
};
