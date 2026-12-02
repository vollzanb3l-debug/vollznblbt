class CooldownService {
  constructor() {
    this.cooldowns = new Map();
  }

  set(key, durationSeconds) {
    const expiresAt = Date.now() + durationSeconds * 1000;
    this.cooldowns.set(key, expiresAt);
  }

  check(key) {
    const expiresAt = this.cooldowns.get(key);
    if (!expiresAt) {
      return { onCooldown: false, remainingMs: 0, remainingSec: 0 };
    }

    const now = Date.now();
    if (now >= expiresAt) {
      this.cooldowns.delete(key);
      return { onCooldown: false, remainingMs: 0, remainingSec: 0 };
    }

    const remainingMs = expiresAt - now;
    return {
      onCooldown: true,
      remainingMs,
      remainingSec: Math.ceil(remainingMs / 1000)
    };
  }

  reset(key) {
    this.cooldowns.delete(key);
  }

  cleanup() {
    const now = Date.now();
    for (const [key, expiresAt] of this.cooldowns.entries()) {
      if (now >= expiresAt) {
        this.cooldowns.delete(key);
      }
    }
  }
}

export const cooldown = new CooldownService();
export default cooldown;
