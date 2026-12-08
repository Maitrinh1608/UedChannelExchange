import { Hono } from 'hono';
import type { AppContextEnv } from '../types';
import { requireAuth, requireStudent } from '../lib/auth';
import { generateId } from '../lib/crypto';
import { fulfillmentUpdateSchema, listingInputSchema } from '../lib/validation';

export const listingRoutes = new Hono<AppContextEnv>();

interface ListingRow {
  id: string;
  author_id: string;
  author_name: string;
  type: 'sell' | 'giveaway' | 'wanted';
  title: string;
  category_id: string;
  category_name: string;
  description: string;
  item_condition: string | null;
  pickup_area: string;
  price: number | null;
  budget: number | null;
  moderation_status: 'pending' | 'approved' | 'rejected';
  fulfillment_status: 'available' | 'reserved' | 'completed';
  rejection_reason: string | null;
  reviewed_at: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  id: string;
  listing_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

async function hydrateListings(db: D1Database, rows: ListingRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const attResult = await db
    .prepare(
      `SELECT id, listing_id, file_name, mime_type, size_bytes
       FROM attachments
       WHERE purpose = 'listing' AND listing_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
    .bind(...ids)
    .all<AttachmentRow>();

  const attByListing = new Map<string, Array<{ id: string; fileName: string; mimeType: string; url: string }>>();
  for (const att of attResult.results || []) {
    const list = attByListing.get(att.listing_id) || [];
    list.push({
      id: att.id,
      fileName: att.file_name,
      mimeType: att.mime_type,
      url: `/api/files/${att.id}`,
    });
    attByListing.set(att.listing_id, list);
  }

  // CHÚ Ý: Không bao giờ trả về student_id trên DTO bài đăng!
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    type: r.type,
    title: r.title,
    categoryId: r.category_id,
    categoryName: r.category_name,
    description: r.description,
    itemCondition: r.item_condition,
    pickupArea: r.pickup_area,
    price: r.price,
    budget: r.budget,
    moderationStatus: r.moderation_status,
    fulfillmentStatus: r.fulfillment_status,
    rejectionReason: r.rejection_reason,
    reviewedAt: r.reviewed_at,
    isDemo: r.is_demo === 1,
    images: attByListing.get(r.id) || [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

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
  const [typesRes, catsRes, areasRes] = await Promise.all([
    c.env.DB.prepare(
      'SELECT code, display_name, sort_order, is_active FROM listing_types ORDER BY sort_order ASC'
    ).all<{ code: 'sell' | 'giveaway' | 'wanted'; display_name: string; sort_order: number; is_active: number }>(),
    c.env.DB.prepare(
      'SELECT id, slug, name, sort_order, is_active FROM categories ORDER BY sort_order ASC, name ASC'
    ).all<{ id: string; slug: string; name: string; sort_order: number; is_active: number }>(),
    c.env.DB.prepare(
      'SELECT id, name, sort_order, is_active FROM pickup_areas ORDER BY sort_order ASC, name ASC'
    ).all<{ id: string; name: string; sort_order: number; is_active: number }>(),
  ]);

  return c.json({
    listingTypes: (typesRes.results || []).map((t) => ({
      code: t.code,
      displayName: t.display_name,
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
    pickupAreas: (areasRes.results || []).map((a) => ({
      id: a.id,
      name: a.name,
      sortOrder: a.sort_order,
      isActive: a.is_active === 1,
    })),
  });
});

listingRoutes.get('/listings', async (c) => {
  const q = c.req.query('q')?.trim() || '';
  const type = c.req.query('type')?.trim() || '';
  const categoryId = c.req.query('categoryId')?.trim() || '';
  const area = c.req.query('area')?.trim() || '';
  const minPriceRaw = c.req.query('minPrice');
  const maxPriceRaw = c.req.query('maxPrice');
  const fulfillment = c.req.query('fulfillmentStatus')?.trim() || '';

  const where: string[] = ["l.moderation_status = 'approved'"];
  const binds: unknown[] = [];

  if (q) {
    where.push('(l.title LIKE ? OR l.description LIKE ?)');
    const like = `%${q}%`;
    binds.push(like, like);
  }
  if (type && ['sell', 'giveaway', 'wanted'].includes(type)) {
    where.push('l.type = ?');
    binds.push(type);
  }
  if (categoryId) {
    where.push('l.category_id = ?');
    binds.push(categoryId);
  }
  if (area) {
    where.push('l.pickup_area = ?');
    binds.push(area);
  }
  if (fulfillment && ['available', 'reserved', 'completed'].includes(fulfillment)) {
    where.push('l.fulfillment_status = ?');
    binds.push(fulfillment);
  }
  if (minPriceRaw !== undefined && minPriceRaw !== '') {
    const minPrice = Number(minPriceRaw);
    if (!Number.isNaN(minPrice) && minPrice >= 0) {
      where.push('COALESCE(l.price, l.budget, 0) >= ?');
      binds.push(minPrice);
    }
  }
  if (maxPriceRaw !== undefined && maxPriceRaw !== '') {
    const maxPrice = Number(maxPriceRaw);
    if (!Number.isNaN(maxPrice) && maxPrice >= 0) {
      where.push('COALESCE(l.price, l.budget, 0) <= ?');
      binds.push(maxPrice);
    }
  }

  const sql = `
    SELECT l.id, l.author_id, u.full_name AS author_name, l.type, l.title,
           l.category_id, cat.name AS category_name, l.description, l.item_condition,
           l.pickup_area, l.price, l.budget, l.moderation_status, l.fulfillment_status,
           NULL AS rejection_reason, l.reviewed_at, l.is_demo, l.created_at, l.updated_at
    FROM listings l
    JOIN users u ON u.id = l.author_id
    JOIN categories cat ON cat.id = l.category_id
    WHERE ${where.join(' AND ')}
    ORDER BY l.created_at DESC
    LIMIT 60
  `;

  const result = await c.env.DB.prepare(sql).bind(...binds).all<ListingRow>();
  const listings = await hydrateListings(c.env.DB, result.results || []);
  return c.json({ listings });
});

listingRoutes.get('/listings/mine', requireAuth, async (c) => {
  const user = c.get('user')!;
  const result = await c.env.DB.prepare(
    `SELECT l.id, l.author_id, u.full_name AS author_name, l.type, l.title,
            l.category_id, cat.name AS category_name, l.description, l.item_condition,
            l.pickup_area, l.price, l.budget, l.moderation_status, l.fulfillment_status,
            l.rejection_reason, l.reviewed_at, l.is_demo, l.created_at, l.updated_at
     FROM listings l
     JOIN users u ON u.id = l.author_id
     JOIN categories cat ON cat.id = l.category_id
     WHERE l.author_id = ?
     ORDER BY l.updated_at DESC`
  )
    .bind(user.id)
    .all<ListingRow>();

  const listings = await hydrateListings(c.env.DB, result.results || []);
  return c.json({ listings });
});

listingRoutes.get('/listings/:id', async (c) => {
  const id = c.req.param('id');
  const user = c.get('user');

  const row = await c.env.DB.prepare(
    `SELECT l.id, l.author_id, u.full_name AS author_name, l.type, l.title,
            l.category_id, cat.name AS category_name, l.description, l.item_condition,
            l.pickup_area, l.price, l.budget, l.moderation_status, l.fulfillment_status,
            l.rejection_reason, l.reviewed_at, l.is_demo, l.created_at, l.updated_at
     FROM listings l
     JOIN users u ON u.id = l.author_id
     JOIN categories cat ON cat.id = l.category_id
     WHERE l.id = ?`
  )
    .bind(id)
    .first<ListingRow>();

  if (!row) {
    return c.json({ error: 'Không tìm thấy bài đăng.' }, 404);
  }

  const isOwner = user?.id === row.author_id;
  const isManager = user?.role === 'manager';

  if (row.moderation_status !== 'approved' && !isOwner && !isManager) {
    return c.json({ error: 'Bài đăng không tồn tại hoặc chưa được công khai.' }, 404);
  }

  // Chỉ chủ bài và Manager mới thấy lý do từ chối
  if (!isOwner && !isManager) {
    row.rejection_reason = null;
  }

  const [listing] = await hydrateListings(c.env.DB, [row]);
  return c.json({ listing });
});

async function checkConfigForListing(
  db: D1Database,
  data: { type: string; categoryId: string; pickupArea: string },
  current: { type: string; categoryId: string; pickupArea: string } | null
): Promise<string | null> {
  const typeRow = await db
    .prepare('SELECT code, is_active FROM listing_types WHERE code = ?')
    .bind(data.type)
    .first<{ code: string; is_active: number }>();
  if (!typeRow) return 'Loại bài đăng không hợp lệ.';
  if (typeRow.is_active !== 1 && current?.type !== data.type) {
    return 'Loại bài đăng này hiện đang tạm tắt.';
  }

  const category = await db
    .prepare('SELECT id, is_active FROM categories WHERE id = ?')
    .bind(data.categoryId)
    .first<{ id: string; is_active: number }>();
  if (!category) return 'Danh mục không tồn tại.';
  if (category.is_active !== 1 && current?.categoryId !== data.categoryId) {
    return 'Danh mục này hiện đang tạm tắt.';
  }

  const areaRow = await db
    .prepare('SELECT id, is_active FROM pickup_areas WHERE name = ?')
    .bind(data.pickupArea)
    .first<{ id: string; is_active: number }>();
  const keepsOldArea = current?.pickupArea === data.pickupArea;
  if (!areaRow && !keepsOldArea) return 'Khu vực giao nhận không tồn tại.';
  if (areaRow && areaRow.is_active !== 1 && !keepsOldArea) {
    return 'Khu vực giao nhận này hiện đang tạm tắt.';
  }
  return null;
}

async function verifyListingAttachments(
  db: D1Database,
  attachmentIds: string[],
  userId: string,
  allowedListingId: string | null
): Promise<string | null> {
  if (attachmentIds.length === 0) return null;
  const placeholders = attachmentIds.map(() => '?').join(',');
  const result = await db
    .prepare(
      `SELECT id, purpose, uploader_id, listing_id
       FROM attachments
       WHERE id IN (${placeholders})`
    )
    .bind(...attachmentIds)
    .all<{ id: string; purpose: string; uploader_id: string; listing_id: string | null }>();

  const rows = result.results || [];
  if (rows.length !== attachmentIds.length) {
    return 'Một số ảnh đính kèm không tồn tại.';
  }
  for (const row of rows) {
    if (row.purpose !== 'listing' || row.uploader_id !== userId) {
      return 'Ảnh đính kèm không hợp lệ hoặc không thuộc quyền sở hữu của bạn.';
    }
    if (row.listing_id !== null && row.listing_id !== allowedListingId) {
      return 'Ảnh đính kèm đã được gắn cho bài đăng khác.';
    }
  }
  return null;
}

listingRoutes.post('/listings', requireStudent, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = listingInputSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message || 'Thông tin bài đăng chưa hợp lệ.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;
  const configError = await checkConfigForListing(c.env.DB, data, null);
  if (configError) {
    return c.json({ error: configError }, 400);
  }

  const attError = await verifyListingAttachments(c.env.DB, data.attachmentIds, user.id, null);
  if (attError) {
    return c.json({ error: attError }, 400);
  }

  const id = generateId();
  const nowIso = new Date().toISOString();
  const price = data.type === 'giveaway' ? 0 : data.type === 'sell' ? data.price ?? 0 : null;
  const budget = data.type === 'wanted' ? data.budget ?? null : null;
  const condition = data.type === 'wanted' ? null : data.itemCondition ?? null;

  await c.env.DB.prepare(
    `INSERT INTO listings (
      id, author_id, type, title, category_id, description, item_condition, pickup_area,
      price, budget, moderation_status, fulfillment_status, rejection_reason, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'available', NULL, 0, ?, ?)`
  )
    .bind(
      id,
      user.id,
      data.type,
      data.title,
      data.categoryId,
      data.description,
      condition,
      data.pickupArea,
      price,
      budget,
      nowIso,
      nowIso
    )
    .run();

  for (const attId of data.attachmentIds) {
    await c.env.DB.prepare('UPDATE attachments SET listing_id = ? WHERE id = ?')
      .bind(id, attId)
      .run();
  }

  return c.json(
    {
      id,
      moderationStatus: 'pending',
      message: 'Bài đăng đã được gửi và đang chờ Manager duyệt trước khi hiển thị công khai.',
    },
    201
  );
});

listingRoutes.put('/listings/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');

  const existing = await c.env.DB.prepare(
    'SELECT id, author_id, type, category_id, pickup_area FROM listings WHERE id = ?'
  )
    .bind(id)
    .first<{ id: string; author_id: string; type: string; category_id: string; pickup_area: string }>();

  if (!existing) {
    return c.json({ error: 'Không tìm thấy bài đăng.' }, 404);
  }
  if (existing.author_id !== user.id) {
    return c.json({ error: 'Bạn chỉ có thể chỉnh sửa bài đăng của chính mình.' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = listingInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message || 'Thông tin chỉnh sửa chưa hợp lệ.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;

  // Cấu hình đã tắt vẫn được giữ nếu bài cũ đang dùng; chỉ chặn khi đổi sang lựa chọn đang tắt hoặc không tồn tại.
  const configError = await checkConfigForListing(c.env.DB, data, {
    type: existing.type,
    categoryId: existing.category_id,
    pickupArea: existing.pickup_area,
  });
  if (configError) {
    return c.json({ error: configError }, 400);
  }

  const attError = await verifyListingAttachments(c.env.DB, data.attachmentIds, user.id, id);
  if (attError) {
    return c.json({ error: attError }, 400);
  }

  const nowIso = new Date().toISOString();
  const price = data.type === 'giveaway' ? 0 : data.type === 'sell' ? data.price ?? 0 : null;
  const budget = data.type === 'wanted' ? data.budget ?? null : null;
  const condition = data.type === 'wanted' ? null : data.itemCondition ?? null;

  // Khi chủ bài sửa nội dung (kể cả bài đã duyệt hoặc bị từ chối), đưa về Chờ duyệt
  await c.env.DB.prepare(
    `UPDATE listings
     SET type = ?, title = ?, category_id = ?, description = ?, item_condition = ?,
         pickup_area = ?, price = ?, budget = ?,
         moderation_status = 'pending', rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      data.type,
      data.title,
      data.categoryId,
      data.description,
      condition,
      data.pickupArea,
      price,
      budget,
      nowIso,
      id
    )
    .run();

  // Gỡ liên kết ảnh cũ không còn dùng và gắn danh sách ảnh mới
  await c.env.DB.prepare('UPDATE attachments SET listing_id = NULL WHERE listing_id = ? AND purpose = ?')
    .bind(id, 'listing')
    .run();

  for (const attId of data.attachmentIds) {
    await c.env.DB.prepare('UPDATE attachments SET listing_id = ? WHERE id = ?')
      .bind(id, attId)
      .run();
  }

  return c.json({
    id,
    moderationStatus: 'pending',
    message: 'Đã cập nhật bài đăng và gửi lại vào hàng chờ duyệt.',
  });
});

