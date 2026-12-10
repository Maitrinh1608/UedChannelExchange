import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppContextEnv, PricingRule } from '../../types';
import { generateId } from '../../lib/crypto';
import { normalizeVietnameseText } from '../../lib/text';

function toSlug(name: string): string {
  return normalizeVietnameseText(name).replace(/\s+/g, '-').slice(0, 60) || 'muc-moi';
}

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

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Tên danh mục cần ít nhất 2 ký tự').max(80),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

const pickupAreaSchema = z.object({
  name: z.string().trim().min(2, 'Tên khu vực cần ít nhất 2 ký tự').max(80),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

const itemConditionSchema = z.object({
  name: z.string().trim().min(2, 'Tên tình trạng cần ít nhất 2 ký tự').max(60),
  sortOrder: z.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

export function registerConfigRoutes(adminRoutes: Hono<AppContextEnv>) {
  // 1. Loại bài đăng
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

  // 2. Danh mục đồ dùng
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

  // 3. Khu vực giao nhận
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

  // 4. Tình trạng món đồ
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
}
