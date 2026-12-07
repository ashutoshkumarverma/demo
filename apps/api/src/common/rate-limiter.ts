import type { NextFunction, Request, Response } from 'express';
import { AppHttpError } from './api-response.ts';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

interface BucketEntry {
  timestamps: number[];
}

export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, BucketEntry>();
  const MAX_BUCKETS = 10_000;
  let lastPruneAt = Date.now();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 500 && now - lastPruneAt >= options.windowMs) {
      for (const [k, v] of buckets.entries()) {
        const fresh = v.timestamps.filter((t) => now - t < options.windowMs);
        if (fresh.length === 0) {
          buckets.delete(k);
        } else {
          v.timestamps = fresh;
        }
      }
      lastPruneAt = now;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;

    const entry = buckets.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => now - t < options.windowMs);

    if (entry.timestamps.length >= options.maxRequests) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new AppHttpError(
          429,
          'RATE_LIMIT_EXCEEDED',
          `Too many requests. Please retry after ${retryAfterSeconds} seconds.`,
        ),
      );
      return;
    }

    if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey);
      }
    }

    entry.timestamps.push(now);
    buckets.set(key, entry);
    next();
  };
}
