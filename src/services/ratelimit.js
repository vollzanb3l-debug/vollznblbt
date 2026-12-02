import config from '../../config/default.js';
import logger from '../core/logger.js';

class RateLimiter {
  constructor() {
    this.queue = [];
    this.isProcessing = false;
  }

  enqueue(sendFn) {
    return new Promise((resolve, reject) => {
      this.queue.push({ sendFn, resolve, reject });
      this._processQueue();
    });
  }

  async _processQueue() {
    if (this.isProcessing || this.queue.length === 0) return;
    this.isProcessing = true;

    while (this.queue.length > 0) {
      const item = this.queue.shift();

      try {
        const result = await item.sendFn();
        item.resolve(result);
      } catch (err) {
        logger.error('[RateLimit] Gagal mengeksekusi pengiriman:', err.message);
        item.reject(err);
      }

      // Beri jeda acak 1-3 detik jika masih ada pesan lain di antrean
      if (this.queue.length > 0) {
        const min = config.rateLimit?.minDelayMs ?? 1000;
        const max = config.rateLimit?.maxDelayMs ?? 3000;
        const delay = Math.floor(Math.random() * (max - min + 1)) + min;
        logger.debug(`[RateLimit] Antrean tersisa ${this.queue.length}. Menunggu jeda acak ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    this.isProcessing = false;
  }

  get queueLength() {
    return this.queue.length;
  }
}

export const rateLimiter = new RateLimiter();
export default rateLimiter;
