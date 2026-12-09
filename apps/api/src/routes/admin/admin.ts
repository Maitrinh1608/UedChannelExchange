import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContextEnv, PricingRule } from '../../types';
import { requireAdmin, requireStaff } from '../../lib/auth';
import { generateId, hashPassword } from '../../lib/crypto';
import { normalizeVietnameseText } from '../../lib/card-matcher';
import { issueResetCodeForUser } from '../../lib/reset-code';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

export const adminRoutes = new Hono<AppContextEnv>();

// Các route chỉ dành riêng cho Admin
adminRoutes.use('/overview', requireAdmin);
adminRoutes.use('/managers', requireAdmin);
adminRoutes.use('/managers/*', requireAdmin);
adminRoutes.use('/support-contact', requireAdmin);

// Các route cấu hình bài đăng dùng chung cho Admin và Manager
adminRoutes.use('/listing-types', requireStaff);
adminRoutes.use('/listing-types/*', requireStaff);
adminRoutes.use('/categories', requireStaff);
adminRoutes.use('/categories/*', requireStaff);
adminRoutes.use('/item-conditions', requireStaff);
adminRoutes.use('/item-conditions/*', requireStaff);
adminRoutes.use('/pickup-areas', requireStaff);
adminRoutes.use('/pickup-areas/*', requireStaff);

function toSlug(name: string): string {
  return normalizeVietnameseText(name).replace(/\s+/g, '-').slice(0, 60) || 'muc-moi';
}

// ─── 0. TỔNG QUAN (DASHBOARD ADMIN) ───

function formatDateYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

