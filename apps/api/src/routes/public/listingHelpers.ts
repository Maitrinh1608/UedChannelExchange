import type { PricingRule } from '../../types';

export interface ListingRow {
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
  moderation_status: 'pending' | 'approved' | 'rejected';
  fulfillment_status: 'available' | 'reserved' | 'completed';
  rejection_reason: string | null;
  reviewed_at: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  id: string;
  listing_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

export async function hydrateListings(db: D1Database, rows: ListingRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const attResult = await db
    .prepare(
      `SELECT id, listing_id, file_name, mime_type, size_bytes
       FROM attachments
       WHERE purpose = 'listing' AND listing_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
    .bind(...ids)
    .all<AttachmentRow>();

  const attByListing = new Map<string, Array<{ id: string; fileName: string; mimeType: string; url: string }>>();
  for (const att of attResult.results || []) {
    const list = attByListing.get(att.listing_id) || [];
    list.push({
      id: att.id,
      fileName: att.file_name,
      mimeType: att.mime_type,
      url: `/api/files/${att.id}`,
    });
    attByListing.set(att.listing_id, list);
  }

  // CHÚ Ý: Không bao giờ trả về student_id trên DTO bài đăng!
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    type: r.type,
    typeName: r.type_name || r.type,
    pricingRule:
      r.pricing_rule ||
      (r.type === 'giveaway' ? 'free_zero' : r.type === 'wanted' ? 'wanted_budget' : 'sell_price'),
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
  }));
}

export async function checkConfigForListing(
  db: D1Database,
  data: {
    type: string;
    categoryId: string;
    pickupArea: string;
    price?: number | null;
    itemCondition?: string | null;
    attachmentIds: string[];
  },
  current: { type: string; categoryId: string; pickupArea: string; itemCondition: string | null } | null
): Promise<{ error: string | null; pricingRule?: PricingRule }> {
  const typeRow = await db
    .prepare('SELECT code, pricing_rule, is_active FROM listing_types WHERE code = ?')
    .bind(data.type)
    .first<{ code: string; pricing_rule: PricingRule; is_active: number }>();
  if (!typeRow) return { error: 'Loại bài đăng không hợp lệ.' };
  if (typeRow.is_active !== 1 && current?.type !== data.type) {
    return { error: 'Loại bài đăng này hiện đang tạm tắt.' };
  }

  // Kiểm tra quy tắc giá/ảnh theo pricing_rule (không hardcode theo tên hiển thị)
  if (typeRow.pricing_rule === 'sell_price') {
    if (data.price == null || data.price <= 0) {
      return { error: 'Loại bài có giá bán cần nhập giá lớn hơn 0đ.' };
    }
    if (!data.itemCondition) {
      return { error: 'Vui lòng chọn tình trạng món đồ.' };
    }
    if (data.attachmentIds.length < 1) {
      return { error: 'Bài đăng loại này cần ít nhất 1 ảnh món đồ.' };
    }
  } else if (typeRow.pricing_rule === 'free_zero') {
    if (!data.itemCondition) {
      return { error: 'Vui lòng chọn tình trạng món đồ.' };
    }
    if (data.attachmentIds.length < 1) {
      return { error: 'Bài đăng tặng 0đ cần ít nhất 1 ảnh món đồ.' };
    }
  }

  if (typeRow.pricing_rule === 'sell_price' || typeRow.pricing_rule === 'free_zero') {
    const condRow = await db
      .prepare('SELECT id, is_active FROM item_conditions WHERE name = ?')
      .bind(data.itemCondition!)
      .first<{ id: string; is_active: number }>();
    const keepsOldCond = current?.itemCondition === data.itemCondition;
    if (!condRow && !keepsOldCond) return { error: 'Tình trạng món đồ không tồn tại.' };
    if (condRow && condRow.is_active !== 1 && !keepsOldCond) {
      return { error: 'Tình trạng món đồ này hiện đang tạm tắt.' };
    }
  }

  const category = await db
    .prepare('SELECT id, is_active FROM categories WHERE id = ?')
    .bind(data.categoryId)
    .first<{ id: string; is_active: number }>();
  if (!category) return { error: 'Danh mục không tồn tại.' };
  if (category.is_active !== 1 && current?.categoryId !== data.categoryId) {
    return { error: 'Danh mục này hiện đang tạm tắt.' };
  }

  const areaRow = await db
    .prepare('SELECT id, is_active FROM pickup_areas WHERE name = ?')
    .bind(data.pickupArea)
    .first<{ id: string; is_active: number }>();
  const keepsOldArea = current?.pickupArea === data.pickupArea;
  if (!areaRow && !keepsOldArea) return { error: 'Khu vực giao nhận không tồn tại.' };
  if (areaRow && areaRow.is_active !== 1 && !keepsOldArea) {
    return { error: 'Khu vực giao nhận này hiện đang tạm tắt.' };
  }
  return { error: null, pricingRule: typeRow.pricing_rule };
}

export async function verifyListingAttachments(
  db: D1Database,
  attachmentIds: string[],
  userId: string,
  allowedListingId: string | null
): Promise<string | null> {
  if (attachmentIds.length === 0) return null;
  const placeholders = attachmentIds.map(() => '?').join(',');
  const result = await db
    .prepare(
      `SELECT id, purpose, uploader_id, listing_id
       FROM attachments
       WHERE id IN (${placeholders})`
    )
    .bind(...attachmentIds)
    .all<{ id: string; purpose: string; uploader_id: string; listing_id: string | null }>();

  const rows = result.results || [];
  if (rows.length !== attachmentIds.length) {
    return 'Một số ảnh đính kèm không tồn tại.';
  }
  for (const row of rows) {
    if (row.purpose !== 'listing' || row.uploader_id !== userId) {
      return 'Ảnh đính kèm không hợp lệ hoặc không thuộc quyền sở hữu của bạn.';
    }
    if (row.listing_id !== null && row.listing_id !== allowedListingId) {
      return 'Ảnh đính kèm đã được gắn cho bài đăng khác.';
    }
  }
  return null;
}
