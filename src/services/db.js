import fs from 'fs';
import path from 'path';
import config from '../../config/default.js';
import logger from '../core/logger.js';

export const DEFAULT_FEATURES = {
  autoreply: false,
  antitoxic: false,
  antispam: false,
  antilink: false,
  downloader: false
};

class JsonDatabase {
  constructor() {
    this.dbPath = path.resolve(process.cwd(), config.paths.db);
    this.tmpDir = path.resolve(process.cwd(), config.paths.tmp);
    this.data = {
      groups: {},
      users: {},
      reminders: [],
      settings: {
        globalFeatures: {
          autoreply: true,
          antitoxic: true,
          antispam: true,
          antilink: true,
          downloader: true
        }
      },
      stats: {
        commandsUsed: 0,
        startTime: Date.now()
      }
    };
    this.isLoaded = false;
  }

  async init() {
    try {
      const dataDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      if (!fs.existsSync(this.tmpDir)) {
        fs.mkdirSync(this.tmpDir, { recursive: true });
      }

      if (fs.existsSync(this.dbPath)) {
        const raw = fs.readFileSync(this.dbPath, 'utf-8');
        this.data = { ...this.data, ...JSON.parse(raw) };
        if (!Array.isArray(this.data.reminders)) {
          this.data.reminders = [];
        }
        logger.info(`Database berhasil dimuat dari ${config.paths.db}`);
      } else {
        await this.save();
        logger.info(`Database baru diinisialisasi di ${config.paths.db}`);
      }
      this.isLoaded = true;
    } catch (err) {
      logger.error('Gagal memuat database JSON:', err.message);
      this.isLoaded = true;
    }
  }

  get(keyPath, defaultValue = null) {
    if (!keyPath) return this.data;
    const keys = keyPath.split('.');
    let curr = this.data;
    for (const k of keys) {
      if (curr === undefined || curr === null) return defaultValue;
      curr = curr[k];
    }
    return curr !== undefined ? curr : defaultValue;
  }