adminRoutes.get('/overview', async (c) => {
  const rangeParam = c.req.query('range') || '7d';
  const fromParam = c.req.query('from')?.trim() || '';
  const toParam = c.req.query('to')?.trim() || '';

  const today = new Date();
  const todayYmd = formatDateYmd(today);

  let fromYmd = todayYmd;
  let toYmd = todayYmd;
  let mode: '7d' | '30d' | 'custom' = '7d';

  if (rangeParam === '30d') {
    mode = '30d';
    const start = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
    fromYmd = formatDateYmd(start);
  } else if (rangeParam === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) && /^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
    mode = 'custom';
    fromYmd = fromParam <= toParam ? fromParam : toParam;
    toYmd = fromParam <= toParam ? toParam : fromParam;
  } else {
    mode = '7d';
    const start = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
    fromYmd = formatDateYmd(start);
  }

  // Giới hạn tối đa 90 ngày cho biểu đồ
  const startDate = new Date(`${fromYmd}T00:00:00.000Z`);
  const endDate = new Date(`${toYmd}T00:00:00.000Z`);
  const diffDays = Math.min(
    90,
    Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1)
  );
  const clampedStart = new Date(endDate.getTime() - (diffDays - 1) * 24 * 60 * 60 * 1000);
  fromYmd = formatDateYmd(clampedStart);
  const fromIso = `${fromYmd}T00:00:00.000Z`;
  const toIso = `${toYmd}T23:59:59.999Z`;

  const [userStatsRes, listingStatsRes, reportStatsRes, dailyListingsRes, dailyStudentsRes] =
    await Promise.all([
      c.env.DB.prepare(
        `SELECT role, is_locked, COUNT(*) AS cnt
         FROM users
         WHERE is_demo = 0
         GROUP BY role, is_locked`
      ).all<{ role: string; is_locked: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT moderation_status, COUNT(*) AS cnt
         FROM listings
         GROUP BY moderation_status`
      ).all<{ moderation_status: string; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM reports
         GROUP BY status`
      ).all<{ status: string; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
         FROM listings
         WHERE created_at >= ? AND created_at <= ?
         GROUP BY substr(created_at, 1, 10)`
      )
        .bind(fromIso, toIso)
        .all<{ day: string; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
         FROM users
         WHERE role = 'student' AND is_demo = 0 AND created_at >= ? AND created_at <= ?
         GROUP BY substr(created_at, 1, 10)`
      )
        .bind(fromIso, toIso)
        .all<{ day: string; cnt: number }>(),
    ]);

  const students = { total: 0, active: 0, locked: 0 };
  const managers = { total: 0, active: 0, locked: 0 };
  for (const r of userStatsRes.results || []) {
    if (r.role === 'student') {
      students.total += r.cnt;
      if (r.is_locked === 1) students.locked += r.cnt;
      else students.active += r.cnt;
    } else if (r.role === 'manager') {
      managers.total += r.cnt;
      if (r.is_locked === 1) managers.locked += r.cnt;
      else managers.active += r.cnt;
    }
  }

  const listings = { total: 0, pending: 0, approved: 0, rejected: 0 };
  for (const r of listingStatsRes.results || []) {
    listings.total += r.cnt;
    if (r.moderation_status === 'pending') listings.pending += r.cnt;
    else if (r.moderation_status === 'approved') listings.approved += r.cnt;
    else if (r.moderation_status === 'rejected') listings.rejected += r.cnt;
  }

  const reports = { total: 0, pending: 0, inProgress: 0, resolved: 0, unresolved: 0 };
  for (const r of reportStatsRes.results || []) {
    reports.total += r.cnt;
    if (r.status === 'pending') reports.pending += r.cnt;
    else if (r.status === 'in_progress') reports.inProgress += r.cnt;
    else if (r.status === 'resolved') reports.resolved += r.cnt;
  }
  reports.unresolved = reports.pending + reports.inProgress;

  const listingByDay = new Map<string, number>();
  for (const r of dailyListingsRes.results || []) listingByDay.set(r.day, r.cnt);

  const studentByDay = new Map<string, number>();
  for (const r of dailyStudentsRes.results || []) studentByDay.set(r.day, r.cnt);

  const series: Array<{ date: string; newListings: number; newStudents: number }> = [];
  let newListingsTotal = 0;
  let newStudentsTotal = 0;

  for (let i = 0; i < diffDays; i++) {
    const dayDate = new Date(clampedStart.getTime() + i * 24 * 60 * 60 * 1000);
    const ymd = formatDateYmd(dayDate);
    const nl = listingByDay.get(ymd) || 0;
    const ns = studentByDay.get(ymd) || 0;
    newListingsTotal += nl;
    newStudentsTotal += ns;
    series.push({ date: ymd, newListings: nl, newStudents: ns });
  }

  return c.json({
    students,
    managers,
    listings,
    reports,
    range: { mode, from: fromYmd, to: toYmd, days: diffDays },
    periodTotals: { newListings: newListingsTotal, newStudents: newStudentsTotal },
    series,
  });
});

// ─── 1. LOẠI BÀI ĐĂNG (hỗ trợ thêm/sửa/bật-tắt/xóa theo 3 quy tắc giá cố định) ───

const PRICING_RULES = ['sell_price', 'free_zero', 'wanted_budget'] as const;

