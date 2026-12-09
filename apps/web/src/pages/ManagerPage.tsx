import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  ClipboardCheck,
  Copy,
  Flag,
  KeyRound,
  Lock,
  Search,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { api, type Listing, type ReportItem, type StudentAccount } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  formatDateTime,
  formatVnd,
  getListingTypeLabel,
  getModerationLabel,
  getReportStatusLabel,
  inferPricingRule,
} from '../lib/format';
import { ManagementShell, type SidebarNavItem } from '../components/ManagementShell';

export type ManagerSection = 'listings' | 'students' | 'reports';

const MANAGER_NAV_ITEMS: SidebarNavItem[] = [
  { to: '/manager/listings', label: 'Duyệt bài đăng', icon: <ClipboardCheck size={17} /> },
  { to: '/manager/students', label: 'Sinh viên', icon: <Users size={17} /> },
  { to: '/manager/reports', label: 'Báo cáo & minh chứng', icon: <Flag size={17} /> },
];

export function ManagerPage({ section }: { section: ManagerSection }) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [listingFilter, setListingFilter] = useState('pending');
  const [reportFilter, setReportFilter] = useState('all');

  const studentQuery = searchParams.get('q') || '';
  const studentFilter = searchParams.get('status') || 'all';
  const studentClass = searchParams.get('className') || 'all';
  const studentMajor = searchParams.get('majorName') || 'all';
  const studentFrom = searchParams.get('from') || '';
  const studentTo = searchParams.get('to') || '';
  const studentSort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const studentPage = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [draftQuery, setDraftQuery] = useState(studentQuery);
  useEffect(() => {
    setDraftQuery(studentQuery);
  }, [studentQuery]);

  function updateStudentParams(patch: Record<string, string | number | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || v === 'all' || (k === 'sort' && v === 'newest') || (k === 'page' && Number(v) <= 1)) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    }
    setSearchParams(next, { replace: true });
  }

  const [listings, setListings] = useState<Listing[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [studentStats, setStudentStats] = useState({ total: 0, active: 0, locked: 0 });
  const [studentFacets, setStudentFacets] = useState<{ classes: string[]; majors: string[] }>({
    classes: [],
    majors: [],
  });
  const [studentPagination, setStudentPagination] = useState({
    page: 1,
    pageSize: 10,
    filteredTotal: 0,
    totalPages: 1,
  });
  const [lockReasons, setLockReasons] = useState<Record<string, string>>({});
  const [issuedResetCodes, setIssuedResetCodes] = useState<Record<string, { code: string; expiresAt: string }>>({});
  const [copiedResetId, setCopiedResetId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [reportEdits, setReportEdits] = useState<
    Record<string, { status: 'pending' | 'in_progress' | 'resolved'; note: string }>
  >({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'listings') {
        const res = await api.managerGetListings(listingFilter);
        setListings(res.listings);
      } else if (section === 'reports') {
        const res = await api.managerGetReports(reportFilter);
        setReports(res.reports);
        const initial: Record<
          string,
          { status: 'pending' | 'in_progress' | 'resolved'; note: string }
        > = {};
        for (const r of res.reports) {
          initial[r.id] = { status: r.status, note: r.resolutionNote || '' };
        }
        setReportEdits(initial);
      } else {
        const res = await api.managerGetStudents({
          q: studentQuery,
          status: studentFilter,
          className: studentClass,
          majorName: studentMajor,
          from: studentFrom,
          to: studentTo,
          sort: studentSort,
          page: studentPage,
          pageSize: 10,
        });
        setStudents(res.students);
        setStudentStats(res.stats);
        setStudentFacets(res.facets);
        setStudentPagination(res.pagination);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản lý.');
    } finally {
      setLoading(false);
    }
  }, [
    section,
    listingFilter,
    reportFilter,
    studentQuery,
    studentFilter,
    studentClass,
    studentMajor,
    studentFrom,
    studentTo,
    studentSort,
    studentPage,
  ]);

  useEffect(() => {
    setNotice(null);
    setError(null);
    if (user?.role === 'manager') {
      void loadData();
    }
  }, [user, loadData]);

  async function handleReview(id: string, decision: 'approved' | 'rejected') {
    setError(null);
    setNotice(null);
    const reason = rejectReasons[id]?.trim() || '';
    if (decision === 'rejected' && reason.length < 5) {
      setError('Vui lòng nhập lý do từ chối rõ ràng (ít nhất 5 ký tự) trước khi bấm Từ chối.');
      return;
    }
    try {
      const res = await api.managerReviewListing(id, decision, reason);
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác duyệt bài thất bại.');
    }
  }

  async function handleSaveReport(id: string) {
    setError(null);
    setNotice(null);
    const edit = reportEdits[id];
    if (!edit) return;
    try {
      const res = await api.managerUpdateReport(id, edit.status, edit.note);
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật báo cáo thất bại.');
    }
  }

  async function handleToggleStudentLock(student: StudentAccount) {
    setError(null);
    setNotice(null);
    const nextLocked = !student.isLocked;
    const reason = (lockReasons[student.id] || '').trim();
    if (nextLocked && reason.length < 5) {
      setError('Khi khóa tài khoản sinh viên, vui lòng nhập lý do rõ ràng (ít nhất 5 ký tự).');
      return;
    }
    try {
      const res = await api.managerLockStudent(student.id, nextLocked, reason || undefined);
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật trạng thái tài khoản thất bại.');
    }
  }

  async function handleIssueStudentResetCode(studentId: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.managerIssueStudentResetCode(studentId);
      setIssuedResetCodes((prev) => ({
        ...prev,
        [studentId]: { code: res.code, expiresAt: res.expiresAt },
      }));
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cấp mã đặt lại mật khẩu.');
    }
  }

  const sectionHeading =
    section === 'listings'
      ? 'Duyệt bài đăng'
      : section === 'students'
        ? 'Quản lý Sinh viên'
        : 'Báo cáo & minh chứng';

  return (
    <ManagementShell
      requiredRole="manager"
      portalTitle="Khu vực Quản lý"
      navItems={MANAGER_NAV_ITEMS}
    >
      <h1 className="page-heading">{sectionHeading}</h1>
      <p className="page-sub">
        Duyệt bài đăng sinh viên trước khi công khai, quản lý tài khoản sinh viên và xử lý báo cáo.
      </p>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {section === 'students' ? (
        <div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Tổng sinh viên</div>
              <div className="kpi-value">{studentStats.total}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Đang hoạt động</div>
              <div className="kpi-value">{studentStats.active}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Bị khóa</div>
              <div className="kpi-value">{studentStats.locked}</div>
            </div>
          </div>

          <form
            className="search-panel"
            onSubmit={(e) => {
              e.preventDefault();
              updateStudentParams({ q: draftQuery.trim(), page: 1 });
            }}
          >
            <div className="search-row">
              <input
                type="search"
                className="input"
                placeholder="Tìm theo họ tên (có/không dấu) hoặc mã sinh viên..."
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                aria-label="Tìm theo họ tên hoặc mã sinh viên"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Search size={15} />
                Tìm
              </button>
              {(studentQuery ||
                studentFilter !== 'all' ||
                studentClass !== 'all' ||
                studentMajor !== 'all' ||
                studentFrom ||
                studentTo ||
                studentSort !== 'newest') && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setDraftQuery('');
                    setSearchParams(new URLSearchParams(), { replace: true });
                  }}
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>

            <div className="filter-grid">
              <select
                className="select"
                value={studentFilter}
                onChange={(e) => updateStudentParams({ status: e.target.value, page: 1 })}
                aria-label="Lọc theo trạng thái"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="locked">Đang bị khóa</option>
              </select>

              <select
                className="select"
                value={studentClass}
                onChange={(e) => updateStudentParams({ className: e.target.value, page: 1 })}
                aria-label="Lọc theo lớp"
              >
                <option value="all">Tất cả lớp</option>
                <option value="__unset__">Chưa cập nhật</option>
                {studentFacets.classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                className="select"
                value={studentMajor}
                onChange={(e) => updateStudentParams({ majorName: e.target.value, page: 1 })}
                aria-label="Lọc theo ngành/khoa"
              >
                <option value="all">Tất cả ngành/khoa</option>
                <option value="__unset__">Chưa cập nhật</option>
                {studentFacets.majors.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <input
                type="date"
                className="input"
                value={studentFrom}
                onChange={(e) => updateStudentParams({ from: e.target.value, page: 1 })}
                aria-label="Đăng ký từ ngày"
                title="Đăng ký từ ngày"
              />

              <input
                type="date"
                className="input"
                value={studentTo}
                onChange={(e) => updateStudentParams({ to: e.target.value, page: 1 })}
                aria-label="Đăng ký đến ngày"
                title="Đăng ký đến ngày"
              />
            </div>

            <div className="row-between" style={{ marginTop: '0.65rem' }}>
              <div className="form-hint">
                Kết quả sau khi lọc: <strong>{studentPagination.filteredTotal}</strong> /{' '}
                <strong>{studentStats.total}</strong> sinh viên
              </div>
              <div className="row">
                <label className="form-hint" htmlFor="mgr-stu-sort">
                  Sắp xếp:
                </label>
                <select
                  id="mgr-stu-sort"
                  className="select"
                  style={{ width: 'auto', padding: '0.35rem 0.6rem' }}
                  value={studentSort}
                  onChange={(e) => updateStudentParams({ sort: e.target.value, page: 1 })}
                >
                  <option value="newest">Mới nhất</option>
                  <option value="oldest">Cũ nhất</option>
                </select>
              </div>
            </div>
          </form>

          {loading ? (
            <div className="empty-state">Đang tải danh sách sinh viên...</div>
          ) : students.length === 0 ? (
            <div className="empty-state">Không tìm thấy tài khoản sinh viên phù hợp với bộ lọc hiện tại.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {students.map((st) => (
                <div key={st.id} className="card">
                  <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                    <div>
                      <strong>{st.fullName}</strong>{' '}
                      <span className="form-hint">• MSV: {st.studentId}</span>
                    </div>
                    <span className={`badge ${st.isLocked ? 'badge-rejected' : 'badge-approved'}`}>
                      {st.isLocked ? 'Đang bị khóa' : 'Đang hoạt động'}
                    </span>
                  </div>

                  <div className="form-hint" style={{ marginBottom: '0.5rem' }}>
                    {st.className ? `Lớp: ${st.className} • ` : ''}
                    {st.majorName ? `Ngành: ${st.majorName} • ` : ''}
                    {st.phone ? `SĐT: ${st.phone}${st.hasZalo ? ' (Zalo)' : ''} • ` : ''}
                    {st.email ? `Email: ${st.email} • ` : ''}
                    Số bài đăng: {st.listingCount} • Đăng ký: {formatDateTime(st.createdAt)}
                  </div>

                  {st.isLocked && (
                    <div className="alert alert-error" style={{ marginBottom: '0.6rem' }}>
                      <strong>Lý do khóa:</strong> {st.lockReason || 'Không ghi rõ'}
                      {st.lockedByName ? ` • Người thực hiện: ${st.lockedByName}` : ''}
                      {st.lockedAt ? ` • Lúc: ${formatDateTime(st.lockedAt)}` : ''}
                    </div>
                  )}

                  <div className="card-cream">
                    {!st.isLocked && (
                      <div className="form-group" style={{ marginBottom: '0.55rem' }}>
                        <label className="form-label" htmlFor={`lock-reason-${st.id}`}>
                          Lý do khóa tài khoản (bắt buộc khi khóa)
                        </label>
                        <input
                          id={`lock-reason-${st.id}`}
                          type="text"
                          className="input"
                          placeholder="Ví dụ: Đăng nội dung vi phạm quy định nhiều lần..."
                          value={lockReasons[st.id] || ''}
                          onChange={(e) =>
                            setLockReasons((prev) => ({ ...prev, [st.id]: e.target.value }))
                          }
                        />
                      </div>
                    )}
                    <div className="row">
                      <button
                        type="button"
                        className={`btn btn-sm ${st.isLocked ? 'btn-primary' : 'btn-danger'}`}
                        onClick={() => handleToggleStudentLock(st)}
                      >
                        {st.isLocked ? (
                          <>
                            <Unlock size={14} /> Mở khóa tài khoản
                          </>
                        ) : (
                          <>
                            <Lock size={14} /> Khóa tài khoản & Thu hồi phiên
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleIssueStudentResetCode(st.id)}
                      >
                        <KeyRound size={14} /> Cấp mã đặt lại mật khẩu
                      </button>
                    </div>

                    {issuedResetCodes[st.id] && (
                      <div className="alert alert-info" style={{ marginTop: '0.65rem', marginBottom: 0 }}>
                        <div>
                          <strong>Mã 6 số đặt lại mật khẩu</strong> (hiệu lực đến{' '}
                          {formatDateTime(issuedResetCodes[st.id].expiresAt)}, dùng 1 lần):
                        </div>
                        <div className="code-copy-box">
                          <strong style={{ fontSize: '1.15rem', letterSpacing: '0.15em' }}>
                            {issuedResetCodes[st.id].code}
                          </strong>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={async () => {
                              await navigator.clipboard
                                .writeText(issuedResetCodes[st.id].code)
                                .catch(() => undefined);
                              setCopiedResetId(st.id);
                              window.setTimeout(() => setCopiedResetId(null), 2000);
                            }}
                          >
                            {copiedResetId === st.id ? (
                              <>
                                <Check size={14} /> Đã sao chép
                              </>
                            ) : (
                              <>
                                <Copy size={14} /> Sao chép
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {studentPagination.totalPages > 1 && (
                <div className="row-between card-cream" style={{ padding: '0.65rem 0.9rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={studentPagination.page <= 1}
                    onClick={() => updateStudentParams({ page: studentPagination.page - 1 })}
                  >
                    Trang trước
                  </button>
                  <span className="form-hint">
                    Trang <strong>{studentPagination.page}</strong> /{' '}
                    <strong>{studentPagination.totalPages}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={studentPagination.page >= studentPagination.totalPages}
                    onClick={() => updateStudentParams({ page: studentPagination.page + 1 })}
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : section === 'listings' ? (
        <div>
          <div className="row" style={{ marginBottom: '0.85rem' }}>
            {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${listingFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setListingFilter(st)}
              >
                {st === 'pending'
                  ? 'Chờ duyệt'
                  : st === 'approved'
                    ? 'Đã duyệt'
                    : st === 'rejected'
                      ? 'Đã từ chối'
                      : 'Tất cả'}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="empty-state">Đang tải danh sách bài đăng...</div>
          ) : listings.length === 0 ? (
            <div className="empty-state">Không có bài đăng nào trong mục này.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {listings.map((item) => {
                const rule = inferPricingRule(item.type, item.pricingRule);
                return (
                <div key={item.id} className="card">
                  <div className="row-between" style={{ marginBottom: '0.5rem' }}>
                    <div className="row">
                      <span className={`badge badge-${rule === 'free_zero' ? 'giveaway' : rule === 'wanted_budget' ? 'wanted' : 'sell'}`}>
                        {getListingTypeLabel(item.type, item.typeName)}
                      </span>
                      <span className={`badge badge-${item.moderationStatus}`}>
                        {getModerationLabel(item.moderationStatus)}
                      </span>
                    </div>
                    <span className="form-hint">{formatDateTime(item.updatedAt)}</span>
                  </div>

                  <h3 style={{ margin: '0 0 0.3rem' }}>
                    <Link to={`/listings/${item.id}`}>{item.title}</Link>
                  </h3>
                  <div className="form-hint" style={{ marginBottom: '0.5rem' }}>
                    Người đăng: <strong>{item.authorName}</strong> • Danh mục: {item.categoryName} •
                    Khu vực: {item.pickupArea} •{' '}
                    {rule === 'sell_price'
                      ? formatVnd(item.price)
                      : rule === 'free_zero'
                        ? '0đ'
                        : item.budget
                          ? `Ngân sách ${formatVnd(item.budget)}`
                          : 'Tìm đồ'}
                  </div>

                  <p style={{ margin: '0 0 0.7rem', whiteSpace: 'pre-wrap' }}>{item.description}</p>

                  {item.images.length > 0 && (
                    <div className="row" style={{ marginBottom: '0.75rem' }}>
                      {item.images.map((img) => (
                        <a key={img.id} href={img.url} target="_blank" rel="noreferrer">
                          <img
                            src={img.url}
                            alt={img.fileName}
                            style={{
                              width: 110,
                              height: 84,
                              objectFit: 'cover',
                              borderRadius: 8,
                              border: '1px solid #ede5d4',
                            }}
                          />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="card-cream">
                    <div className="form-group" style={{ marginBottom: '0.6rem' }}>
                      <label className="form-label" htmlFor={`reject-${item.id}`}>
                        Lý do từ chối (bắt buộc nếu từ chối)
                      </label>
                      <input
                        id={`reject-${item.id}`}
                        type="text"
                        className="input"
                        placeholder="Ví dụ: Ảnh mờ chưa rõ tình trạng món đồ, vui lòng chụp lại..."
                        value={rejectReasons[item.id] ?? item.rejectionReason ?? ''}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                      />
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleReview(item.id, 'approved')}
                      >
                        <Check size={15} />
                        Duyệt công khai
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleReview(item.id, 'rejected')}
                      >
                        <X size={15} />
                        Từ chối bài
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="row" style={{ marginBottom: '0.85rem' }}>
            {(['all', 'pending', 'in_progress', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${reportFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReportFilter(st)}
              >
                {st === 'all' ? 'Tất cả' : getReportStatusLabel(st)}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="empty-state">Đang tải danh sách báo cáo...</div>
          ) : reports.length === 0 ? (
            <div className="empty-state">Chưa có báo cáo nào.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {reports.map((rep) => {
                const edit = reportEdits[rep.id] || {
                  status: rep.status,
                  note: rep.resolutionNote || '',
                };
                return (
                  <div key={rep.id} className="card">
                    <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                      <div>
                        <strong>{rep.issueType}</strong>
                        <span className="form-hint"> • Người gửi: {rep.reporterName}</span>
                      </div>
                      <span className="badge badge-pending">{getReportStatusLabel(rep.status)}</span>
                    </div>

                    {rep.listingId && (
                      <div className="form-hint" style={{ marginBottom: '0.4rem' }}>
                        Bài đăng:{' '}
                        <Link to={`/listings/${rep.listingId}`}>
                          {rep.listingTitle || rep.listingId}
                        </Link>
                      </div>
                    )}

                    <p style={{ margin: '0.35rem 0 0.65rem', whiteSpace: 'pre-wrap' }}>
                      {rep.description}
                    </p>

                    {rep.evidence.length > 0 && (
                      <div style={{ marginBottom: '0.75rem' }}>
                        <div className="form-hint" style={{ fontWeight: 600, marginBottom: '0.35rem' }}>
                          Tệp minh chứng riêng tư ({rep.evidence.length}):
                        </div>
                        <div className="row">
                          {rep.evidence.map((ev) =>
                            ev.mimeType.startsWith('video/') ? (
                              <video
                                key={ev.id}
                                src={ev.url}
                                controls
                                style={{ maxWidth: 280, maxHeight: 200, borderRadius: 8 }}
                              />
                            ) : (
                              <a key={ev.id} href={ev.url} target="_blank" rel="noreferrer">
                                <img
                                  src={ev.url}
                                  alt={ev.fileName}
                                  style={{
                                    width: 130,
                                    height: 96,
                                    objectFit: 'cover',
                                    borderRadius: 8,
                                    border: '1px solid #ede5d4',
                                  }}
                                />
                              </a>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    <div className="card-cream">
                      <div className="form-group">
                        <label className="form-label" htmlFor={`rep-status-${rep.id}`}>
                          Trạng thái xử lý
                        </label>
                        <select
                          id={`rep-status-${rep.id}`}
                          className="select"
                          value={edit.status}
                          onChange={(e) =>
                            setReportEdits((prev) => ({
                              ...prev,
                              [rep.id]: {
                                ...edit,
                                status: e.target.value as 'pending' | 'in_progress' | 'resolved',
                              },
                            }))
                          }
                        >
                          <option value="pending">Chờ xử lý</option>
                          <option value="in_progress">Đang xử lý</option>
                          <option value="resolved">Đã xử lý</option>
                        </select>
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor={`rep-note-${rep.id}`}>
                          Nội dung kết quả xử lý (người gửi sẽ đọc được)
                        </label>
                        <textarea
                          id={`rep-note-${rep.id}`}
                          className="textarea"
                          style={{ minHeight: 70 }}
                          placeholder="Ghi rõ hướng xử lý hoặc kết luận..."
                          value={edit.note}
                          onChange={(e) =>
                            setReportEdits((prev) => ({
                              ...prev,
                              [rep.id]: { ...edit, note: e.target.value },
                            }))
                          }
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveReport(rep.id)}
                      >
                        Lưu kết quả xử lý
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </ManagementShell>
  );
}
