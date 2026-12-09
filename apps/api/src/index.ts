import { Hono } from 'hono';
import type { AppContextEnv, Env } from './types';
import { attachAuthMiddleware } from './lib/auth';
import { authRoutes } from './routes/student/auth';
import { listingRoutes } from './routes/public/listings';
import { fileRoutes } from './routes/public/files';
import { conversationRoutes } from './routes/student/conversations';
import { reportRoutes } from './routes/student/reports';
import { managerRoutes } from './routes/manager/manager';
import { adminRoutes } from './routes/admin/admin';
import { isSupabaseConfigured } from './lib/storage';
import { isRedisConfigured, redisPing } from './lib/redis';
import { getEmailDomain, getEmailProvider, isEmailProviderConfigured, isEmailVerificationEnabled } from './lib/email-provider';
import { processBackgroundJobs } from './lib/background-jobs';

function isOriginAllowed(
  candidateOrigin: string,
  requestUrl: URL,
  allowedOriginsEnv?: string
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(candidateOrigin);
  } catch {
    return false;
  }

  if (parsed.origin === requestUrl.origin) {
    return true;
  }

  // Cho phép Vite local proxy (localhost:5173 <-> 127.0.0.1:8787) khi chạy phát triển trên máy
  const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1';
  if (isLocalHost(requestUrl.hostname) && isLocalHost(parsed.hostname)) {
    return true;
  }

  if (allowedOriginsEnv) {
    const extra = allowedOriginsEnv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extra.includes(parsed.origin)) {
      return true;
    }
  }

  return false;
}

export function createApp() {
  const app = new Hono<AppContextEnv>();

  // Security headers cho toàn bộ phản hồi từ Worker
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    if (c.req.path.startsWith('/api/') && !c.req.path.startsWith('/api/files/')) {
      c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      if (!c.res.headers.has('Cache-Control')) {
        c.header('Cache-Control', 'no-store');
      }
    }
  });

  // Kiểm tra CSRF / Origin cho mọi API ghi (POST/PUT/PATCH/DELETE)
  app.use('/api/*', async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const secFetchSite = c.req.header('Sec-Fetch-Site');
      if (secFetchSite === 'cross-site') {
        return c.json({ error: 'Yêu cầu chéo miền bị từ chối (CSRF protection).' }, 403);
      }

      const reqUrl = new URL(c.req.url);
      const origin = c.req.header('Origin');
      if (origin && !isOriginAllowed(origin, reqUrl, c.env.ALLOWED_ORIGINS)) {
        return c.json({ error: 'Nguồn gốc yêu cầu (Origin) không hợp lệ.' }, 403);
      }

      if (!origin) {
        const referer = c.req.header('Referer');
        if (referer && !isOriginAllowed(referer, reqUrl, c.env.ALLOWED_ORIGINS)) {
          return c.json({ error: 'Nguồn gốc yêu cầu (Referer) không hợp lệ.' }, 403);
        }
      }
    }
    await next();
  });

  app.use('/api/*', attachAuthMiddleware);

  app.get('/api/health', async (c) => {
    const redisCfg = isRedisConfigured(c.env);
    const redisOk = redisCfg ? await redisPing(c.env) : false;
    return c.json({
      ok: true,
      app: c.env.APP_NAME || 'UedChannelExchange',
      storageMode: isSupabaseConfigured(c.env)
        ? 'supabase'
        : c.env.LOCAL_STORAGE_FALLBACK === 'true'
          ? 'local-fallback'
          : 'unconfigured',
      redisConfigured: redisCfg,
      redisReachable: redisOk,
      emailProvider: getEmailProvider(c.env),
      emailProviderConfigured: isEmailProviderConfigured(c.env),
      emailVerificationEnabled: isEmailVerificationEnabled(c.env),
      emailDomain: getEmailDomain(c.env),
    });
  });

  app.post('/api/internal/jobs/drain', async (c) => {
    const secret = c.env.CRON_SECRET?.trim();
    const headerSecret = c.req.header('X-Cron-Secret')?.trim();
    const user = c.get('user');
    const authorized =
      (secret && headerSecret && secret === headerSecret) || user?.role === 'admin';
    if (!authorized) {
      return c.json({ error: 'Không có quyền kích hoạt tác vụ nền.' }, 403);
    }
    const summary = await processBackgroundJobs(c.env, 15);
    return c.json({ ok: true, summary });
  });

  app.route('/api/auth', authRoutes);
  app.route('/api', listingRoutes);
  app.route('/api/files', fileRoutes);
  app.route('/api/conversations', conversationRoutes);
  app.route('/api/reports', reportRoutes);
  app.route('/api/manager', managerRoutes);
  app.route('/api/admin', adminRoutes);

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Không tìm thấy endpoint API.' }, 404);
    }
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('Not Found', 404);
  });

  app.onError((err, c) => {
    console.error('Unhandled API error:', err.message);
    return c.json({ error: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.' }, 500);
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(processBackgroundJobs(env, 15));
  },
};