const createListingTypeSchema = z.object({
  displayName: z.string().trim().min(2, 'Tên hiển thị cần ít nhất 2 ký tự').max(60),
  pricingRule: z.enum(PRICING_RULES),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

const updateListingTypeSchema = z.object({
  displayName: z.string().trim().min(2, 'Tên hiển thị cần ít nhất 2 ký tự').max(60),
  pricingRule: z.enum(PRICING_RULES).optional(),
  sortOrder: z.number().int().min(0).max(999),
  isActive: z.boolean(),
});

adminRoutes.get('/listing-types', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT lt.code, lt.display_name, lt.pricing_rule, lt.sort_order, lt.is_active, lt.updated_at,
            (SELECT COUNT(*) FROM listings l WHERE l.type = lt.code) AS listing_count
     FROM listing_types lt
     ORDER BY lt.sort_order ASC, lt.display_name ASC`
  ).all<{
    code: string;
    display_name: string;
    pricing_rule: PricingRule;
    sort_order: number;
    is_active: number;
    updated_at: string;
    listing_count: number;
  }>();

  return c.json({
    listingTypes: (res.results || []).map((r) => ({
      code: r.code,
      displayName: r.display_name,
      pricingRule: r.pricing_rule,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      listingCount: r.listing_count,
      updatedAt: r.updated_at,
    })),
  });
});

adminRoutes.post('/listing-types', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createListingTypeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
  }

  const baseSlug = toSlug(parsed.data.displayName).slice(0, 32);
  const nowIso = new Date().toISOString();

  for (let attempt = 0; attempt < 6; attempt++) {
    const code =
      attempt === 0
        ? baseSlug
        : attempt <= 3
          ? `${baseSlug}-${attempt + 1}`
          : `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`;

    try {
      await c.env.DB.prepare(
        `INSERT INTO listing_types (code, display_name, pricing_rule, sort_order, is_active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          code,
          parsed.data.displayName,
          parsed.data.pricingRule,
          parsed.data.sortOrder,
          parsed.data.isActive ? 1 : 0,
          nowIso
        )
        .run();

      return c.json({ code, message: 'Đã thêm loại bài đăng mới.' }, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') || msg.includes('SQLITE_CONSTRAINT')) {
        continue;
      }
      throw err;
    }
  }

  return c.json({ error: 'Không thể tạo mã loại bài duy nhất. Vui lòng thử lại.' }, 409);
});

adminRoutes.patch('/listing-types/:code', async (c) => {
  const code = c.req.param('code');
  const existing = await c.env.DB.prepare(
    `SELECT lt.code, lt.pricing_rule,
            (SELECT COUNT(*) FROM listings l WHERE l.type = lt.code) AS listing_count
     FROM listing_types lt WHERE lt.code = ?`
  )
    .bind(code)
    .first<{ code: string; pricing_rule: PricingRule; listing_count: number }>();

  if (!existing) {
    return c.json({ error: 'Không tìm thấy loại bài đăng.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateListingTypeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
  }

  const nextRule = parsed.data.pricingRule ?? existing.pricing_rule;
  if (existing.listing_count > 0 && nextRule !== existing.pricing_rule) {
    return c.json(
      {
        error:
          'Loại bài này đã có bài đăng sử dụng nên đã khóa chỉnh sửa quy tắc giá để bảo toàn dữ liệu.',
      },
      409
    );
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE listing_types SET display_name = ?, pricing_rule = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE code = ?`
  )
    .bind(
      parsed.data.displayName,
      nextRule,
      parsed.data.sortOrder,
      parsed.data.isActive ? 1 : 0,
      nowIso,
      code
    )
    .run();

  return c.json({ ok: true, message: 'Đã cập nhật cấu hình loại bài đăng.' });
});

adminRoutes.delete('/listing-types/:code', async (c) => {
  const code = c.req.param('code');
  const existing = await c.env.DB.prepare(
    `SELECT lt.code, (SELECT COUNT(*) FROM listings l WHERE l.type = lt.code) AS listing_count
     FROM listing_types lt WHERE lt.code = ?`
  )
    .bind(code)
    .first<{ code: string; listing_count: number }>();

  if (!existing) {
    return c.json({ error: 'Không tìm thấy loại bài đăng.' }, 404);
  }
  if (existing.listing_count > 0) {
    return c.json(
      {
        error:
          'Không thể xóa loại bài đã có bài đăng tham chiếu. Hãy tắt hiển thị thay vì xóa để giữ dữ liệu cũ.',
      },
      409
    );
  }

  await c.env.DB.prepare('DELETE FROM listing_types WHERE code = ?').bind(code).run();
  return c.json({ ok: true, message: 'Đã xóa loại bài đăng.' });
});

// ─── 2. DANH MỤC ĐỒ DÙNG ───

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Tên danh mục cần ít nhất 2 ký tự').max(80),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

adminRoutes.get('/categories', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.sort_order, c.is_active,
            (SELECT COUNT(*) FROM listings l WHERE l.category_id = c.id) AS listing_count
     FROM categories c
     ORDER BY c.sort_order ASC, c.name ASC`
  ).all<{
    id: string;
    slug: string;
    name: string;
    sort_order: number;
    is_active: number;
    listing_count: number;
  }>();

  return c.json({
    categories: (res.results || []).map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      listingCount: r.listing_count,
    })),
  });
});

