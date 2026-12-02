/**
 * Layanan Pengacak Elemen dengan Mekanisme Shuffle Bag.
 * Menjamin seluruh item muncul merata dalam satu siklus dan mencegah pengulangan item berdekatan.
 */
class ShuffleBag {
  constructor() {
    this.pools = new Map();
  }

  /**
   * Mengambil item acak dari array menggunakan mekanisme Shuffle Bag.
   *
   * @param {string} key Kunci kategori/antrean
   * @param {Array<any>} items Daftar item yang akan diacak
   * @returns {any}
   */
  pick(key, items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    if (items.length === 1) return items[0];

    let pool = this.pools.get(key);

    // Inisialisasi atau re-inisialisasi jika daftar items berubah ukuran
    if (!pool || pool.itemsLength !== items.length) {
      pool = {
        itemsLength: items.length,
        bag: [],
        lastItem: null
      };
      this.pools.set(key, pool);
    }

    // Jika bag kosong, isi ulang dengan indeks lalu acak dengan algoritma Fisher-Yates
    if (pool.bag.length === 0) {
      const indices = items.map((_, idx) => idx);

      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }

      // Pastikan item pertama di bag baru tidak sama dengan lastItem dari siklus sebelumnya
      if (pool.lastItem !== null && items[indices[0]] === pool.lastItem && indices.length > 1) {
        [indices[0], indices[1]] = [indices[1], indices[0]];
      }

      pool.bag = indices;
    }

    const pickedIndex = pool.bag.shift();
    const pickedItem = items[pickedIndex];
    pool.lastItem = pickedItem;

    return pickedItem;
  }

  /**
   * Reset antrean acak untuk key tertentu.
   */
  reset(key) {
    this.pools.delete(key);
  }
}

export const randomPicker = new ShuffleBag();
export default randomPicker;
