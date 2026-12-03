import type { Context, MiddlewareHandler } from "hono";
import { RateLimitError } from "../domain/errors.ts";
import { resolveClientIp } from "./client-ip.ts";
import type { AppEnv } from "./types.ts";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface SecondaryRateBucketOptions {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly extractKey: (
    c: Context<AppEnv>,
    clientIp: string,
  ) => Promise<string | null> | string | null;
}

export interface RateLimiterOptions {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly enabled?: boolean;
  readonly trustedProxyRanges?: readonly string[];
  readonly secondaryBuckets?: readonly SecondaryRateBucketOptions[];
  readonly message?: string;
}

function consumeBucket(
  buckets: Map<string, Bucket>,
  key: string,
  windowMs: number,
  maxRequests: number,
  now: number,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const current = buckets.get(key);
  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  current.count += 1;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((current.resetAt - now) / 1000),
  );
  if (current.count > maxRequests) {
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - current.count),
    retryAfterSeconds,
  };
}

export function createRateLimiter(
  options: RateLimiterOptions,
): MiddlewareHandler<AppEnv> {
  const primaryBuckets = new Map<string, Bucket>();
  const secondaryMaps = (options.secondaryBuckets ?? []).map(() =>
    new Map<string, Bucket>()
  );
  const trustedProxies = options.trustedProxyRanges ?? [];

  return async (c, next) => {
    if (options.enabled === false) {
      await next();
      return;
    }

    const now = Date.now();
    const clientIp = resolveClientIp(c, trustedProxies) ?? "unknown";
    const primaryKey = `${clientIp}:${c.req.method}:${c.req.path}`;

    const primaryRes = consumeBucket(
      primaryBuckets,
      primaryKey,
      options.windowMs,
      options.maxRequests,
      now,
    );

    c.header("X-RateLimit-Limit", String(options.maxRequests));
    c.header("X-RateLimit-Remaining", String(primaryRes.remaining));

    if (!primaryRes.allowed) {
      c.header("Retry-After", String(primaryRes.retryAfterSeconds));
      throw new RateLimitError(options.message, primaryRes.retryAfterSeconds);
    }

    if (options.secondaryBuckets) {
      for (let i = 0; i < options.secondaryBuckets.length; i++) {
        const spec = options.secondaryBuckets[i];
        const secKey = await spec.extractKey(c, clientIp);
        if (!secKey) continue;
        const secRes = consumeBucket(
          secondaryMaps[i],
          secKey,
          spec.windowMs,
          spec.maxRequests,
          now,
        );
        if (!secRes.allowed) {
          c.header("X-RateLimit-Limit", String(spec.maxRequests));
          c.header("X-RateLimit-Remaining", "0");
          c.header("Retry-After", String(secRes.retryAfterSeconds));
          throw new RateLimitError(options.message, secRes.retryAfterSeconds);
        }
      }
    }

    if (primaryBuckets.size > 5000) {
      for (const [k, b] of primaryBuckets.entries()) {
        if (now >= b.resetAt) primaryBuckets.delete(k);
      }
      for (const map of secondaryMaps) {
        for (const [k, b] of map.entries()) {
          if (now >= b.resetAt) map.delete(k);
        }
      }
    }

    await next();
  };
}

export async function extractNormalizedEmailFromBody(
  c: Context<AppEnv>,
): Promise<string | null> {
  try {
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("application/json")) return null;
    const body = (await c.req.raw.clone().json()) as { email?: unknown };
    if (typeof body?.email !== "string") return null;
    const norm = body.email.trim().toLowerCase();
    return norm || null;
  } catch {
    return null;
  }
}