adminRoutes.post('/categories', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu danh mục không hợp lệ.' }, 400);
  }

  const id = `cat-${generateId().slice(0, 8)}`;
  const slug = `${toSlug(parsed.data.name)}-${id.slice(-4)}`;

  await c.env.DB.prepare(
    `INSERT INTO categories (id, slug, name, sort_order, is_active) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, slug, parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0)
    .run();

  return c.json({ id, message: 'Đã thêm danh mục mới.' }, 201);
});

adminRoutes.patch('/categories/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id FROM categories WHERE id = ?')
    .bind(id)
    .first<{ id: string }>();
  if (!existing) return c.json({ error: 'Không tìm thấy danh mục.' }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu danh mục không hợp lệ.' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE categories SET name = ?, sort_order = ?, is_active = ? WHERE id = ?`
  )
    .bind(parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0, id)
    .run();

  return c.json({ ok: true, message: 'Đã cập nhật danh mục.' });
});

adminRoutes.delete('/categories/:id', async (c) => {
  const id = c.req.param('id');
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM listings WHERE category_id = ?')
    .bind(id)
    .first<{ cnt: number }>();

  if ((countRow?.cnt || 0) > 0) {
    return c.json(
      { error: 'Không thể xóa cứng danh mục đang có bài đăng sử dụng. Hãy tắt hiển thị thay thế.' },
      409
    );
  }

  await c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
  return c.json({ ok: true, message: 'Đã xóa danh mục.' });
});

// ─── 3. KHU VỰC GIAO NHẬN ───

const pickupAreaSchema = z.object({
  name: z.string().trim().min(2, 'Tên khu vực cần ít nhất 2 ký tự').max(80),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

adminRoutes.get('/pickup-areas', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.sort_order, p.is_active,
            (SELECT COUNT(*) FROM listings l WHERE l.pickup_area = p.name) AS listing_count
     FROM pickup_areas p
     ORDER BY p.sort_order ASC, p.name ASC`
  ).all<{
    id: string;
    name: string;
    sort_order: number;
    is_active: number;
    listing_count: number;
  }>();

  return c.json({
    pickupAreas: (res.results || []).map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      listingCount: r.listing_count,
    })),
  });
});

adminRoutes.post('/pickup-areas', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = pickupAreaSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu khu vực không hợp lệ.' }, 400);
  }

  const dup = await c.env.DB.prepare('SELECT id FROM pickup_areas WHERE name = ?')
    .bind(parsed.data.name)
    .first<{ id: string }>();
  if (dup) {
    return c.json({ error: 'Tên khu vực giao nhận này đã tồn tại.' }, 409);
  }

  const id = `area-${generateId().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO pickup_areas (id, name, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id, parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0, nowIso, nowIso)
    .run();

  return c.json({ id, message: 'Đã thêm khu vực giao nhận mới.' }, 201);
});

adminRoutes.patch('/pickup-areas/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, name FROM pickup_areas WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();
  if (!existing) return c.json({ error: 'Không tìm thấy khu vực.' }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = pickupAreaSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu khu vực không hợp lệ.' }, 400);
  }

  const dup = await c.env.DB.prepare('SELECT id FROM pickup_areas WHERE name = ? AND id != ?')
    .bind(parsed.data.name, id)
    .first<{ id: string }>();
  if (dup) {
    return c.json({ error: 'Tên khu vực giao nhận này đã tồn tại.' }, 409);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE pickup_areas SET name = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`
  )
    .bind(parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0, nowIso, id)
    .run();

  // Nếu đổi tên khu vực, đồng bộ giá trị pickup_area trên bài đăng cũ để bộ lọc vẫn tìm thấy
  if (existing.name !== parsed.data.name) {
    await c.env.DB.prepare('UPDATE listings SET pickup_area = ? WHERE pickup_area = ?')
      .bind(parsed.data.name, existing.name)
      .run();
  }

  return c.json({ ok: true, message: 'Đã cập nhật khu vực giao nhận.' });
});

adminRoutes.delete('/pickup-areas/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, name FROM pickup_areas WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();
  if (!existing) return c.json({ error: 'Không tìm thấy khu vực.' }, 404);

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM listings WHERE pickup_area = ?')
    .bind(existing.name)
    .first<{ cnt: number }>();

  if ((countRow?.cnt || 0) > 0) {
    return c.json(
      { error: 'Không thể xóa cứng khu vực đang có bài đăng sử dụng. Hãy tắt hiển thị thay thế.' },
      409
    );
  }

  await c.env.DB.prepare('DELETE FROM pickup_areas WHERE id = ?').bind(id).run();
  return c.json({ ok: true, message: 'Đã xóa khu vực.' });
});

// ─── 3B. TÌNH TRẠNG MÓN ĐỒ ───

const itemConditionSchema = z.object({
  name: z.string().trim().min(2, 'Tên tình trạng cần ít nhất 2 ký tự').max(60),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

adminRoutes.get('/item-conditions', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT ic.id, ic.name, ic.sort_order, ic.is_active,
            (SELECT COUNT(*) FROM listings l WHERE l.item_condition = ic.name) AS listing_count
     FROM item_conditions ic
     ORDER BY ic.sort_order ASC, ic.name ASC`
  ).all<{
    id: string;
    name: string;
    sort_order: number;
    is_active: number;
    listing_count: number;
  }>();

  return c.json({
    itemConditions: (res.results || []).map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      listingCount: r.listing_count,
    })),
  });
});

