const buckets = new Map();
const MAX_BUCKET_SIZE = 5000;

function pruneExpiredBuckets(now) {
  for (const [k, entry] of buckets.entries()) {
    if (now > entry.resetAt) {
      buckets.delete(k);
    }
  }
}

export function createRateLimiter({ windowMs = 60_000, max = 20, keyPrefix = 'global', message = 'Too many requests. Please try again later.' } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    if (buckets.size > MAX_BUCKET_SIZE) {
      pruneExpiredBuckets(now);
    }

    let entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).json({ error: message, retryAfterSec });
    }

    return next();
  };
}
