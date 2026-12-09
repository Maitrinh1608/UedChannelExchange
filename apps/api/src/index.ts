import { Hono } from 'hono';
import type { AppContextEnv } from './types';
import { attachAuthMiddleware } from './lib/auth';
import { authRoutes } from './routes/student/auth';
import { listingRoutes } from './routes/public/listings';
import { fileRoutes } from './routes/public/files';
import { conversationRoutes } from './routes/student/conversations';
import { reportRoutes } from './routes/student/reports';
import { managerRoutes } from './routes/manager/manager';
import { adminRoutes } from './routes/admin/admin';
import { isSupabaseConfigured } from './lib/storage';

export function createApp() {
  const app = new Hono<AppContextEnv>();

  app.use('/api/*', attachAuthMiddleware);

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      app: c.env.APP_NAME || 'UedChannelExchange',
      storageMode: isSupabaseConfigured(c.env)
        ? 'supabase'
        : c.env.LOCAL_STORAGE_FALLBACK === 'true'
          ? 'local-fallback'
          : 'unconfigured',
    });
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
export default app;
