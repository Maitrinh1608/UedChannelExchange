import { Hono } from 'hono';
import type { AppContextEnv, PricingRule } from '../../types';
import { requireManager } from '../../lib/auth';
import { generateId } from '../../lib/crypto';
import { forceResetStudentPassword, issueResetCodeForUser } from '../../lib/reset-code';
import { normalizeVietnameseText } from '../../lib/text';
import { moderationDecisionSchema, updateReportStatusSchema } from '../../lib/validation';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

export const managerRoutes = new Hono<AppContextEnv>();

managerRoutes.use('*', requireManager);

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

// ─── QUẢN LÝ SINH VIÊN (CHỈ TÁC ĐỘNG TÀI KHOẢN role = 'student') ───

managerRoutes.get('/students', async (c) => {
  const q = c.req.query('q')?.trim() || '';
  const status = c.req.query('status') || 'all';
  const className = c.req.query('className') || 'all';
  const majorName = c.req.query('majorName') || 'all';
  const fromDate = c.req.query('from')?.trim() || '';
  const toDate = c.req.query('to')?.trim() || '';
  const sort = c.req.query('sort') === 'oldest' ? 'ASC' : 'DESC';
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(1, parseInt(c.req.query('pageSize') || '10', 10) || 10));

  // Thống kê tổng toàn hệ thống & danh sách lớp/ngành hiện có
  const [statsRows, classFacetRows, majorFacetRows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT is_locked, COUNT(*) AS cnt
       FROM users
       WHERE role = 'student' AND is_demo = 0
       GROUP BY is_locked`
    ).all<{ is_locked: number; cnt: number }>(),
    c.env.DB.prepare(
      `SELECT DISTINCT TRIM(class_name) AS val
       FROM users
       WHERE role = 'student' AND is_demo = 0 AND class_name IS NOT NULL AND TRIM(class_name) != ''
       ORDER BY val ASC`
    ).all<{ val: string }>(),
    c.env.DB.prepare(
      `SELECT DISTINCT TRIM(major_name) AS val
       FROM users
       WHERE role = 'student' AND is_demo = 0 AND major_name IS NOT NULL AND TRIM(major_name) != ''
       ORDER BY val ASC`
    ).all<{ val: string }>(),
  ]);

  const stats = { total: 0, active: 0, locked: 0 };
  for (const r of statsRows.results || []) {
    stats.total += r.cnt;
    if (r.is_locked === 1) stats.locked += r.cnt;
    else stats.active += r.cnt;
  }

  const where: string[] = ["u.role = 'student'", 'u.is_demo = 0'];
  const binds: unknown[] = [];

  if (status === 'active') {
    where.push('u.is_locked = 0');
  } else if (status === 'locked') {
    where.push('u.is_locked = 1');
  }

  if (className === '__unset__') {
    where.push("(u.class_name IS NULL OR TRIM(u.class_name) = '')");
  } else if (className && className !== 'all') {
    where.push('TRIM(u.class_name) = ?');
    binds.push(className);
  }

  if (majorName === '__unset__') {
    where.push("(u.major_name IS NULL OR TRIM(u.major_name) = '')");
  } else if (majorName && majorName !== 'all') {
    where.push('TRIM(u.major_name) = ?');
    binds.push(majorName);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    where.push('u.created_at >= ?');
    binds.push(`${fromDate}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    where.push('u.created_at <= ?');
    binds.push(`${toDate}T23:59:59.999Z`);
  }

  const res = await c.env.DB.prepare(
    `SELECT u.id, u.student_id, u.username, u.full_name, u.class_name, u.major_name,
            u.phone, u.has_zalo, u.email, u.card_verified, u.card_verified_at,
            u.is_locked, u.lock_reason, u.locked_at, u.created_at,
            lb.full_name AS locked_by_name,
            (SELECT COUNT(*) FROM listings l WHERE l.author_id = u.id) AS listing_count
     FROM users u
     LEFT JOIN users lb ON lb.id = u.locked_by
     WHERE ${where.join(' AND ')}
     ORDER BY u.created_at ${sort}`
  )
    .bind(...binds)
    .all<{
      id: string;
      student_id: string;
      username: string | null;
      full_name: string;
      class_name: string | null;
      major_name: string | null;
      phone: string | null;
      has_zalo: number;
      email: string | null;
      card_verified: number;
      card_verified_at: string | null;
      is_locked: number;
      lock_reason: string | null;
      locked_at: string | null;
      created_at: string;
      locked_by_name: string | null;
      listing_count: number;
    }>();

  const allFilteredRows = res.results || [];
  const normQ = q ? normalizeVietnameseText(q) : '';
  const rawQ = q.toLowerCase();

  const matchedRows = q
    ? allFilteredRows.filter((r) => {
        const nameNorm = normalizeVietnameseText(r.full_name);
        const sid = r.student_id.toLowerCase();
        return (normQ && nameNorm.includes(normQ)) || sid.includes(rawQ);
      })
    : allFilteredRows;

  const filteredTotal = matchedRows.length;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;
  const pagedRows = matchedRows.slice(offset, offset + pageSize);

  return c.json({
    stats,
    facets: {
      classes: (classFacetRows.results || []).map((r) => r.val),
      majors: (majorFacetRows.results || []).map((r) => r.val),
    },
    pagination: {
      page: safePage,
      pageSize,
      filteredTotal,
      totalPages,
    },
    students: pagedRows.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      username: r.username,
      fullName: r.full_name,
      className: r.class_name,
      majorName: r.major_name,
      phone: r.phone,
      hasZalo: r.has_zalo === 1,
      email: r.email,
      cardVerified: r.card_verified === 1,
      cardVerifiedAt: r.card_verified_at,
      isLocked: r.is_locked === 1,
      lockReason: r.lock_reason,
      lockedAt: r.locked_at,
      lockedByName: r.locked_by_name,
      listingCount: r.listing_count,
      createdAt: r.created_at,
    })),
  });
});

