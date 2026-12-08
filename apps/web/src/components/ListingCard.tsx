import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Tag, User as UserIcon } from 'lucide-react';
import type { Listing } from '../lib/api';
import {
  formatVnd,
  getFulfillmentLabel,
  getListingTypeLabel,
  inferPricingRule,
} from '../lib/format';

export function ListingCard({ listing }: { listing: Listing }) {
  const thumb = listing.images[0]?.url;
  const [imgFailed, setImgFailed] = useState(false);
  const rule = inferPricingRule(listing.type, listing.pricingRule);

  return (
    <Link to={`/listings/${listing.id}`} className="listing-card">
      <div className="listing-thumb">
        {thumb && !imgFailed ? (
          <img
            src={thumb}
            alt={listing.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontWeight: 700, color: '#123a6d', marginBottom: 4 }}>
              {rule === 'wanted_budget' ? 'Tin tìm đồ' : 'Chưa có ảnh hiển thị'}
            </div>
            <div style={{ fontSize: '0.8rem' }}>{listing.categoryName}</div>
          </div>
        )}
      </div>

      <div className="listing-body">
        <div className="row" style={{ gap: '0.35rem' }}>
          <span className={`badge badge-${rule === 'free_zero' ? 'giveaway' : rule === 'wanted_budget' ? 'wanted' : 'sell'}`}>
            {getListingTypeLabel(listing.type, listing.typeName)}
          </span>
          <span className={`badge badge-${listing.fulfillmentStatus}`}>
            {getFulfillmentLabel(listing.fulfillmentStatus, listing.type, rule)}
          </span>
        </div>

        <h3 className="listing-title">{listing.title}</h3>

        <div className="listing-price">
          {rule === 'free_zero'
            ? '0đ (Tặng miễn phí)'
            : rule === 'sell_price'
              ? formatVnd(listing.price)
              : listing.budget
                ? `Ngân sách: ${formatVnd(listing.budget)}`
                : 'Tìm đồ (Ngân sách linh hoạt)'}
        </div>

        <div className="listing-meta">
          <span className="row" style={{ gap: '0.2rem' }}>
            <MapPin size={14} />
            {listing.pickupArea}
          </span>
          {listing.itemCondition && (
            <span className="row" style={{ gap: '0.2rem' }}>
              <Tag size={14} />
              {listing.itemCondition}
            </span>
          )}
          <span className="row" style={{ gap: '0.2rem' }}>
            <UserIcon size={14} />
            {listing.authorName}
          </span>
        </div>
      </div>
    </Link>
  );
}
