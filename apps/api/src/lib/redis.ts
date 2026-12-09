import type { Env } from '../types';

export class RedisUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RedisUnavailableError';
  }
}

export interface RedisCommandRunner {
  exec(commands: unknown[][]): Promise<unknown[]>;
}

let testRunner: RedisCommandRunner | null = null;

export function setRedisTestRunner(runner: RedisCommandRunner | null): void {
  testRunner = runner;
}

export function isRedisConfigured(env: Env): boolean {
  if (testRunner) return true;
  return Boolean(
    env.UPSTASH_REDIS_REST_URL?.trim() && env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

async function runPipeline(env: Env, commands: unknown[][]): Promise<unknown[]> {
  if (testRunner) {
    return testRunner.exec(commands);
  }
  const url = env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    throw new RedisUnavailableError('Upstash Redis chưa được cấu hình.');
  }

  let res: Response;
  try {
    res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw new RedisUnavailableError('Không thể kết nối tới Upstash Redis.');
  }

  if (!res.ok) {
    throw new RedisUnavailableError(`Upstash Redis trả lỗi HTTP ${res.status}.`);
  }

  const json = (await res.json().catch(() => null)) as
    | Array<{ result?: unknown; error?: string }>
    | null;
  if (!Array.isArray(json)) {
    throw new RedisUnavailableError('Phản hồi Upstash Redis không hợp lệ.');
  }

  return json.map((item) => {
    if (item && typeof item === 'object' && 'error' in item && item.error) {
      throw new RedisUnavailableError(`Lỗi lệnh Redis: ${item.error}`);
    }
    return item?.result;
  });
}

const LUA_INCR_TTL = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {c, ttl}
`;

const LUA_RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

export async function redisIncrWithTtl(
  env: Env,
  key: string,
  ttlSeconds: number
): Promise<{ count: number; ttlSeconds: number }> {
  const results = await runPipeline(env, [
    ['EVAL', LUA_INCR_TTL, '1', key, String(Math.max(1, Math.floor(ttlSeconds)))],
  ]);
  const tuple = results[0];
  if (!Array.isArray(tuple) || tuple.length < 2) {
    throw new RedisUnavailableError('Kết quả đếm Redis không hợp lệ.');
  }
  return {
    count: Number(tuple[0]) || 0,
    ttlSeconds: Math.max(1, Number(tuple[1]) || ttlSeconds),
  };
}

export async function redisGetInt(env: Env, key: string): Promise<{ value: number; ttlSeconds: number }> {
  const results = await runPipeline(env, [
    ['GET', key],
    ['TTL', key],
  ]);
  const rawVal = results[0];
  const rawTtl = Number(results[1]);
  return {
    value: rawVal === null || rawVal === undefined ? 0 : Number(rawVal) || 0,
    ttlSeconds: rawTtl > 0 ? rawTtl : 0,
  };
}

export async function redisDel(env: Env, key: string): Promise<void> {
  await runPipeline(env, [['DEL', key]]);
}

export async function redisPushJob(env: Env, queueKey: string, payload: string): Promise<void> {
  await runPipeline(env, [['LPUSH', queueKey, payload]]);
}

export async function redisPopJob(env: Env, queueKey: string): Promise<string | null> {
  const results = await runPipeline(env, [['RPOP', queueKey]]);
  const val = results[0];
  return typeof val === 'string' && val.length > 0 ? val : null;
}

export async function redisAcquireLock(
  env: Env,
  lockKey: string,
  ownerToken: string,
  ttlMs: number
): Promise<boolean> {
  const results = await runPipeline(env, [
    ['SET', lockKey, ownerToken, 'NX', 'PX', String(Math.max(1000, Math.floor(ttlMs)))],
  ]);
  return results[0] === 'OK';
}

export async function redisReleaseLock(
  env: Env,
  lockKey: string,
  ownerToken: string
): Promise<void> {
  try {
    await runPipeline(env, [['EVAL', LUA_RELEASE_LOCK, '1', lockKey, ownerToken]]);
  } catch {
    // Khóa tự hết hạn theo PX TTL nếu Redis tạm gián đoạn khi nhả khóa
  }
}

export async function redisPing(env: Env): Promise<boolean> {
  try {
    const results = await runPipeline(env, [['PING']]);
    return results[0] === 'PONG' || results[0] === 'OK' || Boolean(results[0]);
  } catch {
    return false;
  }
}
