import config from '../../../config/default.js';
import { searchYouTube, formatViews } from '../../services/ytdlp.js';
import pendingService from '../../services/pending.js';
import { startDownloadWorkflow } from './dl.js';
import { executePlayCandidate } from './play.js';
import db from '../../services/db.js';
import logger from '../../core/logger.js';

const PAGE_SIZE = 5;

/**
 * Merender daftar hasil pencarian YouTube beserta thumbnail video teratas.
 */
export async function renderCariPage(ctx, pending) {
  const page = pending.page || 1;
  const startIndex = (page - 1) * PAGE_SIZE;
  const pageItems = pending.results.slice(startIndex, startIndex + PAGE_SIZE);

  if (pageItems.length === 0) {
    return await ctx.reply(
      `ℹ️ Anda telah mencapai halaman terakhir pencarian (*${pending.results.length}* hasil).\n` +
      `Silakan ketik angka (*1* - *${pending.results.length}*) untuk memilih, atau ketik *batal*.`
    );
  }

  const totalPages = Math.ceil(pending.results.length / PAGE_SIZE);

  let text = `🔍 *HASIL PENCARIAN YOUTUBE*\n`;
  text += `📌 *Kata Kunci:* "*${pending.query}*"\n`;
  text += `📄 *Halaman:* ${page} dari ${totalPages}\n\n`;

  pageItems.forEach((item, idx) => {
    const itemNum = startIndex + idx + 1;
    text += `*${itemNum}.* ${item.title}\n`;
    text += `   ⏱️ ${item.durationString} | 👁️ ${formatViews(item.viewCount)} | 👤 ${item.channel}\n\n`;
  });

  text += `───────────────────────\n`;
  text += `👉 *Ketik angka (${startIndex + 1} - ${startIndex + pageItems.length})* untuk memilih video.\n`;
  if (startIndex + PAGE_SIZE < pending.results.length) {
    text += `👉 *Ketik 'lagi'* atau *'next'* untuk melihat hasil berikutnya.\n`;
  }
  text += `👉 *Ketik 'batal'* untuk membatalkan.`;

  const topThumb = pageItems[0]?.thumbnail;
  if (topThumb) {
    try {
      await ctx.replyRaw({
        image: { url: topThumb },
        caption: text.trim()
      });
      return;
    } catch (thumbErr) {
      logger.debug('[Cari] Fallback teks murni:', thumbErr.message);
    }
  }

  await ctx.reply(text.trim());
}

/**
 * Menangani navigasi halaman 'lagi' / 'next' pada pencarian /cari.
 */
export async function handleCariNextPage(ctx, pending) {
  const nextPage = (pending.page || 1) + 1;
  const startIndex = (nextPage - 1) * PAGE_SIZE;

  if (startIndex >= pending.results.length) {
    return await ctx.reply(
      `ℹ️ Sudah tidak ada hasil lagi. Total hasil: *${pending.results.length}*.\n` +
      `Ketik nomor pilihan (*1* - *${pending.results.length}*) atau ketik *batal*.`
    );
  }

  pending.page = nextPage;
  pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, { page: nextPage });
  await renderCariPage(ctx, pending);
}

/**
 * Menangani pemilihan nomor video pada hasil pencarian /cari.
 * Mengirimkan Menu Aksi 3 Pilihan.
 */
export async function handleCariSelectNumber(ctx, pending, choiceNum) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;

  if (choiceNum < 1 || choiceNum > pending.results.length) {
    return await ctx.reply(
      `⚠️ Nomor pilihan tidak valid! Pilih angka antara *1* sampai *${pending.results.length}*, atau ketik *batal*.`
    );
  }

  const selectedItem = pending.results[choiceNum - 1];

  let menuText = `🎬 *PILIH TINDAKAN MEDIA*\n`;
  menuText += `📌 *Judul:* ${selectedItem.title}\n`;
  menuText += `👤 *Kanal:* ${selectedItem.channel} | ⏱️ *Durasi:* ${selectedItem.durationString}\n\n`;
  menuText += `1) 🎧 Play voice note (/play3)\n`;
  menuText += `2) 🎬 Play video 360p (/play4)\n`;
  menuText += `3) 📥 Download (pilih format & resolusi)\n\n`;
  menuText += `👉 Balas dengan angka *1*, *2*, atau *3*.\n`;
  menuText += `👉 Ketik *back* untuk kembali ke daftar, atau *batal*.`;

  pendingService.update(chatId, senderId, {
    stage: 'action_menu',
    selectedItem
  });

  await ctx.reply(menuText.trim());
}

