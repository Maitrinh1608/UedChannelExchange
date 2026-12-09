import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PlusCircle, Search, SlidersHorizontal } from 'lucide-react';
import { api, type Category, type Listing, type ListingTypeConfig, type PickupAreaConfig } from '../../lib/api';
import { ListingCard } from '../../components/ListingCard';
import { useAuth, type AuthModalTab } from '../../context/AuthContext';

export function HomePage({ initialAuthTab }: { initialAuthTab?: AuthModalTab }) {
  const { user, openAuthModal } = useAuth();
  const [searchParams] = useSearchParams();
  const [listingTypes, setListingTypes] = useState<ListingTypeConfig[]>([
    { code: 'sell', displayName: 'Bán thanh lý', pricingRule: 'sell_price', sortOrder: 1, isActive: true },
    { code: 'giveaway', displayName: 'Tặng 0đ', pricingRule: 'free_zero', sortOrder: 2, isActive: true },
    { code: 'wanted', displayName: 'Tìm đồ', pricingRule: 'wanted_budget', sortOrder: 3, isActive: true },
  ]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pickupAreas, setPickupAreas] = useState<PickupAreaConfig[]>([]);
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
      .getConfig()
      .then((res) => {
        setListingTypes(res.listingTypes);
        setCategories(res.categories);
        setPickupAreas(res.pickupAreas);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (initialAuthTab && !user) {
      const redirectTo = searchParams.get('redirect') || undefined;
      openAuthModal({ tab: initialAuthTab, redirectTo });
    }
  }, [initialAuthTab, user, searchParams, openAuthModal]);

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
              {listingTypes.map((lt) => (
                <option key={lt.code} value={lt.code}>
                  {lt.displayName}
                  {!lt.isActive ? ' (đã tắt)' : ''}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Danh mục"
            >
              <option value="">Tất cả danh mục</option>
              {categories
                .filter((cat) => cat.isActive !== false)
                .map((cat) => (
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
              {pickupAreas
                .filter((a) => a.isActive)
                .map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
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
          <p style={{ margin: 0, fontWeight: 600 }}>
            {q || type || categoryId || area || minPrice || maxPrice
              ? 'Chưa có bài đăng phù hợp với bộ lọc hiện tại.'
              : 'Hiện chưa có bài đăng nào được công khai.'}
          </p>
          <p style={{ margin: '0.35rem 0 0.85rem', fontSize: '0.88rem' }}>
            {q || type || categoryId || area || minPrice || maxPrice
              ? 'Hãy thử từ khóa khác hoặc xóa bớt điều kiện lọc.'
              : 'Hãy trở thành sinh viên UED đầu tiên chia sẻ món đồ thanh lý, tặng 0đ hoặc tìm đồ.'}
          </p>
          {(!user || user.role === 'student') &&
            (user ? (
              <Link to="/post" className="btn btn-primary btn-sm">
                <PlusCircle size={15} />
                Đăng tin ngay
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={(e) =>
                  openAuthModal({ tab: 'login', redirectTo: '/post', triggerEl: e.currentTarget })
                }
              >
                <PlusCircle size={15} />
                Đăng tin ngay
              </button>
            ))}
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
