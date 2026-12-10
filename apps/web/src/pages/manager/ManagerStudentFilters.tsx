import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';

interface ManagerStudentFiltersProps {
  studentQuery: string;
  studentFilter: string;
  studentClass: string;
  studentMajor: string;
  studentFrom: string;
  studentTo: string;
  studentSort: 'newest' | 'oldest';
  stats: { total: number; active: number; locked: number };
  facets: { classes: string[]; majors: string[] };
  filteredTotal: number;
  onUpdateParams: (patch: Record<string, string | number | null>) => void;
  onResetFilters: () => void;
}

export function ManagerStudentFilters({
  studentQuery,
  studentFilter,
  studentClass,
  studentMajor,
  studentFrom,
  studentTo,
  studentSort,
  stats,
  facets,
  filteredTotal,
  onUpdateParams,
  onResetFilters,
}: ManagerStudentFiltersProps) {
  const [draftQuery, setDraftQuery] = useState(studentQuery);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(
    Boolean(
      studentClass !== 'all' ||
        studentMajor !== 'all' ||
        studentFrom ||
        studentTo ||
        studentSort !== 'newest'
    )
  );

  useEffect(() => {
    setDraftQuery(studentQuery);
  }, [studentQuery]);

  const activeAdvancedCount =
    (studentClass !== 'all' ? 1 : 0) +
    (studentMajor !== 'all' ? 1 : 0) +
    (studentFrom ? 1 : 0) +
    (studentTo ? 1 : 0) +
    (studentSort !== 'newest' ? 1 : 0);

  const hasAnyFilter = Boolean(
    studentQuery ||
      studentFilter !== 'all' ||
      studentClass !== 'all' ||
      studentMajor !== 'all' ||
      studentFrom ||
      studentTo ||
      studentSort !== 'newest'
  );

  return (
    <form
      className="search-panel"
      onSubmit={(e) => {
        e.preventDefault();
        onUpdateParams({ q: draftQuery.trim(), page: 1 });
      }}
    >
      <div className="row" style={{ marginBottom: '0.6rem', gap: '0.45rem' }}>
        {[
          { key: 'all', label: `Tất cả (${stats.total})` },
          { key: 'active', label: `Đang hoạt động (${stats.active})` },
          { key: 'locked', label: `Bị khóa (${stats.locked})` },
        ].map((pill) => (
          <button
            key={pill.key}
            type="button"
            className={`btn btn-sm ${studentFilter === pill.key ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => onUpdateParams({ status: pill.key, page: 1 })}
          >
            {pill.label}
          </button>
        ))}
      </div>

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
        <button
          type="button"
          className={`btn btn-sm ${showAdvancedFilters || activeAdvancedCount > 0 ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setShowAdvancedFilters((v) => !v)}
        >
          <SlidersHorizontal size={14} />
          Bộ lọc {activeAdvancedCount > 0 ? `(${activeAdvancedCount})` : ''}
        </button>
        {hasAnyFilter && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setDraftQuery('');
              onResetFilters();
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {showAdvancedFilters && (
        <div className="filter-grid" style={{ marginTop: '0.65rem' }}>
          <select
            className="select"
            value={studentClass}
            onChange={(e) => onUpdateParams({ className: e.target.value, page: 1 })}
            aria-label="Lọc theo lớp"
          >
            <option value="all">Tất cả lớp</option>
            <option value="__unset__">Chưa cập nhật</option>
            {facets.classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={studentMajor}
            onChange={(e) => onUpdateParams({ majorName: e.target.value, page: 1 })}
            aria-label="Lọc theo ngành/khoa"
          >
            <option value="all">Tất cả ngành/khoa</option>
            <option value="__unset__">Chưa cập nhật</option>
            {facets.majors.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="date"
            className="input"
            value={studentFrom}
            onChange={(e) => onUpdateParams({ from: e.target.value, page: 1 })}
            aria-label="Đăng ký từ ngày"
            title="Đăng ký từ ngày"
          />

          <input
            type="date"
            className="input"
            value={studentTo}
            onChange={(e) => onUpdateParams({ to: e.target.value, page: 1 })}
            aria-label="Đăng ký đến ngày"
            title="Đăng ký đến ngày"
          />
        </div>
      )}

      <div className="row-between" style={{ marginTop: '0.65rem' }}>
        <div className="form-hint">
          Kết quả sau khi lọc: <strong>{filteredTotal}</strong> / <strong>{stats.total}</strong> sinh
          viên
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
            onChange={(e) => onUpdateParams({ sort: e.target.value, page: 1 })}
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
          </select>
        </div>
      </div>
    </form>
  );
}