/**
 * Menangani pemilihan menu aksi (1 / 2 / 3) pada video terpilih.
 */
export async function handleCariAction(ctx, pending, choiceNum) {
  const chatId = ctx.chatId || ctx.remoteJid;
  const senderId = ctx.sender;
  const item = pending.selectedItem;

  if (!item) {
    pendingService.clear(chatId, senderId);
    return await ctx.reply('⚠️ Data video tidak ditemukan. Silakan ulangi pencarian.');
  }

  if (choiceNum === 1) {
    // 1) Play voice note (/play3)
    pendingService.clear(chatId, senderId);
    await executePlayCandidate(ctx, {
      candidates: [item],
      currentIndex: 0,
      targetType: 'vn',
      query: pending.query || item.title,
      retryCount: 0
    });
  } else if (choiceNum === 2) {
    // 2) Play video 360p (/play4)
    pendingService.clear(chatId, senderId);
    await executePlayCandidate(ctx, {
      candidates: [item],
      currentIndex: 0,
      targetType: 'video360',
      query: pending.query || item.title,
      retryCount: 0
    });
  } else if (choiceNum === 3) {
    // 3) Download (alur /dl)
    pendingService.clear(chatId, senderId);
    await startDownloadWorkflow(ctx, item.url);
  } else {
    await ctx.reply('⚠️ Pilihan tidak valid. Balas dengan angka *1*, *2*, atau *3*, ketik *back*, atau *batal*.');
  }
}

/**
 * Menangani navigasi 'back' di dalam sesi /cari.
 */
export async function handleCariBack(ctx, pending) {
  if (pending.stage === 'action_menu') {
    pendingService.update(ctx.chatId || ctx.remoteJid, ctx.sender, {
      stage: 'list_results',
      selectedItem: null
    });
    await renderCariPage(ctx, pending);
    return true;
  }
  return false;
}

export default {
  name: 'cari',
  aliases: ['yts', 'search', 'yt'],
  category: 'media',
  description: 'Cari di YouTube (pilih dari daftar)',
  usage: '/cari <judul / kata kunci>',
  cooldown: 5,
  execute: async (ctx) => {
    const prefix = config.prefix || '/';
    const chatId = ctx.chatId || ctx.remoteJid;
    const senderId = ctx.sender;

    if (ctx.isGroup && !ctx.isOwner) {
      if (!db.isFeatureEnabled(ctx.groupId, 'downloader')) {
        return await ctx.reply(
          '⛔ Fitur downloader belum aktif di grup ini.\n' +
          `Admin grup atau Owner dapat mengaktifkannya dengan: \`${prefix}fitur on downloader\``
        );
      }
    }

    const query = ctx.args.join(' ').trim();
    if (!query) {
      return await ctx.reply(
        `⚠️ Masukkan judul lagu atau kata kunci video yang ingin dicari!\n\n` +
        `Contoh:\n` +
        `• \`${prefix}cari Separuh Aku NOAH\`\n` +
        `• \`${prefix}cari Coldplay Yellow\``
      );
    }

    await ctx.reply(`🔍 Sedang mencari "*${query}*" di YouTube...`);

    try {
      const results = await searchYouTube(query, 15);

      if (!results || results.length === 0) {
        return await ctx.reply(
          `❌ Maaf, tidak ditemukan hasil untuk "*${query}*".\n` +
          `Tips: Coba gunakan kata kunci atau judul yang lebih spesifik.`
        );
      }

      const pendingData = {
        type: 'cari',
        stage: 'list_results',
        query,
        results,
        page: 1,
        pageSize: PAGE_SIZE,
        onExpire: async () => {
          try {
            await ctx.reply(`⚠️ Sesi pencarian YouTube untuk "*${query}*" telah kedaluwarsa (2 menit).`);
          } catch {}
        }
      };

      pendingService.set(chatId, senderId, pendingData, 2 * 60 * 1000);
      await renderCariPage(ctx, pendingData);
    } catch (err) {
      logger.error('[Cari] Gagal melakukan pencarian:', err.message);
      await ctx.reply(`❌ Terjadi kendala saat mencari di YouTube: ${err.message}`);
    }
  }
};

