import type { ItemConditionConfig, PricingRule } from '../../../lib/api';

interface ListingPricingFieldsProps {
  activeRule: PricingRule;
  isEdit: boolean;
  itemConditions: ItemConditionConfig[];
  itemCondition: string;
  price: string;
  budget: string;
  onConditionChange: (value: string) => void;
  onPriceChange: (value: string) => void;
  onBudgetChange: (value: string) => void;
}

export function ListingPricingFields({
  activeRule,
  isEdit,
  itemConditions,
  itemCondition,
  price,
  budget,
  onConditionChange,
  onPriceChange,
  onBudgetChange,
}: ListingPricingFieldsProps) {
  return (
    <>
      {activeRule !== 'wanted_budget' && (
        <div className="form-group">
          <label className="form-label" htmlFor="post-condition">
            Tình trạng món đồ
          </label>
          <select
            id="post-condition"
            className="select"
            value={itemCondition}
            onChange={(e) => onConditionChange(e.target.value)}
            required
          >
            {itemConditions
              .filter((c) => c.isActive || (isEdit && c.name === itemCondition))
              .map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                  {!c.isActive ? ' (đã tắt)' : ''}
                </option>
              ))}
          </select>
        </div>
      )}

      {activeRule === 'sell_price' && (
        <div className="form-group">
          <label className="form-label" htmlFor="post-price">
            Giá thanh lý (VNĐ)
          </label>
          <input
            id="post-price"
            type="number"
            min={1000}
            step={1000}
            className="input"
            placeholder="Ví dụ: 150000"
            value={price}
            onChange={(e) => onPriceChange(e.target.value)}
            required
          />
        </div>
      )}

      {activeRule === 'free_zero' && (
        <div className="alert alert-info">
          Loại bài này sẽ tự động hiển thị mức giá <strong>0đ</strong>.
        </div>
      )}

      {activeRule === 'wanted_budget' && (
        <div className="form-group">
          <label className="form-label" htmlFor="post-budget">
            Ngân sách dự kiến (VNĐ – không bắt buộc)
          </label>
          <input
            id="post-budget"
            type="number"
            min={0}
            step={10000}
            className="input"
            placeholder="Để trống nếu linh hoạt"
            value={budget}
            onChange={(e) => onBudgetChange(e.target.value)}
          />
        </div>
      )}
    </>
  );
}
