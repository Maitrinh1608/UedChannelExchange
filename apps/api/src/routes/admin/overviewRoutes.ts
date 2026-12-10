import type { Hono } from 'hono';
import type { AppContextEnv } from '../../types';

function formatDateYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function registerOverviewRoutes(adminRoutes: Hono<AppContextEnv>) {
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
    } else if (
      rangeParam === 'custom' &&
      /^\d{4}-\d{2}-\d{2}$/.test(fromParam) &&
      /^\d{4}-\d{2}-\d{2}$/.test(toParam)
    ) {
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
}
