import type { Hono } from 'hono';
import type { AppContextEnv, PricingRule } from '../../types';
import { generateId } from '../../lib/crypto';
import { moderationDecisionSchema } from '../../lib/validation';

export function registerManagerListingsRoutes(managerRoutes: Hono<AppContextEnv>) {
  managerRoutes.get('/listings', async (c) => {
    const status = c.req.query('status') || 'pending';
    const where = status === 'all' ? '1 = 1' : 'l.moderation_status = ?';
    const binds = status === 'all' ? [] : [status];

    const result = await c.env.DB.prepare(
      `SELECT l.id, l.author_id, u.full_name AS author_name, l.type,
              lt.display_name AS type_name, lt.pricing_rule AS pricing_rule,
              l.title,
              l.category_id, cat.name AS category_name, l.description, l.item_condition,
              l.pickup_area, l.price, l.budget, l.moderation_status, l.fulfillment_status,
              l.rejection_reason, l.reviewed_at, l.is_demo, l.created_at, l.updated_at
       FROM listings l
       JOIN users u ON u.id = l.author_id
       JOIN categories cat ON cat.id = l.category_id
       LEFT JOIN listing_types lt ON lt.code = l.type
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
        type_name: string | null;
        pricing_rule: PricingRule | null;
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
    const attByListing = new Map<
      string,
      Array<{ id: string; fileName: string; mimeType: string; url: string }>
    >();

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
        typeName: r.type_name || r.type,
        pricingRule:
          r.pricing_rule ||
          (r.type === 'giveaway'
            ? 'free_zero'
            : r.type === 'wanted'
              ? 'wanted_budget'
              : 'sell_price'),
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
      message:
        decision === 'approved' ? 'Đã duyệt bài đăng công khai.' : 'Đã từ chối bài đăng kèm lý do.',
    });
  });
}