adminRoutes.post('/item-conditions', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = itemConditionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Dữ liệu tình trạng không hợp lệ.' },
      400
    );
  }

  const dup = await c.env.DB.prepare('SELECT id FROM item_conditions WHERE name = ?')
    .bind(parsed.data.name)
    .first<{ id: string }>();
  if (dup) {
    return c.json({ error: 'Tên tình trạng món đồ này đã tồn tại.' }, 409);
  }

  const id = `cond-${toSlug(parsed.data.name).slice(0, 24)}-${generateId().slice(0, 4)}`;
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO item_conditions (id, name, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id, parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0, nowIso, nowIso)
    .run();

  return c.json({ id, message: 'Đã thêm tình trạng món đồ mới.' }, 201);
});

adminRoutes.patch('/item-conditions/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, name FROM item_conditions WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();
  if (!existing) return c.json({ error: 'Không tìm thấy tình trạng món đồ.' }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = itemConditionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Dữ liệu tình trạng không hợp lệ.' },
      400
    );
  }

  const dup = await c.env.DB.prepare('SELECT id FROM item_conditions WHERE name = ? AND id != ?')
    .bind(parsed.data.name, id)
    .first<{ id: string }>();
  if (dup) {
    return c.json({ error: 'Tên tình trạng món đồ này đã tồn tại.' }, 409);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE item_conditions SET name = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`
  )
    .bind(parsed.data.name, parsed.data.sortOrder, parsed.data.isActive ? 1 : 0, nowIso, id)
    .run();

  if (existing.name !== parsed.data.name) {
    await c.env.DB.prepare('UPDATE listings SET item_condition = ? WHERE item_condition = ?')
      .bind(parsed.data.name, existing.name)
      .run();
  }

  return c.json({ ok: true, message: 'Đã cập nhật tình trạng món đồ.' });
});

adminRoutes.delete('/item-conditions/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, name FROM item_conditions WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();
  if (!existing) return c.json({ error: 'Không tìm thấy tình trạng món đồ.' }, 404);

  const countRow = await c.env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM listings WHERE item_condition = ?'
  )
    .bind(existing.name)
    .first<{ cnt: number }>();

  if ((countRow?.cnt || 0) > 0) {
    return c.json(
      {
        error:
          'Không thể xóa tình trạng đang có bài đăng sử dụng. Hãy tắt hiển thị thay vì xóa.',
      },
      409
    );
  }

  await c.env.DB.prepare('DELETE FROM item_conditions WHERE id = ?').bind(id).run();
  return c.json({ ok: true, message: 'Đã xóa tình trạng món đồ.' });
});

// ─── 4. QUẢN LÝ TÀI KHOẢN MANAGER ───

const createManagerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{3,30}$/, 'Tên đăng nhập gồm 3-30 ký tự chữ, số, ., _, -')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự').max(128),
});

function buildManagerCodeBase(fullName: string): string {
  const slug = normalizeVietnameseText(fullName)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  return `mgr-${slug || 'ued'}`;
}

const lockAccountSchema = z
  .object({
    locked: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.locked && (!val.reason || val.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Khi khóa tài khoản, vui lòng nhập lý do rõ ràng (ít nhất 5 ký tự).',
      });
    }
  });

adminRoutes.get('/managers', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT u.id, u.student_id, u.username, u.full_name, u.email, u.phone,
            u.is_locked, u.lock_reason, u.locked_at, u.created_at,
            lb.full_name AS locked_by_name
     FROM users u
     LEFT JOIN users lb ON lb.id = u.locked_by
     WHERE u.role = 'manager'
     ORDER BY u.created_at DESC`
  ).all<{
    id: string;
    student_id: string;
    username: string | null;
    full_name: string;
    email: string | null;
    phone: string | null;
    is_locked: number;
    lock_reason: string | null;
    locked_at: string | null;
    created_at: string;
    locked_by_name: string | null;
  }>();

  return c.json({
    managers: (res.results || []).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      username: r.username,
      fullName: r.full_name,
      email: r.email,
      phone: r.phone,
      isLocked: r.is_locked === 1,
      lockReason: r.lock_reason,
      lockedAt: r.locked_at,
      lockedByName: r.locked_by_name,
      createdAt: r.created_at,
    })),
  });
});

