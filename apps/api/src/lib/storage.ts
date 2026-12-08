import type { Env } from '../types';

export type StoragePurpose = 'listing' | 'evidence' | 'avatar';

export class StorageError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export function getBucketForPurpose(env: Env, purpose: StoragePurpose): string {
  if (purpose === 'evidence') {
    return env.SUPABASE_EVIDENCE_BUCKET || 'ued-report-evidence';
  }
  return env.SUPABASE_LISTING_BUCKET || 'ued-listing-images';
}

export function isSupabaseConfigured(env: Env): boolean {
  return Boolean(
    env.SUPABASE_URL &&
      env.SUPABASE_SERVICE_ROLE_KEY &&
      !env.SUPABASE_URL.includes('your-project-ref')
  );
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function uploadObject(
  env: Env,
  params: {
    bucket: string;
    storageKey: string;
    mimeType: string;
    data: ArrayBuffer;
  }
): Promise<{ localDataBase64: string | null }> {
  if (isSupabaseConfigured(env)) {
    const baseUrl = env.SUPABASE_URL!.replace(/\/+$/, '');
    const url = `${baseUrl}/storage/v1/object/${encodeURIComponent(params.bucket)}/${params.storageKey}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
        'Content-Type': params.mimeType,
        'x-upsert': 'false',
      },
      body: params.data,
    });

    if (!res.ok) {
      if (res.status === 413 || res.status === 507 || res.status === 402) {
        throw new StorageError(
          'Không thể tải tệp lên do vượt quá giới hạn dung lượng hoặc hạn mức lưu trữ miễn phí. Vui lòng chọn tệp nhỏ hơn hoặc thử lại sau.',
          507
        );
      }
      if (res.status === 503 || res.status === 504) {
        throw new StorageError(
          'Dịch vụ lưu trữ tệp đang tạm ngưng hoặc phản hồi chậm (Supabase Free có thể đang tạm dừng do ít hoạt động). Vui lòng thử lại sau.',
          503
        );
      }
      throw new StorageError(
        `Tải tệp lên kho lưu trữ thất bại (mã lỗi ${res.status}). Vui lòng thử lại.`,
        502
      );
    }

    return { localDataBase64: null };
  }

  if (env.LOCAL_STORAGE_FALLBACK === 'true') {
    return { localDataBase64: arrayBufferToBase64(params.data) };
  }

  throw new StorageError(
    'Kho lưu trữ tệp (Supabase Storage) chưa được cấu hình trên máy chủ. Vui lòng liên hệ quản trị viên.',
    503
  );
}

export async function downloadObject(
  env: Env,
  params: {
    bucket: string;
    storageKey: string;
    localDataBase64: string | null;
  }
): Promise<Uint8Array> {
  if (params.localDataBase64) {
    return base64ToUint8Array(params.localDataBase64);
  }

  if (!isSupabaseConfigured(env)) {
    throw new StorageError('Không tìm thấy dữ liệu tệp hoặc kho lưu trữ chưa được cấu hình.', 404);
  }

  const baseUrl = env.SUPABASE_URL!.replace(/\/+$/, '');
  const url = `${baseUrl}/storage/v1/object/authenticated/${encodeURIComponent(params.bucket)}/${params.storageKey}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
    },
  });

  if (res.status === 404) {
    throw new StorageError('Không tìm thấy tệp đính kèm.', 404);
  }
  if (!res.ok) {
    throw new StorageError(
      'Không thể tải tệp từ kho lưu trữ (dịch vụ Supabase Storage có thể đang tạm dừng).',
      503
    );
  }

  return new Uint8Array(await res.arrayBuffer());
}
