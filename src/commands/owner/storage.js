import path from 'path';
import { getDirSize, formatBytes } from '../../utils/index.js';

export default {
  name: 'storage',
  aliases: ['penyimpanan', 'disk', 'memori'],
  category: 'owner',
  ownerOnly: true,
  hidden: true,
  description: 'Mengecek rincian penggunaan ruang penyimpanan pada folder data, assets, dan logs',
  usage: '/storage',
  cooldown: 3,
  execute: async (ctx) => {
    const rootDir = process.cwd();

    const dataPath = path.join(rootDir, 'data');
    const assetsPath = path.join(rootDir, 'assets');
    const logsPath = path.join(rootDir, 'logs');

    // Sub-folder data/
    const sessionsPath = path.join(dataPath, 'sessions');
    const backupPath = path.join(dataPath, 'backup');
    const tmpPath = path.join(dataPath, 'tmp');

    // Sub-folder assets/
    const stickersPath = path.join(assetsPath, 'stickers');
    const audioPath = path.join(assetsPath, 'audio');
    const textPath = path.join(assetsPath, 'text');

    // Hitung ukuran
    const [
      dataSize,
      assetsSize,
      logsSize,
      sessionsSize,
      backupSize,
      tmpSize,
      stickersSize,
      audioSize,
      textSize
    ] = await Promise.all([
      getDirSize(dataPath),
      getDirSize(assetsPath),
      getDirSize(logsPath),
      getDirSize(sessionsPath),
      getDirSize(backupPath),
      getDirSize(tmpPath),
      getDirSize(stickersPath),
      getDirSize(audioPath),
      getDirSize(textPath)
    ]);

    const totalUsage = dataSize + assetsSize + logsSize;

    const text = `📦 *RINCIAN PENYIMPANAN BOT*\n\n` +
      `📁 *data/* ➔ *${formatBytes(dataSize)}*\n` +
      `  • Sesi WA (\`sessions/\`): ${formatBytes(sessionsSize)}\n` +
      `  • Cadangan (\`backup/\`): ${formatBytes(backupSize)}\n` +
      `  • File Sementara (\`tmp/\`): ${formatBytes(tmpSize)}\n\n` +
      `📁 *assets/* ➔ *${formatBytes(assetsSize)}*\n` +
      `  • Stiker (\`stickers/\`): ${formatBytes(stickersSize)}\n` +
      `  • Audio VN (\`audio/\`): ${formatBytes(audioSize)}\n` +
      `  • Teks Meme (\`text/\`): ${formatBytes(textSize)}\n\n` +
      `📁 *logs/* ➔ *${formatBytes(logsSize)}*\n\n` +
      `📊 *Total Terpakai:* *${formatBytes(totalUsage)}*`;

    await ctx.reply(text);
  }
};
