import fs from 'fs';
import path from 'path';
import config from '../../config/default.js';

const LEVELS = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
};

const COLORS = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m'
};

class Logger {
  constructor() {
    this.currentLevel = (process.env.LOG_LEVEL || config.logLevel || 'info').toLowerCase();
  }

  _shouldLog(level) {
    const currentScore = LEVELS[this.currentLevel] ?? 1;
    const targetScore = LEVELS[level] ?? 1;
    return targetScore >= currentScore;
  }

  _timestamp() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const y = now.getFullYear();
    const mo = pad(now.getMonth() + 1);
    const d = pad(now.getDate());
    const h = pad(now.getHours());
    const mi = pad(now.getMinutes());
    const s = pad(now.getSeconds());
    return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
  }

  _writeToFile(line) {
    try {
      const logsDir = path.resolve(process.cwd(), config.paths.logs);
      if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
      }
      fs.appendFileSync(path.join(logsDir, 'combined.log'), line + '\n', 'utf-8');
    } catch {
      // Abaikan kegagalan tulis file log agar proses utama tidak crash
    }
  }

  debug(...args) {
    if (!this._shouldLog('debug')) return;
    const time = this._timestamp();
    const message = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
    console.log(`${COLORS.dim}[${time}]${COLORS.reset} ${COLORS.magenta}[DEBUG]${COLORS.reset} ${message}`);
    this._writeToFile(`[${time}] [DEBUG] ${message}`);
  }

  info(...args) {
    if (!this._shouldLog('info')) return;
    const time = this._timestamp();
    const message = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
    console.log(`${COLORS.dim}[${time}]${COLORS.reset} ${COLORS.cyan}[INFO]${COLORS.reset}  ${message}`);
    this._writeToFile(`[${time}] [INFO] ${message}`);
  }

  warn(...args) {
    if (!this._shouldLog('warn')) return;
    const time = this._timestamp();
    const message = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
    console.warn(`${COLORS.dim}[${time}]${COLORS.reset} ${COLORS.yellow}[WARN]${COLORS.reset}  ${message}`);
    this._writeToFile(`[${time}] [WARN] ${message}`);
  }

  error(...args) {
    if (!this._shouldLog('error')) return;
    const time = this._timestamp();
    const message = args.map((a) => (typeof a === 'object' ? (a instanceof Error ? a.stack || a.message : JSON.stringify(a)) : String(a))).join(' ');
    console.error(`${COLORS.dim}[${time}]${COLORS.reset} ${COLORS.red}[ERROR]${COLORS.reset} ${message}`);
    this._writeToFile(`[${time}] [ERROR] ${message}`);
  }
}

export const logger = new Logger();
export default logger;
