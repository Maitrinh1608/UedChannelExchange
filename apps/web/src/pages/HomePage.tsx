import React, { useCallback, useEffect, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { api, type Category, type Listing } from '../lib/api';
import { PICKUP_AREAS } from '../lib/constants';
import { ListingCard } from '../components/ListingCard';

export function HomePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [area, setArea] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  const fetchListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getListings({
        q,
        type,
        categoryId,
        area,
        minPrice,
        maxPrice,
      });
      setListings(res.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách bài đăng.');
    } finally {
      setLoading(false);
    }
  }, [q, type, categoryId, area, minPrice, maxPrice]);

  useEffect(() => {
    api
      .getCategories()
      .then((res) => setCategories(res.categories))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void fetchListings();
  }, [fetchListings]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchListings();
  }

  function handleResetFilters() {
    setQ('');
    setType('');
    setCategoryId('');
    setArea('');
    setMinPrice('');
    setMaxPrice('');
  }

  return (
    <div>
      <section className="search-panel" aria-label="Tìm kiếm và lọc đồ dùng">
        <div className="row-between" style={{ marginBottom: '0.6rem' }}>
          <div>
            <h1 className="page-heading" style={{ fontSize: '1.22rem', marginBottom: 2 }}>
              UedChannelExchange – Đồ dùng sinh viên UED
            </h1>
            <p className="page-sub" style={{ marginBottom: 0, fontSize: '0.86rem' }}>
              Kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt quanh khu vực Trường ĐH Sư phạm – ĐH Đà Nẵng.
            </p>
          </div>
          {(q || type || categoryId || area || minPrice || maxPrice) && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>

        <form onSubmit={handleSearchSubmit}>
          <div className="search-row">
            <input
              type="search"
              className="input"
              placeholder="Tìm quạt, bàn học, giáo trình, xe đạp..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Từ khóa tìm kiếm"
            />
            <button type="submit" className="btn btn-primary">
              <Search size={16} />
              <span>Tìm</span>
            </button>
          </div>

          <div className="filter-grid">
            <select
              className="select"
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="Loại bài đăng"
            >
              <option value="">Tất cả loại bài</option>
              <option value="sell">Bán thanh lý</option>
              <option value="giveaway">Tặng 0đ</option>
              <option value="wanted">Tìm đồ</option>
            </select>

            <select
              className="select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Danh mục"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              aria-label="Khu vực giao nhận"
            >
              <option value="">Tất cả khu vực</option>
              {PICKUP_AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <input
              type="number"
              className="input"
              min={0}
              step={10000}
              placeholder="Giá từ (đ)"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              aria-label="Giá tối thiểu"
            />

            <input
              type="number"
              className="input"
              min={0}
              step={10000}
              placeholder="Giá đến (đ)"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              aria-label="Giá tối đa"
            />
          </div>
        </form>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty-state">Đang tải danh sách đồ dùng...</div>
      ) : listings.length === 0 ? (
        <div className="empty-state">
          <SlidersHorizontal size={28} style={{ margin: '0 auto 0.5rem', opacity: 0.6 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Chưa có bài đăng phù hợp với bộ lọc hiện tại.</p>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
            Hãy thử từ khóa khác hoặc xóa bớt điều kiện lọc.
          </p>
        </div>
      ) : (
        <div className="listing-grid">
          {listings.map((item) => (
            <ListingCard key={item.id} listing={item} />
          ))}
        </div>
      )}
    </div>
  );
}
