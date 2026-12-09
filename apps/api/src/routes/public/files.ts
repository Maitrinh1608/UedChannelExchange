import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { requireAuth } from '../../lib/auth';
import { generateId } from '../../lib/crypto';
import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
  FILE_LIMITS,
  sanitizeFileName,
} from '../../lib/validation';
import {
  downloadObject,
  getBucketForPurpose,
  StorageError,
  uploadObject,
  type StoragePurpose,
} from '../../lib/storage';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

export const fileRoutes = new Hono<AppContextEnv>();

fileRoutes.post('/upload', requireAuth, async (c) => {
  const user = c.get('user')!;
  const limited = await enforceRateRules(c, [
    {
      key: `limit:upload:${user.id}`,
      limit: RATE_LIMIT_POLICIES.FILE_UPLOAD_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã tải lên quá nhiều tệp trong 1 giờ (tối đa 20 tệp/giờ). Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: 'Yêu cầu tải tệp không hợp lệ.' }, 400);
  }

  const purposeRaw = formData.get('purpose');
  if (purposeRaw !== 'listing' && purposeRaw !== 'evidence' && purposeRaw !== 'avatar') {
    return c.json(
      { error: 'Loại tệp tải lên không hợp lệ (chỉ hỗ trợ listing, evidence hoặc avatar).' },
      400
    );
  }
  const purpose: StoragePurpose = purposeRaw;

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return c.json({ error: 'Vui lòng chọn tệp để tải lên.' }, 400);
  }

  const mimeType = fileEntry.type || 'application/octet-stream';
  const sizeBytes = fileEntry.size;

  if (sizeBytes <= 0) {
    return c.json({ error: 'Tệp trống, vui lòng chọn tệp hợp lệ.' }, 400);
  }

  if (purpose === 'listing' || purpose === 'avatar') {
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return c.json(
        { error: 'Ảnh chỉ hỗ trợ định dạng JPG, PNG hoặc WebP.' },
        400
      );
    }
    if (sizeBytes > FILE_LIMITS.LISTING_MAX_BYTES) {
      return c.json(
        { error: 'Ảnh vượt quá giới hạn 2 MB mỗi ảnh. Vui lòng nén hoặc chọn ảnh nhỏ hơn.' },
        413
      );
    }
  } else {
    const isImage = ALLOWED_IMAGE_MIMES.has(mimeType);
    const isVideo = ALLOWED_VIDEO_MIMES.has(mimeType);
    if (!isImage && !isVideo) {
      return c.json(
        { error: 'Tệp minh chứng chỉ hỗ trợ ảnh (JPG, PNG, WebP) hoặc video ngắn (MP4, WebM, MOV).' },
        400
      );
    }
    const maxBytes = isVideo
      ? FILE_LIMITS.EVIDENCE_VIDEO_MAX_BYTES
      : FILE_LIMITS.EVIDENCE_IMAGE_MAX_BYTES;
    if (sizeBytes > maxBytes) {
      return c.json(
        {
          error: isVideo
            ? 'Video minh chứng vượt quá giới hạn 15 MB. Vui lòng quay ngắn hơn hoặc giảm độ phân giải.'
            : 'Ảnh minh chứng vượt quá giới hạn 5 MB.',
        },
        413
      );
    }
  }

  const id = generateId();
  const safeName = sanitizeFileName(fileEntry.name);
  const bucket = getBucketForPurpose(c.env, purpose);
  const storageKey = `${purpose}/${user.id}/${id}-${safeName}`;
  const arrayBuffer = await fileEntry.arrayBuffer();

  let localDataBase64: string | null = null;
  try {
    const uploaded = await uploadObject(c.env, {
      bucket,
      storageKey,
      mimeType,
      data: arrayBuffer,
    });
    localDataBase64 = uploaded.localDataBase64;
  } catch (err) {
    if (err instanceof StorageError) {
      return c.json({ error: err.message }, err.status as 413 | 502 | 503 | 507);
    }
    return c.json({ error: 'Không thể tải tệp lên lúc này. Vui lòng thử lại.' }, 502);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO attachments (
      id, purpose, listing_id, report_id, uploader_id, bucket, storage_key, file_name, mime_type, size_bytes, local_data_base64, created_at
    ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      purpose,
      user.id,
      bucket,
      storageKey,
      safeName,
      mimeType,
      sizeBytes,
      localDataBase64,
      nowIso
    )
    .run();

  return c.json(
    {
      file: {
        id,
        purpose,
        fileName: safeName,
        mimeType,
        sizeBytes,
        url: `/api/files/${id}`,
      },
    },
    201
  );
});

fileRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const user = c.get('user');

  const attachment = await c.env.DB.prepare(
    `SELECT a.id, a.purpose, a.listing_id, a.report_id, a.uploader_id, a.bucket, a.storage_key,
            a.file_name, a.mime_type, a.size_bytes, a.local_data_base64,
            l.moderation_status AS listing_moderation_status,
            l.author_id AS listing_author_id,
            r.reporter_id AS report_reporter_id
     FROM attachments a
     LEFT JOIN listings l ON l.id = a.listing_id
     LEFT JOIN reports r ON r.id = a.report_id
     WHERE a.id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      purpose: 'listing' | 'evidence' | 'avatar';
      listing_id: string | null;
      report_id: string | null;
      uploader_id: string;
      bucket: string;
      storage_key: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      local_data_base64: string | null;
      listing_moderation_status: string | null;
      listing_author_id: string | null;
      report_reporter_id: string | null;
    }>();

  if (!attachment) {
    return c.json({ error: 'Không tìm thấy tệp.' }, 404);
  }

  let cacheControl = 'private, no-store';

  if (attachment.purpose === 'avatar') {
    cacheControl = 'public, max-age=300';
  } else if (attachment.purpose === 'evidence') {
    // Tệp minh chứng: CHỈ người gửi báo cáo / người tải lên và Manager được phép truy cập
    if (!user) {
      return c.json({ error: 'Vui lòng đăng nhập để xem tệp minh chứng.' }, 401);
    }
    const isAllowed =
      user.role === 'manager' ||
      user.id === attachment.uploader_id ||
      (attachment.report_reporter_id !== null && user.id === attachment.report_reporter_id);

    if (!isAllowed) {
      return c.json({ error: 'Bạn không có quyền truy cập tệp minh chứng này.' }, 403);
    }
  } else {
    // Ảnh bài đăng: chỉ công khai khi bài đã được duyệt
    if (attachment.listing_id && attachment.listing_moderation_status === 'approved') {
      cacheControl = 'public, max-age=300';
    } else {
      if (!user) {
        return c.json({ error: 'Tệp không khả dụng công khai.' }, 403);
      }
      const isAllowed =
        user.role === 'manager' ||
        user.id === attachment.uploader_id ||
        (attachment.listing_author_id !== null && user.id === attachment.listing_author_id);

      if (!isAllowed) {
        return c.json({ error: 'Bạn không có quyền xem ảnh của bài đăng chưa được duyệt.' }, 403);
      }
    }
  }

  try {
    const bytes = await downloadObject(c.env, {
      bucket: attachment.bucket,
      storageKey: attachment.storage_key,
      localDataBase64: attachment.local_data_base64,
    });

    const bodyBytes = new Uint8Array(bytes.byteLength);
    bodyBytes.set(bytes);

    return new Response(bodyBytes, {
      status: 200,
      headers: {
        'Content-Type': attachment.mime_type,
        'Content-Length': String(bodyBytes.byteLength),
        'Content-Disposition': `inline; filename="${sanitizeFileName(attachment.file_name)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': cacheControl,
      },
    });
  } catch (err) {
    if (err instanceof StorageError) {
      return c.json({ error: err.message }, err.status as 404 | 503);
    }
    return c.json({ error: 'Không thể tải tệp.' }, 500);
  }
});