listingRoutes.patch('/listings/:id/fulfillment', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');

  const existing = await c.env.DB.prepare(
    'SELECT id, author_id, moderation_status FROM listings WHERE id = ?'
  )
    .bind(id)
    .first<{ id: string; author_id: string; moderation_status: string }>();

  if (!existing) {
    return c.json({ error: 'Không tìm thấy bài đăng.' }, 404);
  }
  if (existing.author_id !== user.id) {
    return c.json({ error: 'Bạn không có quyền thay đổi trạng thái bài đăng này.' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = fulfillmentUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Trạng thái giao nhận không hợp lệ.' }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    'UPDATE listings SET fulfillment_status = ?, updated_at = ? WHERE id = ?'
  )
    .bind(parsed.data.fulfillmentStatus, nowIso, id)
    .run();

  return c.json({
    id,
    fulfillmentStatus: parsed.data.fulfillmentStatus,
    moderationStatus: existing.moderation_status,
  });
});

listingRoutes.delete('/listings/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');

  const existing = await c.env.DB.prepare('SELECT id, author_id FROM listings WHERE id = ?')
    .bind(id)
    .first<{ id: string; author_id: string }>();

  if (!existing) {
    return c.json({ error: 'Không tìm thấy bài đăng.' }, 404);
  }
  if (existing.author_id !== user.id && user.role !== 'manager') {
    return c.json({ error: 'Bạn không có quyền xóa bài đăng này.' }, 403);
  }

  await c.env.DB.prepare('DELETE FROM listings WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});
