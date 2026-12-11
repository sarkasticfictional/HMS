const buckets = new Map();
const MAX_BUCKET_SIZE = 2000;

function pruneExpiredBuckets(now) {
  for (const [k, entry] of buckets.entries()) {
    if (now > entry.resetAt) {
      buckets.delete(k);
    }
  }
}

export function createRateLimiter({
  windowMs = 60_000,
  max = 20,
  keyPrefix = 'global',
  message = 'Too many requests. Please try again later.',
} = {}) {
  return async (c, next) => {
    const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'unknown';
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
      c.header('Retry-After', String(Math.max(1, retryAfterSec)));
      return c.json({ error: message, retryAfterSec }, 429);
    }

    await next();
  };
}