  set(keyPath, value) {
    const keys = keyPath.split('.');
    let curr = this.data;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (curr[k] === undefined || typeof curr[k] !== 'object') {
        curr[k] = {};
      }
      curr = curr[k];
    }
    curr[keys[keys.length - 1]] = value;
  }

  /**
   * Mengambil status fitur grup (default semua false jika belum diatur).
   */
  getGroupFeatures(groupId) {
    if (!groupId) return { ...DEFAULT_FEATURES };
    if (!this.data.groups[groupId]) {
      this.data.groups[groupId] = { features: { ...DEFAULT_FEATURES } };
    } else if (!this.data.groups[groupId].features) {
      this.data.groups[groupId].features = { ...DEFAULT_FEATURES };
    }
    return { ...DEFAULT_FEATURES, ...this.data.groups[groupId].features };
  }

  /**
   * Mengubah status saklar fitur di grup tertentu dan menyimpannya secara atomik.
   */
  async setGroupFeature(groupId, featureName, enabled) {
    if (!groupId || !featureName) return;
    if (!this.data.groups[groupId]) {
      this.data.groups[groupId] = { features: { ...DEFAULT_FEATURES } };
    } else if (!this.data.groups[groupId].features) {
      this.data.groups[groupId].features = { ...DEFAULT_FEATURES };
    }
    this.data.groups[groupId].features[featureName] = Boolean(enabled);
    await this.save();
  }

  /**
   * Cek status kill switch global untuk fitur tertentu.
   */
  getGlobalFeature(featureName) {
    return this.get(`settings.globalFeatures.${featureName}`, true);
  }

  /**
   * Ubah status kill switch global untuk fitur tertentu.
   */
  async setGlobalFeature(featureName, enabled) {
    this.set(`settings.globalFeatures.${featureName}`, Boolean(enabled));
    await this.save();
  }

  /**
   * Memeriksa apakah fitur aktif untuk grup:
   * Jika kill switch global mati (false), fitur otomatis nonaktif untuk semua grup.
   * Jika global aktif, ikuti saklar per grup (default: false).
   */
  isFeatureEnabled(groupId, featureName) {
    const globalStatus = this.getGlobalFeature(featureName);
    if (!globalStatus) return false;
    if (!groupId) return false;
    const groupFeatures = this.getGroupFeatures(groupId);
    return Boolean(groupFeatures[featureName]);
  }

  /**
   * Mengambil data peringatan aktif untuk user di grup (memfilter yang sudah kedaluwarsa).
   */
  getGroupWarnings(groupId, userId, expiryDays = 7, violationType = null) {
    if (!groupId || !userId) return { count: 0, history: [] };
    const now = Date.now();
    const expiryMs = expiryDays * 24 * 3600 * 1000;

    const userWarns = this.data.groups?.[groupId]?.warnings?.[userId];
    if (!userWarns || !Array.isArray(userWarns.history)) {
      return { count: 0, history: [] };
    }

    const activeHistory = userWarns.history.filter((h) => now - h.timestamp < expiryMs);
    const countMode = config.moderation?.countMode || 'total';

    let count = activeHistory.length;
    if (countMode === 'perType' && violationType) {
      count = activeHistory.filter((h) => (h.type || 'kasar') === violationType).length;
    }

    return {
      count,
      history: activeHistory
    };
  }

  /**
   * Menambahkan poin peringatan baru untuk user di grup.
   */
  async addGroupWarning(groupId, userId, reason = 'pelanggaran', expiryDays = 7, violationType = 'kasar') {
    if (!groupId || !userId) return 0;
    if (!this.data.groups[groupId]) this.data.groups[groupId] = {};
    if (!this.data.groups[groupId].warnings) this.data.groups[groupId].warnings = {};
    if (!this.data.groups[groupId].warnings[userId]) {
      this.data.groups[groupId].warnings[userId] = { history: [] };
    }

    const { history } = this.getGroupWarnings(groupId, userId, expiryDays);
    history.push({
      reason,
      type: violationType,
      timestamp: Date.now()
    });

    this.data.groups[groupId].warnings[userId].history = history;
    await this.save();

    const countMode = config.moderation?.countMode || 'total';
    if (countMode === 'perType') {
      return history.filter((h) => (h.type || 'kasar') === violationType).length;
    }
    return history.length;
  }

  /**
   * Mengatur secara manual tahap peringatan user di grup ke angka tertentu (1-4).
   */
  async setGroupWarningStage(groupId, userId, stage = 1, reason = 'peringatan manual', expiryDays = 7, violationType = 'kasar') {
    if (!groupId || !userId) return 0;
    if (!this.data.groups[groupId]) this.data.groups[groupId] = {};
    if (!this.data.groups[groupId].warnings) this.data.groups[groupId].warnings = {};

    const now = Date.now();
    const newHistory = [];
    for (let i = 0; i < stage; i++) {
      newHistory.push({
        reason,
        type: violationType,
        timestamp: now - (stage - 1 - i) * 1000
      });
    }

    this.data.groups[groupId].warnings[userId] = { history: newHistory };
    await this.save();
    return stage;
  }

  /**
   * Mereset seluruh peringatan user di grup menjadi 0.
   */
  async resetGroupWarnings(groupId, userId) {
    if (this.data.groups?.[groupId]?.warnings?.[userId]) {
      this.data.groups[groupId].warnings[userId].history = [];
      await this.save();
    }
  }

  async save() {
    const tempFile = path.join(
      this.tmpDir,
      `db_temp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.json`
    );

    try {
      const content = JSON.stringify(this.data, null, 2);
      await fs.promises.writeFile(tempFile, content, 'utf-8');
      await fs.promises.rename(tempFile, this.dbPath);
    } catch (err) {
      logger.error('Gagal menyimpan database secara atomik:', err.message);
      try {
        if (fs.existsSync(tempFile)) {
          await fs.promises.unlink(tempFile);
        }
      } catch {}
      throw err;
    }
  }
}

export const db = new JsonDatabase();
export default db;
