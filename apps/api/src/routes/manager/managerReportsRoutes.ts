import type { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { updateReportStatusSchema } from '../../lib/validation';

export function registerManagerReportsRoutes(managerRoutes: Hono<AppContextEnv>) {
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
        .all<{
          id: string;
          report_id: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
        }>();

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
}