adminRoutes.post('/managers', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createManagerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu Manager không hợp lệ.' }, 400);
  }

  const { fullName, password } = parsed.data;
  const cleanUsername = parsed.data.username?.trim() || null;

  if (cleanUsername) {
    const dupUser = await c.env.DB.prepare('SELECT id FROM users WHERE username = ?')
      .bind(cleanUsername)
      .first<{ id: string }>();
    if (dupUser) {
      return c.json({ error: 'Tên đăng nhập này đã được sử dụng.' }, 409);
    }
  }

  const id = generateId();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();
  const baseCode = buildManagerCodeBase(fullName);

  // Tự sinh mã Manager duy nhất và xử lý trường hợp tạo đồng thời (retry khi đụng UNIQUE student_id)
  for (let attempt = 0; attempt < 8; attempt++) {
    let candidateCode: string;
    if (attempt === 0) {
      const existingBase = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
        .bind(baseCode)
        .first<{ id: string }>();
      candidateCode = existingBase ? `${baseCode}-2` : baseCode;
    } else if (attempt <= 4) {
      candidateCode = `${baseCode}-${attempt + 1}`;
    } else {
      const randSuffix = crypto.randomUUID().slice(0, 4);
      candidateCode = `${baseCode}-${randSuffix}`;
    }

    try {
      await c.env.DB.prepare(
        `INSERT INTO users (
          id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at,
          is_demo, is_locked, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'manager', 1, ?, 0, 0, ?, ?)`
      )
        .bind(id, candidateCode, cleanUsername, fullName, passwordHash, nowIso, nowIso, nowIso)
        .run();

      return c.json(
        {
          id,
          studentId: candidateCode,
          username: cleanUsername,
          fullName,
          message: `Đã tạo tài khoản Manager mới với mã đăng nhập ${candidateCode}.`,
        },
        201
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') && msg.includes('username')) {
        return c.json({ error: 'Tên đăng nhập này đã được sử dụng.' }, 409);
      }
      if (msg.includes('UNIQUE') || msg.includes('SQLITE_CONSTRAINT')) {
        continue;
      }
      throw err;
    }
  }

  return c.json({ error: 'Không thể sinh mã Manager duy nhất lúc này. Vui lòng thử lại.' }, 409);
});

const updateManagerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80),
});

adminRoutes.patch('/managers/:id', async (c) => {
  const targetId = c.req.param('id');
  const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; role: string }>();
  if (!target || target.role !== 'manager') {
    return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateManagerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Họ tên không hợp lệ.' }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?')
    .bind(parsed.data.fullName, nowIso, targetId)
    .run();

  return c.json({ ok: true, fullName: parsed.data.fullName, message: 'Đã cập nhật họ tên Manager.' });
});

adminRoutes.patch('/managers/:id/lock', async (c) => {
  const admin = c.get('user')!;
  const targetId = c.req.param('id');

  const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; role: string }>();
  if (!target || target.role !== 'manager') {
    return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = lockAccountSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
  }

  const nowIso = new Date().toISOString();
  if (parsed.data.locked) {
    await c.env.DB.prepare(
      `UPDATE users SET is_locked = 1, lock_reason = ?, locked_by = ?, locked_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(parsed.data.reason!.trim(), admin.id, nowIso, nowIso, targetId)
      .run();
    await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
    return c.json({ ok: true, message: 'Đã khóa tài khoản Manager và thu hồi phiên đăng nhập.' });
  }

  await c.env.DB.prepare(
    `UPDATE users SET is_locked = 0, lock_reason = NULL, locked_by = NULL, locked_at = NULL, updated_at = ? WHERE id = ?`
  )
    .bind(nowIso, targetId)
    .run();
  return c.json({ ok: true, message: 'Đã mở khóa tài khoản Manager.' });
});

adminRoutes.post('/managers/:id/reset-code', async (c) => {
  const admin = c.get('user')!;
  const targetId = c.req.param('id');
  const limited = await enforceRateRules(c, [
    {
      key: `limit:reset-issue:actor:${admin.id}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_ACTOR_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã cấp quá nhiều mã đặt lại trong 1 giờ. Vui lòng thử lại sau.',
    },
    {
      key: `limit:reset-issue:target:${targetId}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_TARGET_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Tài khoản Manager này đã được cấp tối đa 5 mã đặt lại trong 1 giờ.',
    },
  ]);
  if (limited) return limited;

  const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; role: string }>();
  if (!target || target.role !== 'manager') {
    return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
  }

  const issued = await issueResetCodeForUser(c.env.DB, c.env, targetId, admin.id);
  return c.json({
    code: issued.code,
    expiresAt: issued.expiresAt,
    message: 'Đã cấp mã đặt lại mật khẩu 6 chữ số (hiệu lực 10 phút, dùng một lần).',
  });
});

// ─── 5. CẤU HÌNH SỐ HỖ TRỢ QUÊN MẬT KHẨU ───

const supportContactSchema = z.object({
  supportContact: z.string().trim().max(120, 'Thông tin hỗ trợ tối đa 120 ký tự'),
});

adminRoutes.get('/support-contact', async (c) => {
  const row = await c.env.DB.prepare('SELECT value FROM system_settings WHERE key = ?')
    .bind('support_contact')
    .first<{ value: string }>();
  return c.json({ supportContact: row?.value || '' });
});

adminRoutes.put('/support-contact', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = supportContactSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
  }
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ('support_contact', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(parsed.data.supportContact, nowIso)
    .run();
  return c.json({ ok: true, supportContact: parsed.data.supportContact, message: 'Đã lưu số hỗ trợ.' });
});
