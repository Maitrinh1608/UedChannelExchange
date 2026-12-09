import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { requireAuth, requireStudent } from '../../lib/auth';
import { generateId } from '../../lib/crypto';
import { createReportSchema } from '../../lib/validation';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

export const reportRoutes = new Hono<AppContextEnv>();

reportRoutes.use('*', requireAuth);

reportRoutes.post('/', requireStudent, async (c) => {
  const user = c.get('user')!;
  const limited = await enforceRateRules(c, [
    {
      key: `limit:report:create:${user.id}`,
      limit: RATE_LIMIT_POLICIES.REPORT_CREATE_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã gửi tối đa 5 báo cáo trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const body = await c.req.json().catch(() => null);
  const parsed = createReportSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Thông tin báo cáo không hợp lệ.' },
      400
    );
  }

  const data = parsed.data;
  let listingId = data.listingId || null;
  const conversationId = data.conversationId || null;

  if (conversationId) {
    const conv = await c.env.DB.prepare(
      'SELECT id, listing_id, buyer_id, seller_id FROM conversations WHERE id = ?'
    )
      .bind(conversationId)
      .first<{ id: string; listing_id: string; buyer_id: string; seller_id: string }>();

    if (!conv || (conv.buyer_id !== user.id && conv.seller_id !== user.id)) {
      return c.json({ error: 'Cuộc trò chuyện liên quan không hợp lệ.' }, 403);
    }
    if (!listingId) {
      listingId = conv.listing_id;
    }
  }

  if (listingId) {
    const listing = await c.env.DB.prepare('SELECT id FROM listings WHERE id = ?')
      .bind(listingId)
      .first<{ id: string }>();
    if (!listing) {
      return c.json({ error: 'Bài đăng liên quan không tồn tại.' }, 404);
    }
  }

  // Kiểm tra quyền sở hữu tệp minh chứng
  if (data.attachmentIds.length > 0) {
    const placeholders = data.attachmentIds.map(() => '?').join(',');
    const attResult = await c.env.DB.prepare(
      `SELECT id, purpose, uploader_id, report_id FROM attachments WHERE id IN (${placeholders})`
    )
      .bind(...data.attachmentIds)
      .all<{ id: string; purpose: string; uploader_id: string; report_id: string | null }>();

    const rows = attResult.results || [];
    if (rows.length !== data.attachmentIds.length) {
      return c.json({ error: 'Một số tệp minh chứng không tồn tại.' }, 400);
    }
    for (const row of rows) {
      if (row.purpose !== 'evidence' || row.uploader_id !== user.id || row.report_id !== null) {
        return c.json({ error: 'Tệp minh chứng không hợp lệ.' }, 400);
      }
    }
  }

  const id = generateId();
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO reports (
      id, reporter_id, listing_id, conversation_id, issue_type, description, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  )
    .bind(id, user.id, listingId, conversationId, data.issueType, data.description, nowIso, nowIso)
    .run();

  for (const attId of data.attachmentIds) {
    await c.env.DB.prepare('UPDATE attachments SET report_id = ? WHERE id = ?')
      .bind(id, attId)
      .run();
  }

  return c.json(
    {
      id,
      status: 'pending',
      message: 'Đã gửi báo cáo vấn đề. Manager sẽ kiểm tra và phản hồi sớm nhất.',
    },
    201
  );
});

reportRoutes.get('/mine', async (c) => {
  const user = c.get('user')!;
  const result = await c.env.DB.prepare(
    `SELECT r.id, r.listing_id, r.conversation_id, r.issue_type, r.description,
            r.status, r.resolution_note, r.handled_at, r.created_at, r.updated_at,
            l.title AS listing_title
     FROM reports r
     LEFT JOIN listings l ON l.id = r.listing_id
     WHERE r.reporter_id = ?
     ORDER BY r.created_at DESC`
  )
    .bind(user.id)
    .all<{
      id: string;
      listing_id: string | null;
      conversation_id: string | null;
      issue_type: string;
      description: string;
      status: 'pending' | 'in_progress' | 'resolved';
      resolution_note: string | null;
      handled_at: string | null;
      created_at: string;
      updated_at: string;
      listing_title: string | null;
    }>();

  const reports = result.results || [];
  if (reports.length === 0) {
    return c.json({ reports: [] });
  }

  const ids = reports.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const attRes = await c.env.DB.prepare(
    `SELECT id, report_id, file_name, mime_type, size_bytes
     FROM attachments
     WHERE purpose = 'evidence' AND report_id IN (${placeholders})
     ORDER BY created_at ASC`
  )
    .bind(...ids)
    .all<{ id: string; report_id: string; file_name: string; mime_type: string; size_bytes: number }>();

  const attByReport = new Map<
    string,
    Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; url: string }>
  >();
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

  return c.json({
    reports: reports.map((r) => ({
      id: r.id,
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
