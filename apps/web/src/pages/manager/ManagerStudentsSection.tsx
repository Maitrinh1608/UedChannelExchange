import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Unlock } from 'lucide-react';
import { api, type StudentAccount } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { ManagerStudentFilters } from './ManagerStudentFilters';

export function ManagerStudentsSection() {
  const [searchParams, setSearchParams] = useSearchParams();

  const studentQuery = searchParams.get('q') || '';
  const studentFilter = searchParams.get('status') || 'all';
  const studentClass = searchParams.get('className') || 'all';
  const studentMajor = searchParams.get('majorName') || 'all';
  const studentFrom = searchParams.get('from') || '';
  const studentTo = searchParams.get('to') || '';
  const studentSort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const studentPage = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function updateStudentParams(patch: Record<string, string | number | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (
        v === null ||
        v === '' ||
        v === 'all' ||
        (k === 'sort' && v === 'newest') ||
        (k === 'page' && Number(v) <= 1)
      ) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    }
    setSearchParams(next, { replace: true });
  }

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách sinh viên.');
    } finally {
      setLoading(false);
    }
  }, [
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
    void loadStudents();
  }, [loadStudents]);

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
      await loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật trạng thái tài khoản thất bại.');
    }
  }

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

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

      <ManagerStudentFilters
        studentQuery={studentQuery}
        studentFilter={studentFilter}
        studentClass={studentClass}
        studentMajor={studentMajor}
        studentFrom={studentFrom}
        studentTo={studentTo}
        studentSort={studentSort}
        stats={studentStats}
        facets={studentFacets}
        filteredTotal={studentPagination.filteredTotal}
        onUpdateParams={updateStudentParams}
        onResetFilters={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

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
                </div>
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
  );
}
