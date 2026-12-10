import type { Hono } from 'hono';
import type { AppContextEnv, PricingRule } from '../../types';
import { getEmailDailyQuota, getEmailDomain, isEmailVerificationEnabled } from '../../lib/email-provider';
import { atomicGetLimit } from '../../lib/rate-limit';

export function registerPublicConfigRoutes(listingRoutes: Hono<AppContextEnv>) {
  listingRoutes.get('/categories', async (c) => {
    const result = await c.env.DB.prepare(
      'SELECT id, slug, name, sort_order, is_active FROM categories ORDER BY sort_order ASC, name ASC'
    ).all<{ id: string; slug: string; name: string; sort_order: number; is_active: number }>();

    return c.json({
      categories: (result.results || []).map((cat) => ({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        sortOrder: cat.sort_order,
        isActive: cat.is_active === 1,
      })),
    });
  });

  listingRoutes.get('/config', async (c) => {
    const [typesRes, catsRes, condsRes, areasRes, supportRow] = await Promise.all([
      c.env.DB.prepare(
        'SELECT code, display_name, pricing_rule, sort_order, is_active FROM listing_types ORDER BY sort_order ASC'
      ).all<{
        code: string;
        display_name: string;
        pricing_rule: PricingRule;
        sort_order: number;
        is_active: number;
      }>(),
      c.env.DB.prepare(
        'SELECT id, slug, name, sort_order, is_active FROM categories ORDER BY sort_order ASC, name ASC'
      ).all<{ id: string; slug: string; name: string; sort_order: number; is_active: number }>(),
      c.env.DB.prepare(
        'SELECT id, name, sort_order, is_active FROM item_conditions ORDER BY sort_order ASC, name ASC'
      ).all<{ id: string; name: string; sort_order: number; is_active: number }>(),
      c.env.DB.prepare(
        'SELECT id, name, sort_order, is_active FROM pickup_areas ORDER BY sort_order ASC, name ASC'
      ).all<{ id: string; name: string; sort_order: number; is_active: number }>(),
      c.env.DB.prepare('SELECT value FROM system_settings WHERE key = ?')
        .bind('support_contact')
        .first<{ value: string }>(),
    ]);

    const emailEnabled = isEmailVerificationEnabled(c.env);
    let emailDailyQuotaReached = false;
    if (emailEnabled) {
      const todayKey = `quota:email:${new Date().toISOString().slice(0, 10)}`;
      const qState = await atomicGetLimit(c.env, todayKey).catch(() => ({ count: 0, ttlSeconds: 0 }));
      emailDailyQuotaReached = qState.count >= getEmailDailyQuota(c.env);
    }

    return c.json({
      appName: c.env.APP_NAME?.trim() || 'Trạm trao đổi UED',
      listingTypes: (typesRes.results || []).map((t) => ({
        code: t.code,
        displayName: t.display_name,
        pricingRule: t.pricing_rule,
        sortOrder: t.sort_order,
        isActive: t.is_active === 1,
      })),
      categories: (catsRes.results || []).map((cat) => ({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        sortOrder: cat.sort_order,
        isActive: cat.is_active === 1,
      })),
      itemConditions: (condsRes.results || []).map((cond) => ({
        id: cond.id,
        name: cond.name,
        sortOrder: cond.sort_order,
        isActive: cond.is_active === 1,
      })),
      pickupAreas: (areasRes.results || []).map((a) => ({
        id: a.id,
        name: a.name,
        sortOrder: a.sort_order,
        isActive: a.is_active === 1,
      })),
      supportContact: supportRow?.value || '',
      emailVerificationEnabled: emailEnabled,
      emailDailyQuotaReached,
      emailDomain: getEmailDomain(c.env),
    });
  });
}
