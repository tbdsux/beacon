import { Redis } from "ioredis";

/** BullMQ requires `maxRetriesPerRequest: null` so blocking commands never time out. */
export function createRedisConnection(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null });
}