managerRoutes.patch('/students/:id/lock', async (c) => {
  const actor = c.get('user')!;
  const targetId = c.req.param('id');

  const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; role: string }>();

  if (!target) {
    return c.json({ error: 'Không tìm thấy tài khoản sinh viên.' }, 404);
  }
  if (target.role !== 'student') {
    return c.json({ error: 'Manager không được phép tác động lên tài khoản Manager hoặc Admin.' }, 403);
  }

  const body = (await c.req.json().catch(() => null)) as { locked?: boolean; reason?: string } | null;
  if (!body || typeof body.locked !== 'boolean') {
    return c.json({ error: 'Dữ liệu khóa/mở khóa không hợp lệ.' }, 400);
  }

  const nowIso = new Date().toISOString();
  if (body.locked) {
    const reason = (body.reason || '').trim();
    if (reason.length < 5) {
      return c.json({ error: 'Khi khóa tài khoản sinh viên, vui lòng nhập lý do rõ ràng (ít nhất 5 ký tự).' }, 400);
    }
    await c.env.DB.prepare(
      `UPDATE users SET is_locked = 1, lock_reason = ?, locked_by = ?, locked_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(reason, actor.id, nowIso, nowIso, targetId)
      .run();
    // Thu hồi toàn bộ phiên hiện có của sinh viên
    await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
    return c.json({ ok: true, message: 'Đã khóa tài khoản sinh viên và thu hồi phiên đăng nhập.' });
  }

  await c.env.DB.prepare(
    `UPDATE users SET is_locked = 0, lock_reason = NULL, locked_by = NULL, locked_at = NULL, updated_at = ? WHERE id = ?`
  )
    .bind(nowIso, targetId)
    .run();
  return c.json({ ok: true, message: 'Đã mở khóa tài khoản sinh viên.' });
});

managerRoutes.post('/students/:id/reset-code', async (c) => {
  if (c.env.LEGACY_STUDENT_RESET_ENABLED !== 'true') {
    return c.json(
      {
        error:
          'Tính năng Manager cấp mã đặt lại mật khẩu cho sinh viên đã được tắt. Sinh viên tự khôi phục qua email trường @ued.udn.vn.',
      },
      403
    );
  }

  const actor = c.get('user')!;
  const targetId = c.req.param('id');
  const limited = await enforceRateRules(c, [
    {
      key: `limit:reset-issue:actor:${actor.id}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_ACTOR_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã cấp quá nhiều mã đặt lại trong 1 giờ. Vui lòng thử lại sau.',
    },
    {
      key: `limit:reset-issue:target:${targetId}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_TARGET_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Tài khoản này đã được cấp tối đa 5 mã đặt lại trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const target = await c.env.DB.prepare('SELECT id, role, email_verified FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; role: string; email_verified: number }>();

  if (!target) {
    return c.json({ error: 'Không tìm thấy tài khoản sinh viên.' }, 404);
  }
  if (target.role !== 'student') {
    return c.json({ error: 'Manager chỉ được thao tác với tài khoản sinh viên.' }, 403);
  }
  if (target.email_verified === 1) {
    return c.json(
      {
        error:
          'Sinh viên này đã xác nhận email trường, vui lòng hướng dẫn sử dụng "Quên mật khẩu" qua email @ued.udn.vn.',
      },
      403
    );
  }

  const issued = await issueResetCodeForUser(c.env.DB, c.env, targetId, actor.id);
  return c.json({
    code: issued.code,
    expiresAt: issued.expiresAt,
    message: 'Đã cấp mã đặt lại mật khẩu 6 chữ số cho tài khoản chuyển tiếp (hiệu lực 10 phút, dùng một lần).',
  });
});

managerRoutes.post('/students/:id/force-reset-password', async (c) => {
  if (c.env.LEGACY_STUDENT_RESET_ENABLED !== 'true') {
    return c.json(
      {
        error:
          'Tính năng đặt lại mật khẩu sinh viên bởi Manager đã được tắt. Sinh viên tự khôi phục qua email trường @ued.udn.vn.',
      },
      403
    );
  }

  const actor = c.get('user')!;
  const targetId = c.req.param('id');
  const limited = await enforceRateRules(c, [
    {
      key: `limit:reset-issue:actor:${actor.id}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_ACTOR_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã thực hiện quá nhiều thao tác đặt lại mật khẩu trong 1 giờ.',
    },
    {
      key: `limit:reset-issue:target:${targetId}`,
      limit: RATE_LIMIT_POLICIES.RESET_ISSUE_TARGET_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Tài khoản này đã được đặt lại tối đa 5 lần trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const target = await c.env.DB.prepare(
    'SELECT id, role, full_name, email_verified FROM users WHERE id = ?'
  )
    .bind(targetId)
    .first<{ id: string; role: string; full_name: string; email_verified: number }>();

  if (!target) {
    return c.json({ error: 'Không tìm thấy tài khoản sinh viên.' }, 404);
  }
  if (target.role !== 'student') {
    return c.json({ error: 'Manager chỉ được đặt lại mật khẩu cho tài khoản sinh viên.' }, 403);
  }
  if (target.email_verified === 1) {
    return c.json(
      {
        error:
          'Sinh viên này đã xác nhận email trường, vui lòng hướng dẫn sử dụng "Quên mật khẩu" qua email @ued.udn.vn.',
      },
      403
    );
  }

  const issued = await forceResetStudentPassword(c.env.DB, c.env, targetId, actor.id);
  return c.json({
    code: issued.code,
    expiresAt: issued.expiresAt,
    message: `Đã đặt lại mật khẩu của ${target.full_name}, đăng xuất mọi thiết bị và cấp mã 6 số mới.`,
  });
});
