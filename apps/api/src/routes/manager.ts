import { Hono } from 'hono';
import type { AppContextEnv } from '../types';
import { requireManager } from '../lib/auth';
import { generateId } from '../lib/crypto';
import { moderationDecisionSchema, updateReportStatusSchema } from '../lib/validation';

export const managerRoutes = new Hono<AppContextEnv>();

managerRoutes.use('*', requireManager);

managerRoutes.get('/listings', async (c) => {
  const status = c.req.query('status') || 'pending';
  const where = status === 'all' ? '1 = 1' : 'l.moderation_status = ?';
  const binds = status === 'all' ? [] : [status];

  const result = await c.env.DB.prepare(
    `SELECT l.id, l.author_id, u.full_name AS author_name, l.type, l.title,
            l.category_id, cat.name AS category_name, l.description, l.item_condition,
            l.pickup_area, l.price, l.budget, l.moderation_status, l.fulfillment_status,
            l.rejection_reason, l.reviewed_at, l.is_demo, l.created_at, l.updated_at
     FROM listings l
     JOIN users u ON u.id = l.author_id
     JOIN categories cat ON cat.id = l.category_id
     WHERE ${where}
     ORDER BY l.updated_at DESC
     LIMIT 100`
  )
    .bind(...binds)
    .all<{
      id: string;
      author_id: string;
      author_name: string;
      type: string;
      title: string;
      category_id: string;
      category_name: string;
      description: string;
      item_condition: string | null;
      pickup_area: string;
      price: number | null;
      budget: number | null;
      moderation_status: string;
      fulfillment_status: string;
      rejection_reason: string | null;
      reviewed_at: string | null;
      is_demo: number;
      created_at: string;
      updated_at: string;
    }>();

  const rows = result.results || [];
  const attByListing = new Map<string, Array<{ id: string; fileName: string; mimeType: string; url: string }>>();

  if (rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    const attRes = await c.env.DB.prepare(
      `SELECT id, listing_id, file_name, mime_type FROM attachments
       WHERE purpose = 'listing' AND listing_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
      .bind(...ids)
      .all<{ id: string; listing_id: string; file_name: string; mime_type: string }>();

    for (const a of attRes.results || []) {
      const list = attByListing.get(a.listing_id) || [];
      list.push({
        id: a.id,
        fileName: a.file_name,
        mimeType: a.mime_type,
        url: `/api/files/${a.id}`,
      });
      attByListing.set(a.listing_id, list);
    }
  }

  return c.json({
    listings: rows.map((r) => ({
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
    })),
  });
});

managerRoutes.post('/listings/:id/review', async (c) => {
  const manager = c.get('user')!;
  const id = c.req.param('id');

  const listing = await c.env.DB.prepare('SELECT id FROM listings WHERE id = ?')
    .bind(id)
    .first<{ id: string }>();
  if (!listing) {
    return c.json({ error: 'Không tìm thấy bài đăng.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = moderationDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Quyết định duyệt không hợp lệ.' }, 400);
  }

  const { decision, reason } = parsed.data;
  const nowIso = new Date().toISOString();
  const rejectionReason = decision === 'rejected' ? reason!.trim() : null;

  await c.env.DB.prepare(
    `UPDATE listings
     SET moderation_status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(decision, rejectionReason, manager.id, nowIso, nowIso, id)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO moderation_logs (id, listing_id, manager_id, decision, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(generateId(), id, manager.id, decision, rejectionReason, nowIso)
    .run();

  return c.json({
    id,
    moderationStatus: decision,
    rejectionReason,
    message: decision === 'approved' ? 'Đã duyệt bài đăng công khai.' : 'Đã từ chối bài đăng kèm lý do.',
  });
});

managerRoutes.get('/reports', async (c) => {
  const status = c.req.query('status') || 'all';
  const where = status === 'all' ? '1 = 1' : 'r.status = ?';
  const binds = status === 'all' ? [] : [status];

  const result = await c.env.DB.prepare(
    `SELECT r.id, r.reporter_id, u.full_name AS reporter_name, r.listing_id, r.conversation_id,
            r.issue_type, r.description, r.status, r.resolution_note, r.handled_at,
            r.created_at, r.updated_at, l.title AS listing_title
     FROM reports r
     JOIN users u ON u.id = r.reporter_id
     LEFT JOIN listings l ON l.id = r.listing_id
     WHERE ${where}
     ORDER BY r.created_at DESC
     LIMIT 100`
  )
    .bind(...binds)
    .all<{
      id: string;
      reporter_id: string;
      reporter_name: string;
      listing_id: string | null;
      conversation_id: string | null;
      issue_type: string;
      description: string;
      status: string;
      resolution_note: string | null;
      handled_at: string | null;
      created_at: string;
      updated_at: string;
      listing_title: string | null;
    }>();

  const rows = result.results || [];
  const attByReport = new Map<
    string,
    Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; url: string }>
  >();

  if (rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    const attRes = await c.env.DB.prepare(
      `SELECT id, report_id, file_name, mime_type, size_bytes
       FROM attachments
       WHERE purpose = 'evidence' AND report_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
      .bind(...ids)
      .all<{ id: string; report_id: string; file_name: string; mime_type: string; size_bytes: number }>();

    for (const a of attRes.results || []) {
      const list = attByReport.get(a.report_id) || [];
      list.push({
        id: a.id,
        fileName: a.file_name,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
        url: `/api/files/${a.id}`,
      });
      attByReport.set(a.report_id, list);
    }
  }

  return c.json({
    reports: rows.map((r) => ({
      id: r.id,
      reporterName: r.reporter_name,
      listingId: r.listing_id,
      listingTitle: r.listing_title,
      conversationId: r.conversation_id,
      issueType: r.issue_type,
      description: r.description,
      status: r.status,
      resolutionNote: r.resolution_note,
      handledAt: r.handled_at,
      evidence: attByReport.get(r.id) || [],
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

managerRoutes.patch('/reports/:id', async (c) => {
  const manager = c.get('user')!;
  const id = c.req.param('id');

  const existing = await c.env.DB.prepare('SELECT id FROM reports WHERE id = ?')
    .bind(id)
    .first<{ id: string }>();
  if (!existing) {
    return c.json({ error: 'Không tìm thấy báo cáo.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateReportStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ.' }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE reports
     SET status = ?, resolution_note = ?, handled_by = ?, handled_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      parsed.data.status,
      parsed.data.resolutionNote?.trim() || null,
      manager.id,
      nowIso,
      nowIso,
      id
    )
    .run();

  return c.json({
    id,
    status: parsed.data.status,
    resolutionNote: parsed.data.resolutionNote?.trim() || null,
    message: 'Đã cập nhật trạng thái xử lý báo cáo.',
  });
});
