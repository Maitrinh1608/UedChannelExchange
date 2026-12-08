import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../apps/api/src/index';
import { hashPassword } from '../apps/api/src/lib/crypto';
import type { Env } from '../apps/api/src/types';

/**
 * Lightweight D1Database adapter backed by Node 24's built-in node:sqlite,
 * allowing real SQL migrations and full end-to-end Hono API tests locally.
 */
function createSqliteD1Adapter(sqlite: DatabaseSync): D1Database {
  function prepare(query: string) {
    let params: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        params = values;
        return stmt;
      },
      async first<T = Record<string, unknown>>() {
        const prepared = sqlite.prepare(query);
        const row = prepared.get(...(params as never[])) as T | undefined;
        return row ?? null;
      },
      async all<T = Record<string, unknown>>() {
        const prepared = sqlite.prepare(query);
        const rows = prepared.all(...(params as never[])) as T[];
        return { results: rows, success: true, meta: {} };
      },
      async run() {
        const prepared = sqlite.prepare(query);
        prepared.run(...(params as never[]));
        return { success: true, meta: {} };
      },
    };
    return stmt;
  }

  return { prepare } as unknown as D1Database;
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

describe('UedChannelExchange API End-to-End Integration', () => {
  const app = createApp();
  let sqlite: DatabaseSync;
  let env: Env;

  let studentACookie = '';
  let studentBCookie = '';
  let studentCCookie = '';
  let managerCookie = '';

  beforeAll(async () => {
    sqlite = new DatabaseSync(':memory:');
    const migrationsDir = path.resolve('apps/api/migrations');
    const sqlFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of sqlFiles) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      sqlite.exec(sql);
    }

    // Seed a Manager account via the privileged DB path (never via public /register)
    const managerHash = await hashPassword('ManagerPass@2026');
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO users (id, student_id, full_name, password_hash, role, card_verified, card_verified_at, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'manager', 1, ?, 0, ?, ?)`
      )
      .run('mgr-1', 'MANAGER01', 'Quản trị viên UED', managerHash, now, now, now);

    env = {
      DB: createSqliteD1Adapter(sqlite),
      APP_NAME: 'UedChannelExchange',
      LOCAL_STORAGE_FALLBACK: 'true',
      SUPABASE_LISTING_BUCKET: 'ued-listing-images',
      SUPABASE_EVIDENCE_BUCKET: 'ued-report-evidence',
    };
  });

  async function req(
    pathStr: string,
    options: { method?: string; cookie?: string; json?: unknown; formData?: FormData } = {}
  ) {
    const headers = new Headers();
    if (options.cookie) headers.set('Cookie', options.cookie);
    let body: BodyInit | undefined;
    if (options.json !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.json);
    } else if (options.formData) {
      body = options.formData;
    }

    const request = new Request(`https://ued-channel-exchange.workers.dev${pathStr}`, {
      method: options.method || 'GET',
      headers,
      body,
    });
    return app.fetch(request, env);
  }

  it('1. Public homepage shows 5 demo listings and never leaks student_id', async () => {
    const res = await req('/api/listings');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { listings: Array<Record<string, unknown>> };
    expect(data.listings.length).toBe(5);
    expect(data.listings.every((l) => l.isDemo === true)).toBe(true);

    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain('00000001DEMO');
    expect(serialized).not.toContain('00000002DEMO');
    expect(serialized).not.toContain('studentId');

    // Demo image served through /api/files/:id is public for approved listings
    const imgRes = await req('/api/files/demo-att-1');
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get('content-type')).toContain('image/svg+xml');
  });

  it('2. Registers students preserving leading zeros, blocks duplicates, forces student role', async () => {
    const regA = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Nguyễn Minh Anh',
        studentId: '0001202601',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        cardVerified: true,
        role: 'manager', // attempt privilege escalation
      },
    });
    expect(regA.status).toBe(201);
    const bodyA = (await regA.json()) as { user: { role: string; studentId: string } };
    expect(bodyA.user.role).toBe('student');
    expect(bodyA.user.studentId).toBe('0001202601');
    studentACookie = extractCookie(regA);
    expect(studentACookie).toContain('ued_session=');

    // Session works on /api/auth/me
    const meA = await req('/api/auth/me', { cookie: studentACookie });
    expect(meA.status).toBe(200);
    const meData = (await meA.json()) as { user: { studentId: string } };
    expect(meData.user.studentId).toBe('0001202601');

    // Duplicate student ID blocked
    const dup = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Người trùng mã',
        studentId: '0001202601',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        cardVerified: true,
      },
    });
    expect(dup.status).toBe(409);

    // Register Student B and Student C
    const regB = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Trần Quốc Bảo',
        studentId: '0001202602',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        cardVerified: true,
      },
    });
    expect(regB.status).toBe(201);
    studentBCookie = extractCookie(regB);

    const regC = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Lê Thu Hà',
        studentId: '0001202603',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        cardVerified: true,
      },
    });
    expect(regC.status).toBe(201);
    studentCCookie = extractCookie(regC);

    // Login Manager
    const loginMgr = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'MANAGER01', password: 'ManagerPass@2026' },
    });
    expect(loginMgr.status).toBe(200);
    managerCookie = extractCookie(loginMgr);
  });

  it('3 & 4. Pending listing and its image are hidden from guests until Manager approves; edits reset to pending; fulfillment does not', async () => {
    // Student A uploads an image
    const form = new FormData();
    form.append('purpose', 'listing');
    form.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'fan.png', { type: 'image/png' }));
    const upRes = await req('/api/files/upload', { method: 'POST', cookie: studentACookie, formData: form });
    expect(upRes.status).toBe(201);
    const upData = (await upRes.json()) as { file: { id: string } };
    const imageId = upData.file.id;

    // Create sell listing
    const createRes = await req('/api/listings', {
      method: 'POST',
      cookie: studentACookie,
      json: {
        type: 'sell',
        title: 'Thanh lý ấm siêu tốc Sunhouse còn mới',
        categoryId: 'cat-appliances',
        description: 'Ấm đun nước nhanh, còn sạch đẹp, dùng 6 tháng ở KTX UED.',
        itemCondition: 'Còn tốt',
        pickupArea: 'KTX UED',
        price: 95000,
        attachmentIds: [imageId],
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string; moderationStatus: string };
    expect(created.moderationStatus).toBe('pending');
    const listingId = created.id;

    // Guest cannot access pending listing or its image directly!
    expect((await req(`/api/listings/${listingId}`)).status).toBe(404);
    expect((await req(`/api/files/${imageId}`)).status).toBe(403);
    // Student B also cannot access pending listing or image
    expect((await req(`/api/listings/${listingId}`, { cookie: studentBCookie })).status).toBe(404);
    expect((await req(`/api/files/${imageId}`, { cookie: studentBCookie })).status).toBe(403);
    // Owner & Manager CAN access both
    expect((await req(`/api/listings/${listingId}`, { cookie: studentACookie })).status).toBe(200);
    expect((await req(`/api/files/${imageId}`, { cookie: managerCookie })).status).toBe(200);

    // Manager rejects without reason -> 400
    const badReject = await req(`/api/manager/listings/${listingId}/review`, {
      method: 'POST',
      cookie: managerCookie,
      json: { decision: 'rejected', reason: '' },
    });
    expect(badReject.status).toBe(400);

    // Manager rejects with reason -> 200
    const rejectRes = await req(`/api/manager/listings/${listingId}/review`, {
      method: 'POST',
      cookie: managerCookie,
      json: { decision: 'rejected', reason: 'Vui lòng bổ sung rõ dung tích ấm siêu tốc.' },
    });
    expect(rejectRes.status).toBe(200);

    // Owner sees rejection reason in /api/listings/mine
    const mineRes = await req('/api/listings/mine', { cookie: studentACookie });
    const mineData = (await mineRes.json()) as {
      listings: Array<{ id: string; moderationStatus: string; rejectionReason: string }>;
    };
    const mineItem = mineData.listings.find((l) => l.id === listingId)!;
    expect(mineItem.moderationStatus).toBe('rejected');
    expect(mineItem.rejectionReason).toContain('dung tích');

    // Owner edits and resubmits -> pending
    const editRes = await req(`/api/listings/${listingId}`, {
      method: 'PUT',
      cookie: studentACookie,
      json: {
        type: 'sell',
        title: 'Thanh lý ấm siêu tốc Sunhouse 1.8L còn mới',
        categoryId: 'cat-appliances',
        description: 'Ấm đun nước dung tích 1.8L, đun nhanh, còn sạch đẹp tại KTX UED.',
        itemCondition: 'Còn tốt',
        pickupArea: 'KTX UED',
        price: 95000,
        attachmentIds: [imageId],
      },
    });
    expect(editRes.status).toBe(200);
    expect(((await editRes.json()) as { moderationStatus: string }).moderationStatus).toBe('pending');

    // Manager approves -> now guest sees listing & image
    const approveRes = await req(`/api/manager/listings/${listingId}/review`, {
      method: 'POST',
      cookie: managerCookie,
      json: { decision: 'approved' },
    });
    expect(approveRes.status).toBe(200);
    expect((await req(`/api/listings/${listingId}`)).status).toBe(200);
    expect((await req(`/api/files/${imageId}`)).status).toBe(200);

    // Updating fulfillment status does NOT reset moderation_status
    const fulRes = await req(`/api/listings/${listingId}/fulfillment`, {
      method: 'PATCH',
      cookie: studentACookie,
      json: { fulfillmentStatus: 'reserved' },
    });
    expect(fulRes.status).toBe(200);
    expect((await req(`/api/listings/${listingId}`)).status).toBe(200);
  });

  it('5. Chat reuses conversation, blocks self-chat, and blocks 3rd-party access', async () => {
    // Get Student A's approved listing
    const mine = (await (await req('/api/listings/mine', { cookie: studentACookie })).json()) as {
      listings: Array<{ id: string }>;
    };
    const listingId = mine.listings[0].id;

    // Self-chat blocked
    const selfChat = await req('/api/conversations', {
      method: 'POST',
      cookie: studentACookie,
      json: { listingId },
    });
    expect(selfChat.status).toBe(400);

    // Student B starts chat
    const c1 = await req('/api/conversations', {
      method: 'POST',
      cookie: studentBCookie,
      json: { listingId },
    });
    expect(c1.status).toBe(201);
    const convId = ((await c1.json()) as { conversationId: string }).conversationId;

    // Clicking again reuses same conversation
    const c2 = await req('/api/conversations', {
      method: 'POST',
      cookie: studentBCookie,
      json: { listingId },
    });
    expect(c2.status).toBe(200);
    expect(((await c2.json()) as { conversationId: string }).conversationId).toBe(convId);

    // B sends message, A replies
    expect(
      (
        await req(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          cookie: studentBCookie,
          json: { body: 'Chiều nay 5h hẹn cổng KTX UED xem ấm được không bạn?' },
        })
      ).status
    ).toBe(201);

    expect(
      (
        await req(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          cookie: studentACookie,
          json: { body: 'Được nha bạn, 5h mình mang xuống cổng KTX.' },
        })
      ).status
    ).toBe(201);

    // Student C (3rd party) cannot read or send!
    expect((await req(`/api/conversations/${convId}/messages`, { cookie: studentCCookie })).status).toBe(403);
    expect(
      (
        await req(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          cookie: studentCCookie,
          json: { body: 'Xen ngang' },
        })
      ).status
    ).toBe(403);

    // Messages persist and contain no studentId
    const readRes = await req(`/api/conversations/${convId}/messages`, { cookie: studentBCookie });
    expect(readRes.status).toBe(200);
    const readBody = (await readRes.json()) as { messages: Array<{ body: string }> };
    expect(readBody.messages.length).toBe(2);
    expect(JSON.stringify(readBody)).not.toContain('0001202601');
  });

  it('6. Report evidence is strictly private to reporter & Manager, and Manager can update status/note', async () => {
    const form = new FormData();
    form.append('purpose', 'evidence');
    form.append('file', new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], 'test-fan.mp4', { type: 'video/mp4' }));
    const upRes = await req('/api/files/upload', { method: 'POST', cookie: studentBCookie, formData: form });
    expect(upRes.status).toBe(201);
    const evidenceId = ((await upRes.json()) as { file: { id: string } }).file.id;

    const repRes = await req('/api/reports', {
      method: 'POST',
      cookie: studentBCookie,
      json: {
        listingId: 'demo-listing-1',
        issueType: 'Thiết bị hỏng / không hoạt động',
        description: 'Mình quay video test quạt cắm điện nhưng cánh không quay.',
        attachmentIds: [evidenceId],
      },
    });
    expect(repRes.status).toBe(201);
    const reportId = ((await repRes.json()) as { id: string }).id;

    // Privacy check on evidence file!
    expect((await req(`/api/files/${evidenceId}`)).status).toBe(401); // Guest blocked
    expect((await req(`/api/files/${evidenceId}`, { cookie: studentACookie })).status).toBe(403); // Other student blocked
    expect((await req(`/api/files/${evidenceId}`, { cookie: studentBCookie })).status).toBe(200); // Reporter allowed
    expect((await req(`/api/files/${evidenceId}`, { cookie: managerCookie })).status).toBe(200); // Manager allowed

    // Manager updates report to resolved with resolution note
    const updRes = await req(`/api/manager/reports/${reportId}`, {
      method: 'PATCH',
      cookie: managerCookie,
      json: {
        status: 'resolved',
        resolutionNote: 'Manager đã xem video minh chứng và liên hệ hai bên để hỗ trợ xử lý.',
      },
    });
    expect(updRes.status).toBe(200);

    // Reporter sees updated status & resolution note
    const myReps = (await (await req('/api/reports/mine', { cookie: studentBCookie })).json()) as {
      reports: Array<{ id: string; status: string; resolutionNote: string }>;
    };
    const found = myReps.reports.find((r) => r.id === reportId)!;
    expect(found.status).toBe('resolved');
    expect(found.resolutionNote).toContain('Manager đã xem video');
  });
});
