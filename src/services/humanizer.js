// diisi fase 7 (simulasi ketik/typing, recording audio, jeda manusiawi)
/**
 * Mengirim pesan dengan gaya manusiawi (humanizer).
 * Pada Fase 1: langsung meneruskan ke ctx.reply().
 * Pada Fase 7: akan ditambahkan efek presensi mengetik / jeda alami.
 */
export async function sendHuman(ctx, text, options = {}) {
  return await ctx.reply(text, options);
}

export default {
  sendHuman
};
