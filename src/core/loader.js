import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import logger from './logger.js';

class ModuleLoader {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.features = new Map();
  }

  async _findJsFiles(dir) {
    const results = [];
    if (!fs.existsSync(dir)) return results;

    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const subFiles = await this._findJsFiles(fullPath);
        results.push(...subFiles);
      } else if (entry.isFile() && entry.name.endsWith('.js')) {
        results.push(fullPath);
      }
    }
    return results;
  }

  async loadCommands() {
    this.commands.clear();
    this.aliases.clear();

    const commandsDir = path.resolve(process.cwd(), 'src/commands');
    const files = await this._findJsFiles(commandsDir);

    for (const file of files) {
      try {
        const fileUrl = pathToFileURL(file).href;
        const module = await import(fileUrl);
        const cmd = module.default || module;

        if (!cmd || !cmd.name || typeof cmd.execute !== 'function') {
          continue;
        }

        const commandName = cmd.name.toLowerCase();
        this.commands.set(commandName, cmd);

        if (Array.isArray(cmd.aliases)) {
          for (const alias of cmd.aliases) {
            this.aliases.set(alias.toLowerCase(), commandName);
          }
        }
      } catch (err) {
        logger.error(`[Loader] Gagal memuat command dari ${file}:`, err.message);
      }
    }

    logger.info(`[Loader] Berhasil memuat ${this.commands.size} perintah (commands).`);
  }

  async loadFeatures() {
    this.features.clear();

    const featuresDir = path.resolve(process.cwd(), 'src/features');
    const files = await this._findJsFiles(featuresDir);

    for (const file of files) {
      try {
        const fileUrl = pathToFileURL(file).href;
        const module = await import(fileUrl);
        const feat = module.default || module;

        if (!feat || !feat.name) {
          continue;
        }

        this.features.set(feat.name.toLowerCase(), feat);
      } catch (err) {
        logger.error(`[Loader] Gagal memuat feature dari ${file}:`, err.message);
      }
    }

    logger.info(`[Loader] Berhasil memuat ${this.features.size} fitur otomatis (features).`);
  }

  getCommand(inputName) {
    if (!inputName) return null;
    const clean = inputName.toLowerCase();
    if (this.commands.has(clean)) {
      return this.commands.get(clean);
    }
    if (this.aliases.has(clean)) {
      const realName = this.aliases.get(clean);
      return this.commands.get(realName);
    }
    return null;
  }

  getCommandsByCategory() {
    const categories = {};
    for (const cmd of this.commands.values()) {
      const cat = cmd.category || 'general';
      if (!categories[cat]) {
        categories[cat] = [];
      }
      categories[cat].push(cmd);
    }
    return categories;
  }

  async loadAll() {
    await this.loadCommands();
    await this.loadFeatures();
  }
}

export const loader = new ModuleLoader();
export default loader;
