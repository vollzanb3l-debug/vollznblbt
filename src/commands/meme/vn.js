import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import randomPicker from '../../services/randompick.js';
import logger from '../../core/logger.js';

const AUDIO_EXTENSIONS = ['.mp3', '.ogg', '.opus', '.m4a', '.wav'];

export default {
  name: 'vn',
  aliases: ['sound', 'voicenote', 'suara'],
  category: 'meme',
  ownerOnly: true,
  hidden: true,
  description: 'Voice note meme',
  usage: '/vn [nama_suara]',
  cooldown: 4,
  execute: async (ctx) => {
    const audioDir = path.resolve(process.cwd(), config.paths.assetsAudio);

    if (!fs.existsSync(audioDir)) {
      return await ctx.reply('📂 Direktori aset audio belum tersedia.');
    }

    let files;
    try {
      files = (await fs.promises.readdir(audioDir)).filter((file) => {
        const ext = path.extname(file).toLowerCase();
        return AUDIO_EXTENSIONS.includes(ext);
      });
    } catch (err) {
      logger.error('[VN] Gagal membaca direktori audio:', err.message);
      return await ctx.reply('❌ Gagal mengakses folder audio.');
    }

    if (files.length === 0) {
      return await ctx.reply(
        '📂 *Koleksi Audio Voice Note Masih Kosong!*\n\n' +
        'Silakan masukkan file suara berformat `.mp3` atau `.ogg` ke dalam folder:\n' +
        '`assets/audio/`\n' +
        'Lalu coba panggil kembali perintah `/vn`.'
      );
    }

    const query = ctx.args.join(' ').toLowerCase().trim();
    let chosenFile = null;

    if (query) {
      // Cari nama file yang cocok
      chosenFile = files.find((file) => {
        const baseName = path.basename(file, path.extname(file)).toLowerCase();
        return baseName === query || baseName.includes(query);
      });

      if (!chosenFile) {
        const daftarTersedia = files
          .map((f) => path.basename(f, path.extname(f)))
          .slice(0, 15)
          .map((n) => `• \`${n}\``)
          .join('\n');

        return await ctx.reply(
          `🔍 Suara *"${query}"* tidak ditemukan.\n\n` +
          `Daftar suara yang tersedia:\n${daftarTersedia}\n\n` +
          `_Ketik \`/vn\` tanpa nama untuk memutar suara acak._`
        );
      }
    } else {
      // Tanpa nama: pilih acak tanpa pengulangan berdekatan
      chosenFile = randomPicker.pick('vn_acak', files);
    }

    const filePath = path.join(audioDir, chosenFile);
    const ext = path.extname(chosenFile).toLowerCase();

    // Tentukan mimetype
    let mimetype = 'audio/mpeg';
    if (ext === '.ogg' || ext === '.opus') {
      mimetype = 'audio/ogg; codecs=opus';
    } else if (ext === '.m4a') {
      mimetype = 'audio/mp4';
    }

    try {
      const buffer = await fs.promises.readFile(filePath);
      await ctx.replyRaw({
        audio: buffer,
        mimetype,
        ptt: true // Tampil sebagai Voice Note (ikon mikrofon hijau)
      });
    } catch (err) {
      logger.error(`[VN] Gagal mengirim file audio ${chosenFile}:`, err.message);
      await ctx.reply('❌ Gagal memuat file audio yang diminta.');
    }
  }
};
