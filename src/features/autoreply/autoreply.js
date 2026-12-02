import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import cooldown from '../../services/cooldown.js';
import randomPicker from '../../services/randompick.js';
import logger from '../../core/logger.js';

const AUTOREPLY_CHANCE = 0.05; // Peluang 5%
const AUTOREPLY_COOLDOWN_SEC = 120; // Cooldown 2 menit per grup

export default {
  name: 'autoreply',
  category: 'autoreply',
  description: 'Balasan acak spontan berbasis peluang dan cooldown per grup',
  enabled: true,
  execute: async (ctx) => {
    // 1. Jangan pernah membalas pesan bot sendiri
    if (ctx.isFromMe) return;

    // 2. Hanya berlaku di dalam grup
    if (!ctx.isGroup || !ctx.groupId) return;

    // 3. Periksa cooldown per grup (2 menit)
    const cdKey = `autoreply:${ctx.groupId}`;
    const cdStatus = cooldown.check(cdKey);
    if (cdStatus.onCooldown) {
      return;
    }

    // 4. Periksa peluang acak (5%)
    if (Math.random() > AUTOREPLY_CHANCE) {
      return;
    }

    // 5. Kunci cooldown segera setelah peluang terpenuhi agar tidak spam
    cooldown.set(cdKey, AUTOREPLY_COOLDOWN_SEC);

    // 6. Pilih respon: kalimat acak atau stiker acak
    const availableTypes = ['kata'];

    try {
      const stickersDir = path.resolve(process.cwd(), config.paths.assetsStickers);
      if (fs.existsSync(stickersDir)) {
        const stickers = (await fs.promises.readdir(stickersDir)).filter((f) => f.toLowerCase().endsWith('.webp'));
        if (stickers.length > 0) {
          availableTypes.push('stiker');
        }
      }
    } catch {}

    const chosenType = randomPicker.pick(`autoreply_type_${ctx.groupId}`, availableTypes) || 'kata';

    logger.info(`[Autoreply] Terpicu di grup ${ctx.groupId} (Tipe: ${chosenType})`);

    // A. Balasan berupa Stiker
    if (chosenType === 'stiker') {
      try {
        const stickersDir = path.resolve(process.cwd(), config.paths.assetsStickers);
        const files = (await fs.promises.readdir(stickersDir)).filter((f) => f.toLowerCase().endsWith('.webp'));
        if (files.length > 0) {
          const chosenFile = randomPicker.pick('autoreply_stiker_pool', files);
          const buffer = await fs.promises.readFile(path.join(stickersDir, chosenFile));
          return await ctx.replyRaw({ sticker: buffer });
        }
      } catch (err) {
        logger.error('[Autoreply] Gagal mengirim stiker:', err.message);
      }
    }

    // B. Balasan berupa Kalimat Santai / Random
    try {
      const textDir = path.resolve(process.cwd(), config.paths.assetsText);
      const candidates = ['santai.json', 'random.json'];
      const allSentences = [];

      for (const file of candidates) {
        const filePath = path.join(textDir, file);
        if (fs.existsSync(filePath)) {
          const content = JSON.parse(await fs.promises.readFile(filePath, 'utf-8'));
          if (Array.isArray(content)) {
            allSentences.push(...content);
          }
        }
      }

      if (allSentences.length > 0) {
        const pickedSentence = randomPicker.pick('autoreply_text_pool', allSentences);
        await ctx.reply(pickedSentence);
      }
    } catch (err) {
      logger.error('[Autoreply] Gagal mengirim balasan teks:', err.message);
    }
  }
};
