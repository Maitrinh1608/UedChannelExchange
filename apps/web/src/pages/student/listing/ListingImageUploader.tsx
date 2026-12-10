import React from 'react';
import { Trash2, Upload } from 'lucide-react';
import { api, type AttachmentItem, type PricingRule } from '../../../lib/api';
import { FILE_LIMITS } from '../../../lib/constants';

interface ListingImageUploaderProps {
  activeRule: PricingRule;
  images: AttachmentItem[];
  uploading: boolean;
  onUploadingChange: (value: boolean) => void;
  onAddImages: (items: AttachmentItem[]) => void;
  onRemoveImage: (id: string) => void;
  onError: (message: string | null) => void;
}

export function ListingImageUploader({
  activeRule,
  images,
  uploading,
  onUploadingChange,
  onAddImages,
  onRemoveImage,
  onError,
}: ListingImageUploaderProps) {
  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    onError(null);
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    if (images.length + selected.length > FILE_LIMITS.LISTING_MAX_COUNT) {
      onError(`Mỗi bài đăng chỉ được tải tối đa ${FILE_LIMITS.LISTING_MAX_COUNT} ảnh.`);
      return;
    }

    onUploadingChange(true);
    try {
      const uploaded: AttachmentItem[] = [];
      for (const file of selected) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error(`Ảnh "${file.name}" không đúng định dạng (chỉ hỗ trợ JPG, PNG, WebP).`);
        }
        if (file.size > FILE_LIMITS.LISTING_MAX_BYTES) {
          throw new Error(`Ảnh "${file.name}" vượt quá giới hạn 2 MB.`);
        }
        const res = await api.uploadFile('listing', file);
        uploaded.push(res.file);
      }
      onAddImages(uploaded);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tải ảnh thất bại.');
    } finally {
      onUploadingChange(false);
    }
  }

  return (
    <div className="form-group">
      <label className="form-label">
        Ảnh món đồ {activeRule === 'wanted_budget' ? '(tùy chọn)' : '(bắt buộc ít nhất 1 ảnh)'} – tối đa{' '}
        {FILE_LIMITS.LISTING_MAX_COUNT} ảnh, mỗi ảnh ≤ 2 MB
      </label>

      <label className="btn btn-outline btn-sm" style={{ width: 'fit-content' }}>
        <Upload size={15} />
        <span>{uploading ? 'Đang tải ảnh...' : 'Chọn ảnh tải lên'}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={handleFileSelect}
          disabled={uploading || images.length >= FILE_LIMITS.LISTING_MAX_COUNT}
          style={{ display: 'none' }}
        />
      </label>

      {images.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
            gap: '0.6rem',
            marginTop: '0.7rem',
          }}
        >
          {images.map((img) => (
            <div
              key={img.id}
              style={{
                position: 'relative',
                border: '1px solid #ede5d4',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <img
                src={img.url}
                alt={img.fileName}
                style={{ width: '100%', height: 90, objectFit: 'cover' }}
              />
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onRemoveImage(img.id)}
                style={{ position: 'absolute', top: 4, right: 4, padding: '0.25rem' }}
                aria-label="Xóa ảnh"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
