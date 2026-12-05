import type { Redis } from "ioredis";

// INCR and EXPIRE in one atomic step; a TTL of -1 heals keys left without one by older code.
const HIT_SCRIPT = `
local hits = redis.call("INCR", KEYS[1])
if hits == 1 or redis.call("TTL", KEYS[1]) == -1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return hits`;

/** Fixed-window counter. Returns true once `key` exceeds `limit` hits within `windowSeconds`. */
export async function isRateLimited(
  redis: Redis,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const hits = await redis.eval(
    HIT_SCRIPT,
    1,
    `ratelimit:${key}`,
    windowSeconds,
  );

  return Number(hits) > limit;
}

/** Reads `key`'s hits without adding one, for limits that count only failures. */
export async function rateLimitHits(
  redis: Redis,
  key: string,
): Promise<number> {
  return Number(await redis.get(`ratelimit:${key}`));
}

export async function resetRateLimit(redis: Redis, key: string): Promise<void> {
  await redis.del(`ratelimit:${key}`);
}
