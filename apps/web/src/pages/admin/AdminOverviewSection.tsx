import { useCallback, useEffect, useState } from 'react';
import { api, type AdminOverviewData } from '../../lib/api';

export function AdminOverviewSection() {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [rangeMode, setRangeMode] = useState<'7d' | '30d' | 'custom'>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetOverview({
        range: rangeMode,
        from: rangeMode === 'custom' ? customFrom : undefined,
        to: rangeMode === 'custom' ? customTo : undefined,
      });
      setOverview(res);
      if (!customFrom && !customTo) {
        setCustomFrom(res.range.from);
        setCustomTo(res.range.to);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu tổng quan.');
    } finally {
      setLoading(false);
    }
  }, [rangeMode, customFrom, customTo]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (loading && !overview) {
    return <div className="empty-state">Đang tải dữ liệu...</div>;
  }

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}

      {overview && (
        <>
          <div className="form-hint" style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
            Tổng hiện tại trên hệ thống
          </div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Sinh viên</div>
              <div className="kpi-value">{overview.students.total}</div>
              <div className="kpi-sub">
                Hoạt động: <strong>{overview.students.active}</strong> • Bị khóa:{' '}
                <strong>{overview.students.locked}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tài khoản Manager</div>
              <div className="kpi-value">{overview.managers.total}</div>
              <div className="kpi-sub">
                Hoạt động: <strong>{overview.managers.active}</strong> • Bị khóa:{' '}
                <strong>{overview.managers.locked}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Bài đăng</div>
              <div className="kpi-value">{overview.listings.total}</div>
              <div className="kpi-sub">
                Chờ duyệt: <strong>{overview.listings.pending}</strong> • Đã công khai:{' '}
                <strong>{overview.listings.approved}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Báo cáo chưa xử lý</div>
              <div className="kpi-value">{overview.reports.unresolved}</div>
              <div className="kpi-sub">
                Chờ xử lý: <strong>{overview.reports.pending}</strong> • Đang xử lý:{' '}
                <strong>{overview.reports.inProgress}</strong>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="row-between" style={{ marginBottom: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#123a6d' }}>
                  Phát sinh trong khoảng chọn ({overview.range.from} → {overview.range.to})
                </h2>
                <div className="form-hint" style={{ marginTop: 2 }}>
                  Bài đăng mới: <strong>{overview.periodTotals.newListings}</strong> • Sinh viên
                  đăng ký mới: <strong>{overview.periodTotals.newStudents}</strong>
                </div>
              </div>

              <div className="row">
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === '7d' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('7d')}
                >
                  7 ngày
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === '30d' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('30d')}
                >
                  30 ngày
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === 'custom' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('custom')}
                >
                  Tùy chọn ngày
                </button>
              </div>
            </div>

            {rangeMode === 'custom' && (
              <div className="row card-cream" style={{ marginBottom: '0.85rem', alignItems: 'flex-end' }}>
                <div>
                  <label className="form-label">Từ ngày</label>
                  <input
                    type="date"
                    className="input"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Đến ngày</label>
                  <input
                    type="date"
                    className="input"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadOverview()}>
                  Áp dụng
                </button>
              </div>
            )}

            <div className="row" style={{ gap: '1rem', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
              <span className="row" style={{ gap: '0.35rem' }}>
                <span style={{ width: 12, height: 12, background: '#1b4f91', borderRadius: 3, display: 'inline-block' }} />
                Bài đăng mới
              </span>
              <span className="row" style={{ gap: '0.35rem' }}>
                <span style={{ width: 12, height: 12, background: '#d97706', borderRadius: 3, display: 'inline-block' }} />
                Sinh viên đăng ký mới
              </span>
            </div>

            {overview.periodTotals.newListings === 0 && overview.periodTotals.newStudents === 0 ? (
              <div className="empty-state" style={{ marginTop: '0.6rem' }}>
                Chưa có bài đăng hoặc sinh viên đăng ký mới trong khoảng thời gian đã chọn (0).
              </div>
            ) : (
              <div className="chart-scroll">
                <div className="chart-bars">
                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...overview.series.map((s) => Math.max(s.newListings, s.newStudents))
                    );
                    return overview.series.map((pt) => {
                      const hListings = Math.max(2, Math.round((pt.newListings / maxVal) * 124));
                      const hStudents = Math.max(2, Math.round((pt.newStudents / maxVal) * 124));
                      return (
                        <div
                          key={pt.date}
                          className="chart-day"
                          title={`${pt.date}: ${pt.newListings} bài mới, ${pt.newStudents} sinh viên mới`}
                        >
                          <div className="chart-pair">
                            <div className="chart-bar listings" style={{ height: pt.newListings ? hListings : 2 }} />
                            <div className="chart-bar students" style={{ height: pt.newStudents ? hStudents : 2 }} />
                          </div>
                          <span className="chart-day-label">{pt.date.slice(5)}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
