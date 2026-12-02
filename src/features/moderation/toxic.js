import fs from 'fs';
import path from 'path';
import config from '../../../config/default.js';
import { handleViolation } from './warnings.js';

/**
 * Normalisasi teks untuk deteksi kata kasar:
 * - Huruf kecil
 * - Penggantian leetspeak: 4->a, @->a, 3->e, 1->i, 0->o
 * - Penghapusan karakter berulang: misal "anjiiiing" -> "anjing"
 */
export function normalizeToxicText(text) {
  if (!text || typeof text !== 'string') return '';
  let str = text.toLowerCase();

  // Penggantian leetspeak
  str = str.replace(/4/g, 'a')
           .replace(/@/g, 'a')
           .replace(/3/g, 'e')
           .replace(/1/g, 'i')
           .replace(/0/g, 'o');

  // Hapus karakter berulang berturut-turut
  str = str.replace(/(.)\1+/g, '$1');

  return str;
}

export default {
  name: 'antitoxic',
  category: 'moderation',
  description: 'Filter deteksi kata-kata kasar dan tidak pantas di grup',
  enabled: true,
  execute: async (ctx) => {
    // 1. Kebal moderasi: admin, owner, bot sendiri
    if (ctx.isAdmin || ctx.isOwner || ctx.isFromMe) return;
    if (!ctx.text) return;

    // 2. Baca daftar toxic words
    const toxicFilePath = path.resolve(process.cwd(), config.paths.assetsText, 'toxic_words.json');
    if (!fs.existsSync(toxicFilePath)) return;

    let toxicWords = [];
    try {
      const content = await fs.promises.readFile(toxicFilePath, 'utf-8');
      toxicWords = JSON.parse(content);
    } catch {
      return;
    }

    if (!Array.isArray(toxicWords) || toxicWords.length === 0) return;

    // 3. Normalisasi teks pesan masuk
    const normalizedText = normalizeToxicText(ctx.text);

    // 4. Periksa apakah terdapat kata toxic yang cocok
    const isToxic = toxicWords.some((word) => {
      const cleanWord = normalizeToxicText(word.trim());
      if (!cleanWord) return false;

      // Pencocokan batas kata atau substring pada teks yang dinormalisasi
      const regex = new RegExp(`\\b${cleanWord}\\b`, 'i');
      return regex.test(normalizedText) || normalizedText.includes(cleanWord);
    });

    if (isToxic) {
      await handleViolation(ctx, 'kata kasar', 'kasar');
    }
  }
};
