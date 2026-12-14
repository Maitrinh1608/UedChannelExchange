import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../apps/api/src/index';
import { generateId, hashPassword } from '../apps/api/src/lib/crypto';
import { hashEmailOtp } from '../apps/api/src/lib/job-crypto';
import { processBackgroundJobs } from '../apps/api/src/lib/background-jobs';
import { setEmailTestSender } from '../apps/api/src/lib/email-provider';
import { setRedisTestRunner } from '../apps/api/src/lib/redis';
import type { Env } from '../apps/api/src/types';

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
        const info = prepared.run(...(params as never[]));
        return { success: true, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
    return stmt;
  }

  async function batch(statements: Array<{ run: () => Promise<unknown> }>) {
    sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      sqlite.exec('COMMIT');
      return results;
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  return { prepare, batch } as unknown as D1Database;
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
  let studentCId = '';
  let managerCookie = '';
  let managerId = '';
  let adminCookie = '';
  let approvedListingId = '';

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

    // Seed Admin account directly for testing
    const adminHash = await hashPassword('AdminTestPass@2026');
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO users (id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at, is_demo, is_locked, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, 0, 0, ?, ?)`
      )
      .run('admin-1', 'ADMIN01', 'admin.ued', 'Quản trị hệ thống UED', adminHash, now, now, now);

    env = {
      DB: createSqliteD1Adapter(sqlite),
      APP_NAME: 'Trạm trao đổi UED',
      LOCAL_STORAGE_FALLBACK: 'true',
      SUPABASE_LISTING_BUCKET: 'ued-listing-images',
      SUPABASE_EVIDENCE_BUCKET: 'ued-report-evidence',
      LEGACY_STUDENT_RESET_ENABLED: 'true',
    };
  });

  async function seedRegistrationOtp(studentId: string, otp: string) {
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const codeId = generateId();
    const codeHash = await hashEmailOtp(env, 'register', studentId, codeId, otp);
    sqlite
      .prepare(
        `INSERT INTO registration_email_codes (
          id, student_id, school_email, code_hash, failed_attempts, expires_at, request_ip, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, '127.0.0.1', ?)`
      )
      .run(codeId, studentId, `${studentId}@ued.udn.vn`, codeHash, expiresAt, nowIso);
  }

  async function req(
    pathStr: string,
    options: {
      method?: string;
      cookie?: string;
      json?: unknown;
      formData?: FormData;
      headers?: Record<string, string>;
    } = {}
  ) {
    const headers = new Headers(options.headers);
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

  it('1. Fresh DB after all migrations has 0 public demo listings and 6 default categories + config', async () => {
    const res = await req('/api/listings');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { listings: Array<Record<string, unknown>> };
    expect(data.listings.length).toBe(0);

    const catRes = await req('/api/categories');
    expect(catRes.status).toBe(200);
    const catData = (await catRes.json()) as { categories: Array<{ id: string }> };
    expect(catData.categories.length).toBe(6);

    const cfgRes = await req('/api/config');
    expect(cfgRes.status).toBe(200);
    const cfg = (await cfgRes.json()) as {
      listingTypes: Array<{ code: string }>;
      pickupAreas: Array<{ name: string }>;
    };
    expect(cfg.listingTypes.map((t) => t.code)).toEqual(['sell', 'giveaway', 'wanted']);
    expect(cfg.pickupAreas.length).toBe(6);
  });

  it('2. Student registration, profile update, avatar upload, password change, and Admin creates Manager', async () => {
    await seedRegistrationOtp('0001202601', '012345');
    const regA = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Nguyễn Minh Anh',
        studentId: '0001202601',
        className: '24CNTT',
        majorName: 'Công nghệ thông tin',
        phone: '0905123456',
        hasZalo: true,
        password: 'Password123!',
        confirmPassword: 'Password123!',
        emailCode: '012345',
        role: 'admin', // attempt escalation
      },
    });
    expect(regA.status).toBe(201);
    const bodyA = (await regA.json()) as {
      user: { role: string; studentId: string; className: string; hasZalo: boolean; email: string; emailVerified: boolean; cardVerified: boolean };
    };
    expect(bodyA.user.role).toBe('student');
    expect(bodyA.user.studentId).toBe('0001202601');
    expect(bodyA.user.email).toBe('0001202601@ued.udn.vn');
    expect(bodyA.user.emailVerified).toBe(true);
    expect(bodyA.user.cardVerified).toBe(false);
    expect(bodyA.user.className).toBe('24CNTT');
    expect(bodyA.user.hasZalo).toBe(true);
    studentACookie = extractCookie(regA);

    // Upload avatar and update profile
    const avatarForm = new FormData();
    avatarForm.append('purpose', 'avatar');
    avatarForm.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'me.png', { type: 'image/png' }));
    const avRes = await req('/api/files/upload', { method: 'POST', cookie: studentACookie, formData: avatarForm });
    expect(avRes.status).toBe(201);
    const avatarId = ((await avRes.json()) as { file: { id: string } }).file.id;

    const profRes = await req('/api/auth/profile', {
      method: 'PUT',
      cookie: studentACookie,
      json: {
        fullName: 'Nguyễn Minh Anh',
        className: '24CNTT-CLC',
        majorName: 'Công nghệ thông tin',
        phone: '0905999888',
        hasZalo: true,
        email: '0001202601@ued.udn.vn',
        avatarAttachmentId: avatarId,
      },
    });
    expect(profRes.status).toBe(200);
    expect((await req(`/api/files/${avatarId}`)).status).toBe(200);

    // Change password; even if a legacy student has a username in D1, login only accepts student_id (preserving leading zeros)
    const pwRes = await req('/api/auth/password', {
      method: 'PUT',
      cookie: studentACookie,
      json: {
        currentPassword: 'Password123!',
        newPassword: 'NewPassword123!',
        confirmPassword: 'NewPassword123!',
      },
    });
    expect(pwRes.status).toBe(200);

    sqlite.prepare("UPDATE users SET username = 'legacy.sv' WHERE student_id = '0001202601'").run();
    const loginByOldUsername = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'legacy.sv', password: 'NewPassword123!' },
    });
    expect(loginByOldUsername.status).toBe(401);

    const loginByStudentId = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202601', password: 'NewPassword123!' },
    });
    expect(loginByStudentId.status).toBe(200);
    studentACookie = extractCookie(loginByStudentId);

    // Register Student B and Student C via school email OTP
    await seedRegistrationOtp('0001202602', '022222');
    const regB = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Trần Quốc Bảo',
        studentId: '0001202602',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        emailCode: '022222',
      },
    });
    expect(regB.status).toBe(201);
    studentBCookie = extractCookie(regB);

    await seedRegistrationOtp('0001202603', '033333');
    const regC = await req('/api/auth/register', {
      method: 'POST',
      json: {
        fullName: 'Lê Thu Hà',
        studentId: '0001202603',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        emailCode: '033333',
      },
    });
    expect(regC.status).toBe(201);
    const bodyC = (await regC.json()) as { user: { id: string } };
    studentCId = bodyC.user.id;
    studentCCookie = extractCookie(regC);

    // Seed legacy MANAGER01 directly to verify existing Manager accounts remain intact
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO users (id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at, is_demo, is_locked, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'manager', 1, ?, 0, 0, ?, ?)`
      )
      .run(
        'legacy-mgr-1',
        'MANAGER01',
        'MANAGER01',
        'Quản lý UED (Cũ)',
        await hashPassword('LegacyMgr@2026'),
        now,
        now,
        now
      );

    // Admin logs in and creates Managers via /api/admin/managers (auto-generated code)
    const loginAdmin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'ADMIN01', password: 'AdminTestPass@2026' },
    });
    expect(loginAdmin.status).toBe(200);
    adminCookie = extractCookie(loginAdmin);

    const createMgr = await req('/api/admin/managers', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        fullName: 'Quản lý KTX UED',
        username: 'manager.ued',
        password: 'ManagerPass@2026',
      },
    });
    expect(createMgr.status).toBe(201);
    const createdMgrBody = (await createMgr.json()) as { id: string; studentId: string };
    expect(createdMgrBody.studentId).toMatch(/^mgr-quan-ly-ktx-ued$/);
    managerId = createdMgrBody.id;

    // Creating a second Manager with the same fullName auto-generates a distinct suffix
    const createMgr2 = await req('/api/admin/managers', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        fullName: 'Quản lý KTX UED',
        password: 'ManagerPass@2026',
      },
    });
    expect(createMgr2.status).toBe(201);
    const createdMgr2Body = (await createMgr2.json()) as { id: string; studentId: string };
    expect(createdMgr2Body.studentId).toBe('mgr-quan-ly-ktx-ued-2');

    // Legacy MANAGER01 still logs in
    expect(
      (
        await req('/api/auth/login', {
          method: 'POST',
          json: { studentId: 'MANAGER01', password: 'LegacyMgr@2026' },
        })
      ).status
    ).toBe(200);

    // Auto-generated Manager logs in with generated code
    const loginMgr = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: createdMgrBody.studentId, password: 'ManagerPass@2026' },
    });
    expect(loginMgr.status).toBe(200);
    managerCookie = extractCookie(loginMgr);
  });

  it('3. Pending listing & image hidden until Manager approves; reject requires reason; edit resets to pending', async () => {
    const form = new FormData();
    form.append('purpose', 'listing');
    form.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'fan.png', { type: 'image/png' }));
    const upRes = await req('/api/files/upload', { method: 'POST', cookie: studentACookie, formData: form });
    expect(upRes.status).toBe(201);
    const imageId = ((await upRes.json()) as { file: { id: string } }).file.id;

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
    const listingId = ((await createRes.json()) as { id: string }).id;

    // Hidden from guests & other students
    expect((await req(`/api/listings/${listingId}`)).status).toBe(404);
    expect((await req(`/api/files/${imageId}`)).status).toBe(403);
    expect((await req(`/api/listings/${listingId}`, { cookie: studentBCookie })).status).toBe(404);

    // Reject without reason fails (400), with reason succeeds (200)
    expect(
      (
        await req(`/api/manager/listings/${listingId}/review`, {
          method: 'POST',
          cookie: managerCookie,
          json: { decision: 'rejected', reason: '' },
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(`/api/manager/listings/${listingId}/review`, {
          method: 'POST',
          cookie: managerCookie,
          json: { decision: 'rejected', reason: 'Cần bổ sung dung tích ấm.' },
        })
      ).status
    ).toBe(200);

    // Owner edits & resubmits -> pending, then Manager approves -> public
    expect(
      (
        await req(`/api/listings/${listingId}`, {
          method: 'PUT',
          cookie: studentACookie,
          json: {
            type: 'sell',
            title: 'Thanh lý ấm siêu tốc Sunhouse 1.8L',
            categoryId: 'cat-appliances',
            description: 'Ấm đun nước 1.8L, còn sạch đẹp tại KTX UED.',
            itemCondition: 'Còn tốt',
            pickupArea: 'KTX UED',
            price: 95000,
            attachmentIds: [imageId],
          },
        })
      ).status
    ).toBe(200);

    expect(
      (
        await req(`/api/manager/listings/${listingId}/review`, {
          method: 'POST',
          cookie: managerCookie,
          json: { decision: 'approved' },
        })
      ).status
    ).toBe(200);

    approvedListingId = listingId;
    expect((await req(`/api/listings/${listingId}`)).status).toBe(200);
    expect((await req(`/api/files/${imageId}`)).status).toBe(200);
  });

  it('4. Chat reuse, 3rd-party block, and private report evidence permissions', async () => {
    const c1 = await req('/api/conversations', {
      method: 'POST',
      cookie: studentBCookie,
      json: { listingId: approvedListingId },
    });
    expect(c1.status).toBe(201);
    const convId = ((await c1.json()) as { conversationId: string }).conversationId;

    const c2 = await req('/api/conversations', {
      method: 'POST',
      cookie: studentBCookie,
      json: { listingId: approvedListingId },
    });
    expect(((await c2.json()) as { conversationId: string }).conversationId).toBe(convId);

    expect((await req(`/api/conversations/${convId}/messages`, { cookie: studentCCookie })).status).toBe(403);
    expect((await req(`/api/conversations/${convId}/messages?before=1&limit=10`, { cookie: studentCCookie })).status).toBe(403);
    expect((await req(`/api/conversations/${convId}/read`, { method: 'POST', cookie: studentCCookie })).status).toBe(403);

    // Student B sends 5 messages -> Student A sees unreadCount = 5 in /unread-count and /conversations, sorted to top
    for (let i = 1; i <= 5; i++) {
      const mRes = await req(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        cookie: studentBCookie,
        json: { body: `Tin nhắn số ${i}` },
      });
      expect(mRes.status).toBe(201);
    }

    const unreadA1 = (await (await req('/api/conversations/unread-count', { cookie: studentACookie })).json()) as {
      unreadCount: number;
    };
    expect(unreadA1.unreadCount).toBe(5);
    // Student B (sender) does NOT have unread for own sent messages
    const unreadB1 = (await (await req('/api/conversations/unread-count', { cookie: studentBCookie })).json()) as {
      unreadCount: number;
    };
    expect(unreadB1.unreadCount).toBe(0);

    // Cursor pagination for Student A: latest 2 with markRead=0 keeps unreadCount=5, then before cursor loads older 2 -> 1 -> hasMore=false
    const pageLatest = (await (
      await req(`/api/conversations/${convId}/messages?limit=2&markRead=0`, { cookie: studentACookie })
    ).json()) as {
      messages: Array<{ seq: number; body: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(pageLatest.messages.map((m) => m.body)).toEqual(['Tin nhắn số 4', 'Tin nhắn số 5']);
    expect(pageLatest.hasMore).toBe(true);
    expect(pageLatest.nextCursor).toBeTruthy();

    const unreadStill5 = (await (await req('/api/conversations/unread-count', { cookie: studentACookie })).json()) as {
      unreadCount: number;
    };
    expect(unreadStill5.unreadCount).toBe(5);

    const pageOlder = (await (
      await req(`/api/conversations/${convId}/messages?limit=2&before=${pageLatest.nextCursor}`, {
        cookie: studentACookie,
      })
    ).json()) as {
      messages: Array<{ seq: number; body: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(pageOlder.messages.map((m) => m.body)).toEqual(['Tin nhắn số 2', 'Tin nhắn số 3']);
    expect(pageOlder.hasMore).toBe(true);

    const pageOldest = (await (
      await req(`/api/conversations/${convId}/messages?limit=2&before=${pageOlder.nextCursor}`, {
        cookie: studentACookie,
      })
    ).json()) as {
      messages: Array<{ seq: number; body: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(pageOldest.messages.map((m) => m.body)).toEqual(['Tin nhắn số 1']);
    expect(pageOldest.hasMore).toBe(false);
    expect(pageOldest.nextCursor).toBeNull();

    // Student A reads latest -> unreadCount drops to 0
    expect((await req(`/api/conversations/${convId}/read`, { method: 'POST', cookie: studentACookie })).status).toBe(200);
    const unreadA2 = (await (await req('/api/conversations/unread-count', { cookie: studentACookie })).json()) as {
      unreadCount: number;
    };
    expect(unreadA2.unreadCount).toBe(0);

    // Report with private video evidence
    const form = new FormData();
    form.append('purpose', 'evidence');
    form.append('file', new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], 'test.mp4', { type: 'video/mp4' }));
    const upRes = await req('/api/files/upload', { method: 'POST', cookie: studentBCookie, formData: form });
    expect(upRes.status).toBe(201);
    const evidenceId = ((await upRes.json()) as { file: { id: string } }).file.id;

    const repRes = await req('/api/reports', {
      method: 'POST',
      cookie: studentBCookie,
      json: {
        listingId: approvedListingId,
        issueType: 'Thiết bị hỏng / không hoạt động',
        description: 'Video quay test ấm cắm điện không vào nguồn.',
        attachmentIds: [evidenceId],
      },
    });
    expect(repRes.status).toBe(201);

    expect((await req(`/api/files/${evidenceId}`)).status).toBe(401);
    expect((await req(`/api/files/${evidenceId}`, { cookie: studentACookie })).status).toBe(403);
    expect((await req(`/api/files/${evidenceId}`, { cookie: studentBCookie })).status).toBe(200);
    expect((await req(`/api/files/${evidenceId}`, { cookie: managerCookie })).status).toBe(200);
  });

  it('5. Admin config (rename category, toggle area) updates /api/config & blocks disabled area; RBAC enforced', async () => {
    // Student cannot call manager or admin APIs; Manager cannot call admin APIs; Admin cannot call manager APIs or student-only POST
    expect((await req('/api/manager/students', { cookie: studentACookie })).status).toBe(403);
    expect((await req('/api/admin/categories', { cookie: studentACookie })).status).toBe(403);
    expect((await req('/api/admin/categories', { cookie: managerCookie })).status).toBe(200);
    expect((await req('/api/admin/managers', { cookie: managerCookie })).status).toBe(403);
    expect((await req('/api/manager/students', { cookie: adminCookie })).status).toBe(403);
    expect(
      (
        await req('/api/listings', {
          method: 'POST',
          cookie: adminCookie,
          json: {
            type: 'wanted',
            title: 'Admin không được đăng bài',
            categoryId: 'cat-books',
            description: 'Admin chỉ cấu hình hệ thống.',
            pickupArea: 'KTX UED',
          },
        })
      ).status
    ).toBe(403);

    // Admin renames a category and disables an area
    const renCat = await req('/api/admin/categories/cat-books', {
      method: 'PATCH',
      cookie: adminCookie,
      json: { name: 'Giáo trình & Tài liệu UED', sortOrder: 1, isActive: true },
    });
    expect(renCat.status).toBe(200);

    const disableArea = await req('/api/admin/pickup-areas/area-lien-chieu', {
      method: 'PATCH',
      cookie: adminCookie,
      json: { name: 'Liên Chiểu', sortOrder: 5, isActive: false },
    });
    expect(disableArea.status).toBe(200);

    // Public /api/config reflects changes
    const cfg = (await (await req('/api/config')).json()) as {
      categories: Array<{ id: string; name: string }>;
      pickupAreas: Array<{ id: string; isActive: boolean }>;
    };
    expect(cfg.categories.find((c) => c.id === 'cat-books')?.name).toBe('Giáo trình & Tài liệu UED');
    expect(cfg.pickupAreas.find((a) => a.id === 'area-lien-chieu')?.isActive).toBe(false);

    // Creating a new listing with disabled area is rejected (400)
    const badListing = await req('/api/listings', {
      method: 'POST',
      cookie: studentACookie,
      json: {
        type: 'wanted',
        title: 'Cần tìm giáo trình đại cương',
        categoryId: 'cat-books',
        description: 'Cần tìm sách giáo trình đại cương học kỳ mới.',
        pickupArea: 'Liên Chiểu',
        attachmentIds: [],
      },
    });
    expect(badListing.status).toBe(400);
  });

  it('6. Manager locks & unlocks a student (revoking session & blocking login), cannot lock Manager/Admin', async () => {
    // Manager cannot lock another Manager or Admin
    expect(
      (
        await req(`/api/manager/students/${managerId}/lock`, {
          method: 'PATCH',
          cookie: managerCookie,
          json: { locked: true, reason: 'Thử khóa manager' },
        })
      ).status
    ).toBe(403);

    // Manager searches students and sees studentId
    const searchRes = await req('/api/manager/students?q=0001202603', { cookie: managerCookie });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as { students: Array<{ id: string; studentId: string }> };
    expect(searchBody.students.length).toBe(1);
    expect(searchBody.students[0].studentId).toBe('0001202603');

    // Lock Student C
    const lockRes = await req(`/api/manager/students/${studentCId}/lock`, {
      method: 'PATCH',
      cookie: managerCookie,
      json: { locked: true, reason: 'Vi phạm quy định đăng tin thử nghiệm.' },
    });
    expect(lockRes.status).toBe(200);

    // Student C's existing session is immediately revoked
    const meAfterLock = (await (await req('/api/auth/me', { cookie: studentCCookie })).json()) as { user: unknown };
    expect(meAfterLock.user).toBeNull();

    // Student C cannot log in while locked
    const loginLocked = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202603', password: 'Password123!' },
    });
    expect(loginLocked.status).toBe(403);

    // Unlock Student C -> login works again
    expect(
      (
        await req(`/api/manager/students/${studentCId}/lock`, {
          method: 'PATCH',
          cookie: managerCookie,
          json: { locked: false },
        })
      ).status
    ).toBe(200);

    const loginUnlocked = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202603', password: 'Password123!' },
    });
    expect(loginUnlocked.status).toBe(200);
  });

  it('7. Extensible listing types: create, enforce pricingRule, lock rule & delete when used, disable keeps old listings filterable', async () => {
    // Admin creates an unused type and deletes it
    const unusedRes = await req('/api/admin/listing-types', {
      method: 'POST',
      cookie: adminCookie,
      json: { displayName: 'Nháp xóa thử', pricingRule: 'wanted_budget', sortOrder: 99, isActive: true },
    });
    expect(unusedRes.status).toBe(201);
    const unusedCode = ((await unusedRes.json()) as { code: string }).code;
    expect((await req(`/api/admin/listing-types/${unusedCode}`, { method: 'DELETE', cookie: adminCookie })).status).toBe(200);

    // Admin creates a custom free_zero type
    const customRes = await req('/api/admin/listing-types', {
      method: 'POST',
      cookie: adminCookie,
      json: { displayName: 'Chia sẻ cuối kỳ', pricingRule: 'free_zero', sortOrder: 4, isActive: true },
    });
    expect(customRes.status).toBe(201);
    const customCode = ((await customRes.json()) as { code: string }).code;

    // Student A uploads an image & posts with customCode
    const form = new FormData();
    form.append('purpose', 'listing');
    form.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'share.png', { type: 'image/png' }));
    const imgId = ((await (await req('/api/files/upload', { method: 'POST', cookie: studentACookie, formData: form })).json()) as { file: { id: string } }).file.id;

    const postRes = await req('/api/listings', {
      method: 'POST',
      cookie: studentACookie,
      json: {
        type: customCode,
        title: 'Chia sẻ giáo trình cuối kỳ',
        categoryId: 'cat-books',
        description: 'Tặng lại giáo trình cuối kỳ cho bạn khóa dưới.',
        itemCondition: 'Còn tốt',
        pickupArea: 'KTX UED',
        attachmentIds: [imgId],
      },
    });
    expect(postRes.status).toBe(201);
    const customListingId = ((await postRes.json()) as { id: string }).id;

    // Manager approves it
    expect(
      (
        await req(`/api/manager/listings/${customListingId}/review`, {
          method: 'POST',
          cookie: managerCookie,
          json: { decision: 'approved' },
        })
      ).status
    ).toBe(200);

    // Admin CANNOT delete or change pricingRule of used type (409)
    expect((await req(`/api/admin/listing-types/${customCode}`, { method: 'DELETE', cookie: adminCookie })).status).toBe(409);
    expect(
      (
        await req(`/api/admin/listing-types/${customCode}`, {
          method: 'PATCH',
          cookie: adminCookie,
          json: { displayName: 'Chia sẻ cuối kỳ', pricingRule: 'sell_price', sortOrder: 4, isActive: true },
        })
      ).status
    ).toBe(409);

    // Admin disables customCode -> old listing still appears and can be filtered, new listing is blocked (400)
    expect(
      (
        await req(`/api/admin/listing-types/${customCode}`, {
          method: 'PATCH',
          cookie: adminCookie,
          json: { displayName: 'Chia sẻ cuối kỳ (cũ)', sortOrder: 4, isActive: false },
        })
      ).status
    ).toBe(200);

    const filtered = (await (await req(`/api/listings?type=${customCode}`)).json()) as {
      listings: Array<{ id: string; price: number; typeName: string; pricingRule: string }>;
    };
    expect(filtered.listings.length).toBe(1);
    expect(filtered.listings[0].price).toBe(0);
    expect(filtered.listings[0].pricingRule).toBe('free_zero');

    const blockedNew = await req('/api/listings', {
      method: 'POST',
      cookie: studentACookie,
      json: {
        type: customCode,
        title: 'Thử đăng bằng loại đã tắt',
        categoryId: 'cat-books',
        description: 'Không được phép đăng mới khi loại đã tắt.',
        itemCondition: 'Còn tốt',
        pickupArea: 'KTX UED',
        attachmentIds: [imgId],
      },
    });
    expect(blockedNew.status).toBe(400);
  });

  it('8. Forgot password: Admin->Manager reset code & Student email-verified blocked from Manager reset', async () => {
    // Admin sets supportContact
    expect(
      (
        await req('/api/admin/support-contact', {
          method: 'PUT',
          cookie: adminCookie,
          json: { supportContact: 'Zalo 0900000000' },
        })
      ).status
    ).toBe(200);
    const cfg = (await (await req('/api/config')).json()) as { supportContact: string };
    expect(cfg.supportContact).toBe('Zalo 0900000000');

    // RBAC: Student cannot issue reset code; Manager cannot issue for Manager; Admin cannot issue for Student
    expect((await req(`/api/manager/students/${studentCId}/reset-code`, { method: 'POST', cookie: studentACookie })).status).toBe(403);
    expect((await req(`/api/manager/students/${managerId}/reset-code`, { method: 'POST', cookie: managerCookie })).status).toBe(403);
    expect((await req(`/api/admin/managers/${studentCId}/reset-code`, { method: 'POST', cookie: adminCookie })).status).toBe(404);

    // Email-verified student (Student C) is blocked from Manager legacy reset API (403)
    expect((await req(`/api/manager/students/${studentCId}/reset-code`, { method: 'POST', cookie: managerCookie })).status).toBe(403);
    expect((await req(`/api/manager/students/${studentCId}/force-reset-password`, { method: 'POST', cookie: managerCookie })).status).toBe(403);

    // Admin issues reset code for Manager -> test 5 wrong attempts, 6-digit code login block, then successful reset & old session revocation
    const mgrIssue1 = await req(`/api/admin/managers/${managerId}/reset-code`, {
      method: 'POST',
      cookie: adminCookie,
    });
    expect(mgrIssue1.status).toBe(200);
    const mgrCode1 = ((await mgrIssue1.json()) as { code: string }).code;
    expect(mgrCode1).toMatch(/^\d{6}$/);

    // 6-digit code CANNOT be used at normal /api/auth/login
    expect(
      (await req('/api/auth/login', { method: 'POST', json: { studentId: 'mgr-quan-ly-ktx-ued', password: mgrCode1 } })).status
    ).toBe(401);

    // 5 wrong attempts invalidate mgrCode1
    for (let i = 0; i < 5; i++) {
      const bad = await req('/api/auth/reset-password/verify', {
        method: 'POST',
        json: { identifier: 'mgr-quan-ly-ktx-ued', code: mgrCode1 === '999999' ? '000000' : '999999' },
      });
      expect(bad.status).toBe(400);
    }
    expect(
      (await req('/api/auth/reset-password/verify', { method: 'POST', json: { identifier: 'mgr-quan-ly-ktx-ued', code: mgrCode1 } })).status
    ).toBe(400);

    // Admin issues fresh code for Manager -> Manager resets password -> old session revoked
    const mgrIssue = await req(`/api/admin/managers/${managerId}/reset-code`, {
      method: 'POST',
      cookie: adminCookie,
    });
    expect(mgrIssue.status).toBe(200);
    const mgrCode = ((await mgrIssue.json()) as { code: string }).code;
    const mgrVer = await req('/api/auth/reset-password/verify', {
      method: 'POST',
      json: { identifier: 'mgr-quan-ly-ktx-ued', code: mgrCode },
    });
    expect(mgrVer.status).toBe(200);
    const mgrToken = ((await mgrVer.json()) as { resetToken: string }).resetToken;
    expect(
      (
        await req('/api/auth/reset-password/confirm', {
          method: 'POST',
          json: {
            resetToken: mgrToken,
            newPassword: 'MgrNewPass@2026',
            confirmPassword: 'MgrNewPass@2026',
          },
        })
      ).status
    ).toBe(200);

    // Reusing mgrCode fails
    expect(
      (await req('/api/auth/reset-password/verify', { method: 'POST', json: { identifier: 'mgr-quan-ly-ktx-ued', code: mgrCode } })).status
    ).toBe(400);

    // Old managerCookie session was revoked!
    const oldMe = (await (await req('/api/auth/me', { cookie: managerCookie })).json()) as { user: unknown };
    expect(oldMe.user).toBeNull();
  });

  it('9. Item conditions CRUD, migration preservation, disabled condition edit retention, and Manager rename', async () => {
    // Seeded 4 item conditions appear in /api/config
    const cfg = (await (await req('/api/config')).json()) as {
      itemConditions: Array<{ id: string; name: string; isActive: boolean }>;
    };
    expect(cfg.itemConditions.map((c) => c.name)).toEqual([
      'Mới 99%',
      'Còn tốt',
      'Đã qua sử dụng',
      'Cần sửa nhẹ',
    ]);

    // Non-admin blocked from Admin item-conditions and manager rename
    expect((await req('/api/admin/item-conditions', { cookie: studentACookie })).status).toBe(403);
    expect(
      (
        await req(`/api/admin/managers/${managerId}`, {
          method: 'PATCH',
          cookie: studentACookie,
          json: { fullName: 'Hack' },
        })
      ).status
    ).toBe(403);

    // Admin adds & deletes an unused condition
    const addUnused = await req('/api/admin/item-conditions', {
      method: 'POST',
      cookie: adminCookie,
      json: { name: 'Tình trạng nháp', sortOrder: 99, isActive: true },
    });
    expect(addUnused.status).toBe(201);
    const unusedCondId = ((await addUnused.json()) as { id: string }).id;
    expect((await req(`/api/admin/item-conditions/${unusedCondId}`, { method: 'DELETE', cookie: adminCookie })).status).toBe(200);

    // Trying to delete 'Còn tốt' (used by approvedListingId) fails with 409
    expect((await req('/api/admin/item-conditions/cond-con-tot', { method: 'DELETE', cookie: adminCookie })).status).toBe(409);

    // Admin disables 'Còn tốt' -> new listing using 'Còn tốt' is blocked (400), old listing keeps working
    expect(
      (
        await req('/api/admin/item-conditions/cond-con-tot', {
          method: 'PATCH',
          cookie: adminCookie,
          json: { name: 'Còn tốt', sortOrder: 2, isActive: false },
        })
      ).status
    ).toBe(200);

    const form = new FormData();
    form.append('purpose', 'listing');
    form.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'x.png', { type: 'image/png' }));
    const imgId = ((await (await req('/api/files/upload', { method: 'POST', cookie: studentACookie, formData: form })).json()) as { file: { id: string } }).file.id;

    expect(
      (
        await req('/api/listings', {
          method: 'POST',
          cookie: studentACookie,
          json: {
            type: 'sell',
            title: 'Thử tình trạng đã tắt',
            categoryId: 'cat-books',
            description: 'Không cho chọn tình trạng đã tắt.',
            itemCondition: 'Còn tốt',
            pickupArea: 'KTX UED',
            price: 50000,
            attachmentIds: [imgId],
          },
        })
      ).status
    ).toBe(400);

    // Editing old listing keeping 'Còn tốt' still succeeds
    const oldListing = (await (await req(`/api/listings/${approvedListingId}`)).json()) as {
      listing: { images: Array<{ id: string }> };
    };
    expect(
      (
        await req(`/api/listings/${approvedListingId}`, {
          method: 'PUT',
          cookie: studentACookie,
          json: {
            type: 'sell',
            title: 'Thanh lý ấm siêu tốc Sunhouse 1.8L (đã sửa)',
            categoryId: 'cat-appliances',
            description: 'Vẫn giữ nguyên tình trạng cũ đã tắt khi sửa nội dung khác.',
            itemCondition: 'Còn tốt',
            pickupArea: 'KTX UED',
            price: 90000,
            attachmentIds: oldListing.listing.images.map((i) => i.id),
          },
        })
      ).status
    ).toBe(200);

    // Admin renames Manager -> Manager login code stays stable and Manager logs in with new fullName
    const renMgr = await req(`/api/admin/managers/${managerId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      json: { fullName: 'Quản lý KTX Đã Đổi Tên' },
    });
    expect(renMgr.status).toBe(200);

    const mgrLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'mgr-quan-ly-ktx-ued', password: 'MgrNewPass@2026' },
    });
    expect(mgrLogin.status).toBe(200);
    const mgrUser = ((await mgrLogin.json()) as { user: { fullName: string; studentId: string } }).user;
    expect(mgrUser.fullName).toBe('Quản lý KTX Đã Đổi Tên');
    expect(mgrUser.studentId).toBe('mgr-quan-ly-ktx-ued');
  });

  it('10. Student (session cookie, 60m idle, 24h max) & Admin/Manager (30m idle, 8h max) session policy & Admin Overview API', async () => {
    // Both Student and Admin/Manager set session cookie (no Max-Age)
    const stuLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202601', password: 'NewPassword123!' },
    });
    const stuSetCookie = stuLogin.headers.get('set-cookie') || '';
    expect(stuSetCookie).not.toContain('Max-Age=');
    const freshStudentCookie = extractCookie(stuLogin);

    // Verify Student session expires_at <= 24h, passive unread-count poll does NOT extend last_active_at, and 61m idle expires it
    const stuSessRow = sqlite
      .prepare(
        `SELECT s.id, s.expires_at, s.created_at, s.last_active_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE u.student_id = '0001202601'
         ORDER BY s.created_at DESC LIMIT 1`
      )
      .get() as { id: string; expires_at: string; created_at: string; last_active_at: string };
    const stuTtlDiffMs = new Date(stuSessRow.expires_at).getTime() - new Date(stuSessRow.created_at).getTime();
    expect(stuTtlDiffMs).toBeGreaterThan(23 * 3600 * 1000);
    expect(stuTtlDiffMs).toBeLessThanOrEqual(24 * 3600 * 1000 + 1000);

    await req('/api/conversations/unread-count', { cookie: freshStudentCookie });
    const afterPassivePoll = sqlite
      .prepare('SELECT last_active_at FROM sessions WHERE id = ?')
      .get(stuSessRow.id) as { last_active_at: string };
    expect(afterPassivePoll.last_active_at).toBe(stuSessRow.last_active_at);

    const past61m = new Date(Date.now() - 61 * 60 * 1000).toISOString();
    sqlite.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(past61m, stuSessRow.id);
    const stuMeIdle = (await (await req('/api/auth/me', { cookie: freshStudentCookie })).json()) as { user: unknown };
    expect(stuMeIdle.user).toBeNull();

    const admLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'ADMIN01', password: 'AdminTestPass@2026' },
    });
    const admSetCookie = admLogin.headers.get('set-cookie') || '';
    expect(admSetCookie).not.toContain('Max-Age=');
    const freshAdminCookie = extractCookie(admLogin);

    const mgrLoginForOverview = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'mgr-quan-ly-ktx-ued', password: 'MgrNewPass@2026' },
    });
    const freshMgrCookieForOv = extractCookie(mgrLoginForOverview);

    // Admin overview works for admin and blocks manager/student (403)
    expect((await req('/api/admin/overview?range=7d', { cookie: studentACookie })).status).toBe(403);
    expect((await req('/api/admin/overview?range=7d', { cookie: freshMgrCookieForOv })).status).toBe(403);
    const ovRes = await req('/api/admin/overview?range=7d', { cookie: freshAdminCookie });
    expect(ovRes.status).toBe(200);
    const ov = (await ovRes.json()) as {
      students: { total: number; active: number; locked: number };
      managers: { total: number };
      listings: { total: number };
      reports: { total: number };
      series: Array<{ date: string; newListings: number; newStudents: number }>;
    };
    expect(ov.students.total).toBe(3);
    expect(ov.managers.total).toBeGreaterThanOrEqual(2);
    expect(ov.series.length).toBe(7);

    // Passive /api/auth/me does NOT extend last_active_at
    const beforeMe = sqlite
      .prepare("SELECT id, last_active_at FROM sessions WHERE user_id = 'admin-1' ORDER BY created_at DESC LIMIT 1")
      .get() as { id: string; last_active_at: string };
    await req('/api/auth/me', { cookie: freshAdminCookie });
    const afterMe = sqlite
      .prepare('SELECT last_active_at FROM sessions WHERE id = ?')
      .get(beforeMe.id) as { last_active_at: string };
    expect(afterMe.last_active_at).toBe(beforeMe.last_active_at);

    // Simulate 31 minutes idle -> session is expired & deleted
    const past31m = new Date(Date.now() - 31 * 60 * 1000).toISOString();
    sqlite.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(past31m, beforeMe.id);
    const meIdle = (await (await req('/api/auth/me', { cookie: freshAdminCookie })).json()) as { user: unknown };
    expect(meIdle.user).toBeNull();
    expect((await req('/api/admin/overview', { cookie: freshAdminCookie })).status).toBe(401);

    // Logout revokes session on server
    const admLogin2 = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'ADMIN01', password: 'AdminTestPass@2026' },
    });
    const cookie2 = extractCookie(admLogin2);
    const outRes = await req('/api/auth/logout', { method: 'POST', cookie: cookie2 });
    expect(outRes.status).toBe(200);
    expect((await req('/api/admin/overview', { cookie: cookie2 })).status).toBe(401);
  });

  it('11. Manager Students stats, accent-insensitive Vietnamese search, combined filters, & pagination', async () => {
    const mgrLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'mgr-quan-ly-ktx-ued', password: 'MgrNewPass@2026' },
    });
    const freshMgrCookie = extractCookie(mgrLogin);

    // Unaccented search 'nguyen minh anh' finds 'Nguyễn Minh Anh'
    const resUnaccented = (await (
      await req('/api/manager/students?q=nguyen%20minh%20anh', { cookie: freshMgrCookie })
    ).json()) as {
      stats: { total: number; active: number; locked: number };
      pagination: { filteredTotal: number };
      students: Array<{ studentId: string; fullName: string }>;
    };
    expect(resUnaccented.stats.total).toBe(3);
    expect(resUnaccented.pagination.filteredTotal).toBe(1);
    expect(resUnaccented.students[0].studentId).toBe('0001202601');

    // Filter by className=__unset__ returns Student B & C (2 students), while stats.total stays 3
    const resUnset = (await (
      await req('/api/manager/students?className=__unset__&pageSize=1&page=2&sort=oldest', {
        cookie: freshMgrCookie,
      })
    ).json()) as {
      stats: { total: number };
      pagination: { page: number; totalPages: number; filteredTotal: number };
      students: Array<{ studentId: string }>;
    };
    expect(resUnset.stats.total).toBe(3);
    expect(resUnset.pagination.filteredTotal).toBe(2);
    expect(resUnset.pagination.totalPages).toBe(2);
    expect(resUnset.pagination.page).toBe(2);
    expect(resUnset.students.length).toBe(1);

    // Empty result when combining mismatched filters
    const resEmpty = (await (
      await req('/api/manager/students?q=khongtontai&status=locked', { cookie: freshMgrCookie })
    ).json()) as {
      stats: { total: number };
      pagination: { filteredTotal: number };
      students: unknown[];
    };
    expect(resEmpty.stats.total).toBe(3);
    expect(resEmpty.pagination.filteredTotal).toBe(0);
    expect(resEmpty.students.length).toBe(0);
  });

  it('12. Manager can CRUD all 4 listing config sections & Admin sees changes; Manager blocked from Admin-only APIs', async () => {
    const mgrLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'mgr-quan-ly-ktx-ued', password: 'MgrNewPass@2026' },
    });
    const freshMgrCookie = extractCookie(mgrLogin);

    // Manager is blocked from Admin-only routes
    expect((await req('/api/admin/overview', { cookie: freshMgrCookie })).status).toBe(403);
    expect((await req('/api/admin/managers', { cookie: freshMgrCookie })).status).toBe(403);
    expect((await req('/api/admin/support-contact', { cookie: freshMgrCookie })).status).toBe(403);

    // Student is blocked from config routes
    expect((await req('/api/admin/categories', { cookie: studentACookie })).status).toBe(403);
    expect((await req('/api/admin/listing-types', { cookie: studentACookie })).status).toBe(403);

    // Manager creates item in all 4 config sections
    const ltCreate = await req('/api/admin/listing-types', {
      method: 'POST',
      cookie: freshMgrCookie,
      json: { displayName: 'Nhượng phòng trọ', pricingRule: 'sell_price', sortOrder: 12, isActive: true },
    });
    expect(ltCreate.status).toBe(201);
    const ltCode = ((await ltCreate.json()) as { code: string }).code;

    const catCreate = await req('/api/admin/categories', {
      method: 'POST',
      cookie: freshMgrCookie,
      json: { name: 'Nhạc cụ sinh viên', sortOrder: 12, isActive: true },
    });
    expect(catCreate.status).toBe(201);
    const catId = ((await catCreate.json()) as { id: string }).id;

    const condCreate = await req('/api/admin/item-conditions', {
      method: 'POST',
      cookie: freshMgrCookie,
      json: { name: 'Như mới 99%', sortOrder: 12, isActive: true },
    });
    expect(condCreate.status).toBe(201);
    const condId = ((await condCreate.json()) as { id: string }).id;

    const areaCreate = await req('/api/admin/pickup-areas', {
      method: 'POST',
      cookie: freshMgrCookie,
      json: { name: 'Cổng chính UED', sortOrder: 12, isActive: true },
    });
    expect(areaCreate.status).toBe(201);
    const areaId = ((await areaCreate.json()) as { id: string }).id;

    // Admin immediately sees all 4 items created by Manager
    const admCats = (await (await req('/api/admin/categories', { cookie: adminCookie })).json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    expect(admCats.categories.some((c) => c.id === catId && c.name === 'Nhạc cụ sinh viên')).toBe(true);

    // Manager deletes unused config items cleanly
    expect((await req(`/api/admin/listing-types/${ltCode}`, { method: 'DELETE', cookie: freshMgrCookie })).status).toBe(200);
    expect((await req(`/api/admin/categories/${catId}`, { method: 'DELETE', cookie: freshMgrCookie })).status).toBe(200);
    expect((await req(`/api/admin/item-conditions/${condId}`, { method: 'DELETE', cookie: freshMgrCookie })).status).toBe(200);
    expect((await req(`/api/admin/pickup-areas/${areaId}`, { method: 'DELETE', cookie: freshMgrCookie })).status).toBe(200);
  });

  it('13. Manager issue_code vs force_reset_password flows + audit logs + lock preservation', async () => {
    const mgrLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: 'mgr-quan-ly-ktx-ued', password: 'MgrNewPass@2026' },
    });
    const freshMgrCookie = extractCookie(mgrLogin);

    // Seed legacy OCR student (email_verified = 0, card_verified = 1) to test controlled transition gating
    const legacyHash = await hashPassword('LegacyOcr@123');
    const legacyId = 'legacy-ocr-student-1';
    const nowLegacy = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO users (id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at, email_verified, is_demo, is_locked, created_at, updated_at)
         VALUES (?, '0001202699', NULL, 'Sinh viên OCR cũ', ?, 'student', 1, ?, 0, 0, 0, ?, ?)`
      )
      .run(legacyId, legacyHash, nowLegacy, nowLegacy, nowLegacy);

    const legLogin1 = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202699', password: 'LegacyOcr@123' },
    });
    expect(legLogin1.status).toBe(200);
    const legCookie1 = extractCookie(legLogin1);

    // Student cannot call force-reset-password
    expect(
      (
        await req(`/api/manager/students/${legacyId}/force-reset-password`, {
          method: 'POST',
          cookie: legCookie1,
        })
      ).status
    ).toBe(403);

    // When LEGACY_STUDENT_RESET_ENABLED = 'false', even legacy unverified student gets 403
    env.LEGACY_STUDENT_RESET_ENABLED = 'false';
    expect(
      (
        await req(`/api/manager/students/${legacyId}/reset-code`, {
          method: 'POST',
          cookie: freshMgrCookie,
        })
      ).status
    ).toBe(403);
    env.LEGACY_STUDENT_RESET_ENABLED = 'true';

    // A. Issue reset code only for legacy OCR account -> old session & old password still work until reset confirm
    const issueRes = await req(`/api/manager/students/${legacyId}/reset-code`, {
      method: 'POST',
      cookie: freshMgrCookie,
    });
    expect(issueRes.status).toBe(200);
    const meStillOk = (await (await req('/api/auth/me', { cookie: legCookie1 })).json()) as {
      user: { id: string } | null;
    };
    expect(meStillOk.user?.id).toBe(legacyId);

    // B. Force reset immediately for legacy OCR account -> invalidates old password, revokes all sessions, issues new 6-digit code
    const forceRes = await req(`/api/manager/students/${legacyId}/force-reset-password`, {
      method: 'POST',
      cookie: freshMgrCookie,
    });
    expect(forceRes.status).toBe(200);
    const forceData = (await forceRes.json()) as { code: string };
    expect(forceData.code).toMatch(/^\d{6}$/);

    // Old session is immediately revoked
    const meRevoked = (await (await req('/api/auth/me', { cookie: legCookie1 })).json()) as {
      user: unknown;
    };
    expect(meRevoked.user).toBeNull();

    // Old password login is immediately rejected (403 PASSWORD_RESET_REQUIRED)
    const oldPwLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202699', password: 'LegacyOcr@123' },
    });
    expect(oldPwLogin.status).toBe(403);

    // Re-issuing a code does not restore old password
    const reissueRes = await req(`/api/manager/students/${legacyId}/reset-code`, {
      method: 'POST',
      cookie: freshMgrCookie,
    });
    expect(reissueRes.status).toBe(200);
    const reissueCode = ((await reissueRes.json()) as { code: string }).code;

    // Old force-reset code is now revoked, only new reissued code works
    const verifyOldCode = await req('/api/auth/reset-password/verify', {
      method: 'POST',
      json: { identifier: '0001202699', code: forceData.code },
    });
    expect(verifyOldCode.status).toBe(400);

    const verifyNewCode = await req('/api/auth/reset-password/verify', {
      method: 'POST',
      json: { identifier: '0001202699', code: reissueCode },
    });
    expect(verifyNewCode.status).toBe(200);
    const resetToken = ((await verifyNewCode.json()) as { resetToken: string }).resetToken;

    const confirmRes = await req('/api/auth/reset-password/confirm', {
      method: 'POST',
      json: {
        resetToken,
        newPassword: 'StudentNewPass@456',
        confirmPassword: 'StudentNewPass@456',
      },
    });
    expect(confirmRes.status).toBe(200);

    // New password logs in successfully
    const newPwLogin = await req('/api/auth/login', {
      method: 'POST',
      json: { studentId: '0001202699', password: 'StudentNewPass@456' },
    });
    expect(newPwLogin.status).toBe(200);

    // Force reset on a locked legacy student preserves is_locked = 1
    await req(`/api/manager/students/${legacyId}/lock`, {
      method: 'PATCH',
      cookie: freshMgrCookie,
      json: { locked: true, reason: 'Kiểm tra giữ trạng thái khóa khi reset' },
    });
    const forceLockedRes = await req(`/api/manager/students/${legacyId}/force-reset-password`, {
      method: 'POST',
      cookie: freshMgrCookie,
    });
    expect(forceLockedRes.status).toBe(200);
    const lockedRow = sqlite
      .prepare('SELECT is_locked, password_hash FROM users WHERE id = ?')
      .get(legacyId) as { is_locked: number; password_hash: string };
    expect(lockedRow.is_locked).toBe(1);
    expect(lockedRow.password_hash).toBe('PASSWORD_RESET_REQUIRED');

    // Unlock student back & restore studentACookie check
    await req(`/api/manager/students/${legacyId}/lock`, {
      method: 'PATCH',
      cookie: freshMgrCookie,
      json: { locked: false },
    });
    // Also clean up password_hash of legacy student if needed later (leave separate from studentA)
    const stuACheck = (await (await req('/api/auth/me', { cookie: studentACookie })).json()) as {
      user: { id: string } | null;
    };
    expect(stuACheck.user).not.toBeNull();

    // Audit logs recorded both issue_code and force_reset for legacyId
    const audits = sqlite
      .prepare(
        'SELECT actor_id, target_user_id, action_type FROM password_reset_audit_logs WHERE target_user_id = ? ORDER BY created_at ASC'
      )
      .all(legacyId) as Array<{ actor_id: string; target_user_id: string; action_type: string }>;
    expect(audits.some((a) => a.action_type === 'issue_code')).toBe(true);
    expect(audits.filter((a) => a.action_type === 'force_reset').length).toBe(2);
  });

  it('14. Email-only registration OTP, concurrency guard, cross-purpose isolation & non-enumeration', async () => {
    // When EMAIL_VERIFICATION_ENABLED is not enabled, /register/email-code returns 503
    const disabledRes = await req('/api/auth/register/email-code', {
      method: 'POST',
      json: { studentId: '0009998888' },
    });
    expect(disabledRes.status).toBe(503);

    // Non-digit studentId is rejected strictly
    expect(
      (
        await req('/api/auth/register/email-code', {
          method: 'POST',
          json: { studentId: 'SV999888' },
        })
      ).status
    ).toBe(400);

    // Enable in-memory Redis + Email Test Sender + server secrets for verification testing
    const kv = new Map<string, { val: string; expMs: number | null }>();
    const lists = new Map<string, string[]>();
    const sentEmails: Array<{ to: string; otp: string; dedupeKey: string }> = [];

    const createMockRedis = () => ({
      async exec(commands: unknown[][]) {
        return commands.map((cmd) => {
          const op = String(cmd[0]).toUpperCase();
          if (op === 'PING') return 'PONG';
          if (op === 'EVAL') {
            const script = String(cmd[1]);
            const key = String(cmd[3]);
            const arg1 = String(cmd[4]);
            if (script.includes('INCR')) {
              const now = Date.now();
              const cur = kv.get(key);
              if (!cur || (cur.expMs !== null && cur.expMs <= now)) {
                const ttl = Number(arg1);
                kv.set(key, { val: '1', expMs: now + ttl * 1000 });
                return [1, ttl];
              }
              const next = (Number(cur.val) || 0) + 1;
              kv.set(key, { val: String(next), expMs: cur.expMs });
              const remTtl = cur.expMs ? Math.max(1, Math.ceil((cur.expMs - now) / 1000)) : Number(arg1);
              return [next, remTtl];
            }
            // release lock
            const cur = kv.get(key);
            if (cur && cur.val === arg1) {
              kv.delete(key);
              return 1;
            }
            return 0;
          }
          if (op === 'GET') {
            const cur = kv.get(String(cmd[1]));
            if (!cur || (cur.expMs !== null && cur.expMs <= Date.now())) return null;
            return cur.val;
          }
          if (op === 'TTL') {
            const cur = kv.get(String(cmd[1]));
            if (!cur || cur.expMs === null) return -1;
            return Math.max(0, Math.ceil((cur.expMs - Date.now()) / 1000));
          }
          if (op === 'DEL') {
            kv.delete(String(cmd[1]));
            return 1;
          }
          if (op === 'LPUSH') {
            const k = String(cmd[1]);
            const arr = lists.get(k) || [];
            arr.unshift(String(cmd[2]));
            lists.set(k, arr);
            return arr.length;
          }
          if (op === 'RPOP') {
            const k = String(cmd[1]);
            const arr = lists.get(k) || [];
            return arr.pop() ?? null;
          }
          if (op === 'SET') {
            const k = String(cmd[1]);
            const v = String(cmd[2]);
            const ttlMs = Number(cmd[5] || 30000);
            const cur = kv.get(k);
            if (cur && (cur.expMs === null || cur.expMs > Date.now())) {
              return null;
            }
            kv.set(k, { val: v, expMs: Date.now() + ttlMs });
            return 'OK';
          }
          return null;
        });
      },
    });

    setRedisTestRunner(createMockRedis());
    setEmailTestSender(async (mail) => {
      sentEmails.push(mail);
      return { ok: true, messageId: `mock-msg-${sentEmails.length}` };
    });

    env.EMAIL_VERIFICATION_ENABLED = 'true';
    env.EMAIL_DOMAIN = 'ued.udn.vn';
    env.EMAIL_DAILY_QUOTA = '90';
    env.REGISTRATION_OTP_SECRET = 'test-reg-otp-secret';
    env.QUEUE_ENCRYPTION_KEY = 'test-queue-aes-secret';
    env.RESET_CODE_SECRET = 'test-reset-secret';

    try {
      // Request OTP for new student ID with leading zeros -> reconstructs 0009998888@ued.udn.vn
      const sendRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0009998888' },
      });
      expect(sendRes.status).toBe(202);
      const sendData = (await sendRes.json()) as {
        jobId: string;
        schoolEmail: string;
        status: string;
      };
      expect(sendData.schoolEmail).toBe('0009998888@ued.udn.vn');
      expect(sendData.status).toBe('accepted');
      expect(sentEmails.length).toBe(1);
      expect(sentEmails[0].to).toBe('0009998888@ued.udn.vn');
      const firstOtp = sentEmails[0].otp;
      expect(firstOtp).toMatch(/^\d{6}$/);

      // Plaintext OTP must NEVER appear in background_jobs.encrypted_payload
      const jobRow = sqlite
        .prepare('SELECT encrypted_payload, status, provider_message_id FROM background_jobs WHERE id = ?')
        .get(sendData.jobId) as { encrypted_payload: string; status: string; provider_message_id: string };
      expect(jobRow.status).toBe('accepted');
      expect(jobRow.provider_message_id).toBe('mock-msg-1');
      expect(jobRow.encrypted_payload).not.toContain(firstOtp);
      expect(jobRow.encrypted_payload).not.toContain('0009998888@ued.udn.vn');

      // Resending too quickly hits 60s cooldown (429 + Retry-After)
      const cooldownRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0009998888' },
      });
      expect(cooldownRes.status).toBe(429);
      expect(cooldownRes.headers.get('retry-after')).toBeTruthy();

      // Clear cooldown key to simulate 60s elapsed -> resend invalidates firstOtp
      kv.delete('limit:otp:cooldown:0009998888@ued.udn.vn');
      const sendRes2 = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0009998888' },
      });
      expect(sendRes2.status).toBe(202);
      expect(sentEmails.length).toBe(2);
      const activeOtp = sentEmails[1].otp;

      // Old OTP is revoked & fails
      const tryOldOtp = await req('/api/auth/register', {
        method: 'POST',
        json: {
          fullName: 'Sinh viên Email',
          studentId: '0009998888',
          password: 'EmailUser@2026',
          confirmPassword: 'EmailUser@2026',
          emailCode: firstOtp === activeOtp ? '000000' : firstOtp,
        },
      });
      expect(tryOldOtp.status).toBe(400);

      // Simulate 5 wrong concurrent OTP attempts -> lock code after 5
      await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          req('/api/auth/register', {
            method: 'POST',
            headers: { 'cf-connecting-ip': `10.1.0.${i + 1}` },
            json: {
              fullName: 'Sinh viên Email',
              studentId: '0009998888',
              password: 'EmailUser@2026',
              confirmPassword: 'EmailUser@2026',
              emailCode: '999999',
            },
          })
        )
      );

      // Even the correct OTP fails once failed_attempts reached 5
      const lockedOtpRes = await req('/api/auth/register', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.1.0.99' },
        json: {
          fullName: 'Sinh viên Email',
          studentId: '0009998888',
          password: 'EmailUser@2026',
          confirmPassword: 'EmailUser@2026',
          emailCode: activeOtp,
        },
      });
      expect(lockedOtpRes.status).toBe(400);

      // Issue fresh 3rd OTP & test concurrent duplicate registration
      kv.delete('limit:otp:cooldown:0009998888@ued.udn.vn');
      const sendRes3 = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0009998888' },
      });
      expect(sendRes3.status).toBe(202);
      const freshOtp = sentEmails[2].otp;

      // Cross-purpose isolation: registration OTP cannot be used in forgot-password/verify
      expect(
        (
          await req('/api/auth/forgot-password/verify', {
            method: 'POST',
            json: { studentId: '0009998888', code: freshOtp },
          })
        ).status
      ).toBe(400);

      const [r1, r2] = await Promise.all([
        req('/api/auth/register', {
          method: 'POST',
          headers: { 'cf-connecting-ip': '10.2.0.1' },
          json: {
            fullName: 'Sinh viên Xác Nhận Email',
            studentId: '0009998888',
            password: 'EmailUser@2026',
            confirmPassword: 'EmailUser@2026',
            emailCode: freshOtp,
          },
        }),
        req('/api/auth/register', {
          method: 'POST',
          headers: { 'cf-connecting-ip': '10.2.0.2' },
          json: {
            fullName: 'Sinh viên Xác Nhận Email',
            studentId: '0009998888',
            password: 'EmailUser@2026',
            confirmPassword: 'EmailUser@2026',
            emailCode: freshOtp,
          },
        }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([201, 409]);

      const successRes = r1.status === 201 ? r1 : r2;
      const body = (await successRes.json()) as {
        user: { emailVerified: boolean; cardVerified: boolean; email: string; studentId: string };
      };
      expect(body.user.studentId).toBe('0009998888');
      expect(body.user.email).toBe('0009998888@ued.udn.vn');
      expect(body.user.emailVerified).toBe(true);
      expect(body.user.cardVerified).toBe(false);

      // Non-enumeration check: requesting OTP for existing studentId returns 202 without sending email
      const prevCount = sentEmails.length;
      kv.delete('limit:otp:cooldown:0009998888@ued.udn.vn');
      kv.delete('limit:otp:hour:0009998888@ued.udn.vn');
      const enumRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0009998888' },
      });
      expect(enumRes.status).toBe(202);
      expect(sentEmails.length).toBe(prevCount);

      // Re-using consumed OTP fails
      const reuseRes = await req('/api/auth/register', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.2.0.3' },
        json: {
          fullName: 'Sinh viên Xác Nhận Email',
          studentId: '0009998888',
          password: 'EmailUser@2026',
          confirmPassword: 'EmailUser@2026',
          emailCode: freshOtp,
        },
      });
      expect([400, 409]).toContain(reuseRes.status);
    } finally {
      setRedisTestRunner(null);
      setEmailTestSender(null);
      env.EMAIL_VERIFICATION_ENABLED = 'false';
    }
  });

  it('15. Background queue retry/backoff, daily email quota, stale recovery, and Redis outage fallback', async () => {
    const kv = new Map<string, { val: string; expMs: number | null }>();
    const lists = new Map<string, string[]>();
    let failRedis = false;
    let emailAttempt = 0;

    setRedisTestRunner({
      async exec(commands: unknown[][]) {
        if (failRedis) {
          throw new Error('Redis connection refused');
        }
        return commands.map((cmd) => {
          const op = String(cmd[0]).toUpperCase();
          if (op === 'EVAL') {
            const script = String(cmd[1]);
            const key = String(cmd[3]);
            const arg1 = String(cmd[4]);
            if (script.includes('INCR')) {
              const now = Date.now();
              const cur = kv.get(key);
              if (!cur || (cur.expMs !== null && cur.expMs <= now)) {
                const ttl = Number(arg1);
                kv.set(key, { val: '1', expMs: now + ttl * 1000 });
                return [1, ttl];
              }
              const next = (Number(cur.val) || 0) + 1;
              kv.set(key, { val: String(next), expMs: cur.expMs });
              return [next, Number(arg1)];
            }
            const cur = kv.get(key);
            if (cur && cur.val === arg1) {
              kv.delete(key);
              return 1;
            }
            return 0;
          }
          if (op === 'GET') {
            const cur = kv.get(String(cmd[1]));
            return cur && (cur.expMs === null || cur.expMs > Date.now()) ? cur.val : null;
          }
          if (op === 'TTL') return 60;
          if (op === 'DEL') {
            kv.delete(String(cmd[1]));
            return 1;
          }
          if (op === 'LPUSH') {
            const arr = lists.get(String(cmd[1])) || [];
            arr.unshift(String(cmd[2]));
            lists.set(String(cmd[1]), arr);
            return arr.length;
          }
          if (op === 'RPOP') {
            const arr = lists.get(String(cmd[1])) || [];
            return arr.pop() ?? null;
          }
          if (op === 'SET') {
            const k = String(cmd[1]);
            const cur = kv.get(k);
            if (cur && (cur.expMs === null || cur.expMs > Date.now())) return null;
            kv.set(k, { val: String(cmd[2]), expMs: Date.now() + Number(cmd[5] || 30000) });
            return 'OK';
          }
          return null;
        });
      },
    });

    setEmailTestSender(async () => {
      emailAttempt++;
      if (emailAttempt === 1) {
        return { ok: false, retryable: true, error: 'HTTP 429 transient' };
      }
      return { ok: true, messageId: 'recovered-msg-2' };
    });

    env.EMAIL_VERIFICATION_ENABLED = 'true';
    env.EMAIL_DAILY_QUOTA = '5';
    env.REGISTRATION_OTP_SECRET = 'test-reg-otp-secret';
    env.QUEUE_ENCRYPTION_KEY = 'test-queue-aes-secret';

    try {
      // Transient 429 triggers retrying with backoff, then second drain succeeds cleanly
      const r1 = await req('/api/auth/register/email-code', {
        method: 'POST',
        json: { studentId: '0007776661' },
      });
      expect(r1.status).toBe(202);
      const d1 = (await r1.json()) as { jobId: string; status: string };
      expect(d1.status).toBe('retrying');

      // Move next_attempt_at to past and run consumer again -> accepted!
      sqlite.prepare('UPDATE background_jobs SET next_attempt_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', d1.jobId);
      const drainRes = await processBackgroundJobs(env, 10);
      expect(drainRes.accepted).toBe(1);

      const statusRes = await req(`/api/auth/register/email-status/${d1.jobId}`);
      expect(statusRes.status).toBe(200);
      expect(((await statusRes.json()) as { status: string }).status).toBe('accepted');

      // Redis outage: LPUSH fails -> returns 503 & cancels OTP so no delayed burst!
      failRedis = true;
      const outageRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.3.0.1' },
        json: { studentId: '0007776662' },
      });
      expect(outageRes.status).toBe(503);

      // When Redis recovers, draining does NOT burst the outage OTP
      failRedis = false;
      const afterRecover = await processBackgroundJobs(env, 10);
      expect(afterRecover.accepted).toBe(0);

      // Simulate reaching daily quota (5/5) -> API returns 429 + clean quota error message (NO OCR fallback)
      const todayKey = `quota:email:${new Date().toISOString().slice(0, 10)}`;
      kv.set(todayKey, { val: '5', expMs: Date.now() + 3600_000 });
      const quotaRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.3.0.2' },
        json: { studentId: '0007776663' },
      });
      expect(quotaRes.status).toBe(429);
      const quotaBody = (await quotaRes.json()) as { error: string };
      expect(quotaBody.error).toBe('Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.');
      const cfgQuota = (await (await req('/api/config')).json()) as {
        emailDailyQuotaReached?: boolean;
      };
      expect(cfgQuota.emailDailyQuotaReached).toBe(true);
    } finally {
      setRedisTestRunner(null);
      setEmailTestSender(null);
      env.EMAIL_VERIFICATION_ENABLED = 'false';
      env.EMAIL_DAILY_QUOTA = '90';
    }
  });

  it('16. Rate limits (login, listings, chat, upload, reports with 429+Retry-After), CSRF & Security Headers', async () => {
    // Login as our fresh email-verified student 0009998888
    const loginOk = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '10.9.9.1' },
      json: { studentId: '0009998888', password: 'EmailUser@2026' },
    });
    expect(loginOk.status).toBe(200);
    const freshStuCookie = extractCookie(loginOk);

    // Security headers on API responses
    expect(loginOk.headers.get('x-content-type-options')).toBe('nosniff');
    expect(loginOk.headers.get('x-frame-options')).toBe('DENY');
    expect(loginOk.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(loginOk.headers.get('permissions-policy')).toContain('camera=()');

    // Cross-origin CSRF attempt rejected with 403
    const csrfBadOrigin = await req('/api/listings', {
      method: 'POST',
      cookie: freshStuCookie,
      headers: { Origin: 'https://evil.example.com' },
      json: { title: 'CSRF Test' },
    });
    expect(csrfBadOrigin.status).toBe(403);

    const csrfFetchSite = await req('/api/listings', {
      method: 'POST',
      cookie: freshStuCookie,
      headers: { 'Sec-Fetch-Site': 'cross-site' },
      json: { title: 'CSRF Test' },
    });
    expect(csrfFetchSite.status).toBe(403);

    // Login rate limit: 5 failed attempts on identifier -> 6th returns 429 + Retry-After (Admin/Manager/Student)
    for (let i = 0; i < 5; i++) {
      const failLogin = await req('/api/auth/login', {
        method: 'POST',
        headers: { 'cf-connecting-ip': `10.8.0.${i + 1}` },
        json: { studentId: 'ADMIN01', password: 'WrongPassword!' },
      });
      expect(failLogin.status).toBe(401);
    }
    const blockedLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '10.8.0.99' },
      json: { studentId: 'ADMIN01', password: 'AdminTestPass@2026' },
    });
    expect(blockedLogin.status).toBe(429);
    expect(blockedLogin.headers.get('retry-after')).toBeTruthy();

    // Clear ADMIN01 failed counter so other uses aren't affected
    sqlite.prepare("DELETE FROM rate_limits WHERE key = 'limit:login:id:admin01'").run();

    // Listings create rate limit: 5/hour/account -> 6th returns 429, GET /api/listings stays 200
    const catsRes = (await (await req('/api/categories')).json()) as { categories: Array<{ id: string }> };
    const catId = catsRes.categories[0].id;
    for (let i = 0; i < 5; i++) {
      const createRes = await req('/api/listings', {
        method: 'POST',
        cookie: freshStuCookie,
        json: {
          type: 'wanted',
          title: `Tìm giáo trình môn ${i + 1}`,
          categoryId: catId,
          description: 'Cần tìm giáo trình sạch sẽ để ôn thi học kỳ.',
          pickupArea: 'KTX UED',
          budget: 50000,
          attachmentIds: [],
        },
      });
      expect(createRes.status).toBe(201);
    }
    const sixthListing = await req('/api/listings', {
      method: 'POST',
      cookie: freshStuCookie,
      json: {
        type: 'wanted',
        title: 'Tìm giáo trình thứ 6 vượt hạn mức',
        categoryId: catId,
        description: 'Kiểm tra giới hạn tạo 5 bài mỗi giờ.',
        pickupArea: 'KTX UED',
        budget: 50000,
        attachmentIds: [],
      },
    });
    expect(sixthListing.status).toBe(429);
    expect(sixthListing.headers.get('retry-after')).toBeTruthy();
    expect((await req('/api/listings')).status).toBe(200);

    const pubListings = (await (await req('/api/listings')).json()) as {
      listings: Array<{ id: string; authorId: string }>;
    };
    const meStuRes = (await (await req('/api/auth/me', { cookie: freshStuCookie })).json()) as {
      user: { id: string };
    };
    const targetListingId =
      pubListings.listings.find((l) => l.authorId !== meStuRes.user.id)?.id || approvedListingId;

    // Chat message rate limit: 30/min/account -> 31st returns 429
    const convCreate = await req('/api/conversations', {
      method: 'POST',
      cookie: freshStuCookie,
      json: { listingId: targetListingId },
    });
    expect([200, 201]).toContain(convCreate.status);
    const convId = ((await convCreate.json()) as { conversationId: string }).conversationId;
    for (let i = 0; i < 30; i++) {
      const mRes = await req(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        cookie: freshStuCookie,
        json: { body: `Tin nhắn ${i + 1}` },
      });
      expect(mRes.status).toBe(201);
    }
    const thirtyFirstMsg = await req(`/api/conversations/${convId}/messages`, {
      method: 'POST',
      cookie: freshStuCookie,
      json: { body: 'Tin nhắn thứ 31 vượt hạn mức' },
    });
    expect(thirtyFirstMsg.status).toBe(429);
    expect(thirtyFirstMsg.headers.get('retry-after')).toBeTruthy();

    // Reports create rate limit: 5/hour/account -> 6th returns 429
    for (let i = 0; i < 5; i++) {
      const repRes = await req('/api/reports', {
        method: 'POST',
        cookie: freshStuCookie,
        json: {
          listingId: targetListingId,
          issueType: 'Khác',
          description: `Báo cáo kiểm thử giới hạn lượt ${i + 1}.`,
          attachmentIds: [],
        },
      });
      expect(repRes.status).toBe(201);
    }
    const sixthReport = await req('/api/reports', {
      method: 'POST',
      cookie: freshStuCookie,
      json: {
        listingId: targetListingId,
        issueType: 'Khác',
        description: 'Báo cáo thứ 6 vượt hạn mức 5 lượt/giờ.',
        attachmentIds: [],
      },
    });
    expect(sixthReport.status).toBe(429);
    expect(sixthReport.headers.get('retry-after')).toBeTruthy();

    // File upload rate limit: 20/hour/account -> 21st returns 429
    const tinyPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
      0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
      0x42, 0x60, 0x82,
    ]);
    for (let i = 0; i < 20; i++) {
      const fd = new FormData();
      fd.append('purpose', 'avatar');
      fd.append('file', new File([tinyPng], `av-${i}.png`, { type: 'image/png' }));
      const upRes = await req('/api/files/upload', {
        method: 'POST',
        cookie: freshStuCookie,
        formData: fd,
      });
      expect(upRes.status).toBe(201);
    }
    const fdOver = new FormData();
    fdOver.append('purpose', 'avatar');
    fdOver.append('file', new File([tinyPng], 'av-21.png', { type: 'image/png' }));
    const twentyFirstUpload = await req('/api/files/upload', {
      method: 'POST',
      cookie: freshStuCookie,
      formData: fdOver,
    });
    expect(twentyFirstUpload.status).toBe(429);
    expect(twentyFirstUpload.headers.get('retry-after')).toBeTruthy();
  });

  it('17. Gmail API provider (EMAIL_PROVIDER=gmail): OAuth2 refresh_token, UTF-8 MIME base64url, and config guard', async () => {
    const kv = new Map<string, { val: string; expMs: number | null }>();
    const lists = new Map<string, string[]>();
    setRedisTestRunner({
      async exec(commands: unknown[][]) {
        return commands.map((cmd) => {
          const op = String(cmd[0]).toUpperCase();
          if (op === 'PING') return 'PONG';
          if (op === 'EVAL') {
            const script = String(cmd[1]);
            const key = String(cmd[3]);
            const arg1 = String(cmd[4]);
            if (script.includes('INCR')) {
              const now = Date.now();
              const cur = kv.get(key);
              if (!cur || (cur.expMs !== null && cur.expMs <= now)) {
                kv.set(key, { val: '1', expMs: now + Number(arg1) * 1000 });
                return [1, Number(arg1)];
              }
              const next = (Number(cur.val) || 0) + 1;
              kv.set(key, { val: String(next), expMs: cur.expMs });
              return [next, Number(arg1)];
            }
            const cur = kv.get(key);
            if (cur && cur.val === arg1) {
              kv.delete(key);
              return 1;
            }
            return 0;
          }
          if (op === 'GET') {
            const cur = kv.get(String(cmd[1]));
            return cur && (cur.expMs === null || cur.expMs > Date.now()) ? cur.val : null;
          }
          if (op === 'TTL') return 60;
          if (op === 'DEL') {
            kv.delete(String(cmd[1]));
            return 1;
          }
          if (op === 'LPUSH') {
            const arr = lists.get(String(cmd[1])) || [];
            arr.unshift(String(cmd[2]));
            lists.set(String(cmd[1]), arr);
            return arr.length;
          }
          if (op === 'RPOP') {
            const arr = lists.get(String(cmd[1])) || [];
            return arr.pop() ?? null;
          }
          if (op === 'SET') {
            const k = String(cmd[1]);
            const cur = kv.get(k);
            if (cur && (cur.expMs === null || cur.expMs > Date.now())) return null;
            kv.set(k, { val: String(cmd[2]), expMs: Date.now() + Number(cmd[5] || 30000) });
            return 'OK';
          }
          return null;
        });
      },
    });

    // If EMAIL_VERIFICATION_ENABLED='true' & EMAIL_PROVIDER='gmail' WITHOUT OAuth secrets, email stays safely disabled
    env.EMAIL_VERIFICATION_ENABLED = 'true';
    env.EMAIL_PROVIDER = 'gmail';
    env.EMAIL_FROM = '';
    const healthMissing = (await (await req('/api/health')).json()) as {
      emailProvider: string;
      emailProviderConfigured: boolean;
      emailVerificationEnabled: boolean;
    };
    expect(healthMissing.emailProvider).toBe('gmail');
    expect(healthMissing.emailProviderConfigured).toBe(false);
    expect(healthMissing.emailVerificationEnabled).toBe(false);

    // Provide mock Gmail credentials & mock globalThis.fetch for OAuth2 + Gmail API
    env.EMAIL_FROM = 'sender.test@gmail.com';
    env.GMAIL_CLIENT_ID = 'mock-client-id.apps.googleusercontent.com';
    env.GMAIL_CLIENT_SECRET = 'mock-client-secret';
    env.GMAIL_REFRESH_TOKEN = 'mock-refresh-token';
    env.REGISTRATION_OTP_SECRET = 'test-reg-otp-secret';
    env.QUEUE_ENCRYPTION_KEY = 'test-queue-aes-secret';

    const origFetch = globalThis.fetch;
    let capturedRawMime = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        expect(String(init?.body || '')).toContain('grant_type=refresh_token');
        expect(String(init?.body || '')).toContain('refresh_token=mock-refresh-token');
        return new Response(JSON.stringify({ access_token: 'mock-access-tok-123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
        const authHeader = new Headers(init?.headers).get('Authorization');
        expect(authHeader).toBe('Bearer mock-access-tok-123');
        const payload = JSON.parse(String(init?.body || '{}')) as { raw?: string };
        const b64 = (payload.raw || '').replace(/-/g, '+').replace(/_/g, '/');
        capturedRawMime = Buffer.from(b64, 'base64').toString('utf8');
        return new Response(JSON.stringify({ id: 'gmail-msg-999' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const sendRes = await req('/api/auth/register/email-code', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.6.6.1' },
        json: { studentId: '0008887771' },
      });
      expect(sendRes.status).toBe(202);
      const sendData = (await sendRes.json()) as { jobId: string; status: string };
      expect(sendData.status).toBe('accepted');

      const expectedB64Brand = Buffer.from('Trạm trao đổi UED', 'utf8').toString('base64');
      expect(capturedRawMime).toContain(`From: =?UTF-8?B?${expectedB64Brand}?= <sender.test@gmail.com>`);
      expect(capturedRawMime).toContain('To: 0008887771@ued.udn.vn');
      expect(capturedRawMime).toContain('Subject: =?UTF-8?B?');

      const job = sqlite
        .prepare('SELECT status, provider_message_id FROM background_jobs WHERE id = ?')
        .get(sendData.jobId) as { status: string; provider_message_id: string };
      expect(job.status).toBe('accepted');
      expect(job.provider_message_id).toBe('gmail-msg-999');
    } finally {
      globalThis.fetch = origFetch;
      setRedisTestRunner(null);
      env.EMAIL_VERIFICATION_ENABLED = 'false';
      env.EMAIL_FROM = '';
      env.GMAIL_CLIENT_ID = '';
      env.GMAIL_CLIENT_SECRET = '';
      env.GMAIL_REFRESH_TOKEN = '';
    }
  });

  it('18. Student Forgot Password via school email OTP, cross-purpose isolation & legacy OCR profile verification', async () => {
    const kv = new Map<string, { val: string; expMs: number | null }>();
    const lists = new Map<string, string[]>();
    const sentEmails: Array<{ to: string; otp: string; dedupeKey: string; purpose?: string }> = [];

    setRedisTestRunner({
      async exec(commands: unknown[][]) {
        return commands.map((cmd) => {
          const op = String(cmd[0]).toUpperCase();
          if (op === 'PING') return 'PONG';
          if (op === 'EVAL') {
            const script = String(cmd[1]);
            const key = String(cmd[3]);
            const arg1 = String(cmd[4]);
            if (script.includes('INCR')) {
              const now = Date.now();
              const cur = kv.get(key);
              if (!cur || (cur.expMs !== null && cur.expMs <= now)) {
                const ttl = Number(arg1);
                kv.set(key, { val: '1', expMs: now + ttl * 1000 });
                return [1, ttl];
              }
              const next = (Number(cur.val) || 0) + 1;
              kv.set(key, { val: String(next), expMs: cur.expMs });
              return [next, Number(arg1)];
            }
            const cur = kv.get(key);
            if (cur && cur.val === arg1) {
              kv.delete(key);
              return 1;
            }
            return 0;
          }
          if (op === 'GET') {
            const cur = kv.get(String(cmd[1]));
            return cur && (cur.expMs === null || cur.expMs > Date.now()) ? cur.val : null;
          }
          if (op === 'TTL') return 60;
          if (op === 'DEL') {
            kv.delete(String(cmd[1]));
            return 1;
          }
          if (op === 'LPUSH') {
            const k = String(cmd[1]);
            const arr = lists.get(k) || [];
            arr.unshift(String(cmd[2]));
            lists.set(k, arr);
            return arr.length;
          }
          if (op === 'RPOP') {
            const k = String(cmd[1]);
            const arr = lists.get(k) || [];
            return arr.pop() ?? null;
          }
          if (op === 'SET') {
            const k = String(cmd[1]);
            const cur = kv.get(k);
            if (cur && (cur.expMs === null || cur.expMs > Date.now())) return null;
            kv.set(k, { val: String(cmd[2]), expMs: Date.now() + Number(cmd[5] || 30000) });
            return 'OK';
          }
          return null;
        });
      },
    });
    setEmailTestSender(async (mail) => {
      sentEmails.push(mail);
      return { ok: true, messageId: `fp-msg-${sentEmails.length}` };
    });

    env.EMAIL_VERIFICATION_ENABLED = 'true';
    env.EMAIL_DOMAIN = 'ued.udn.vn';
    env.EMAIL_DAILY_QUOTA = '90';
    env.REGISTRATION_OTP_SECRET = 'test-reg-otp-secret';
    env.QUEUE_ENCRYPTION_KEY = 'test-queue-aes-secret';

    try {
      // Unknown studentId still returns 202 without sending email (non-enumeration)
      const unk = await req('/api/auth/forgot-password/email-code', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.1' },
        json: { studentId: '0000000999' },
      });
      expect(unk.status).toBe(202);
      expect(sentEmails.length).toBe(0);

      // Logged-in email-verified student 0009998888 keeps old session until confirm
      const loginBefore = await req('/api/auth/login', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.2' },
        json: { studentId: '0009998888', password: 'EmailUser@2026' },
      });
      expect(loginBefore.status).toBe(200);
      const oldStuCookie = extractCookie(loginBefore);

      const fpSend = await req('/api/auth/forgot-password/email-code', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.2' },
        json: { studentId: '0009998888' },
      });
      expect(fpSend.status).toBe(202);
      expect(sentEmails.length).toBe(1);
      const fpOtp = sentEmails[0].otp;
      expect(sentEmails[0].to).toBe('0009998888@ued.udn.vn');

      // Session and old password still work BEFORE confirm
      expect(
        ((await (await req('/api/auth/me', { cookie: oldStuCookie })).json()) as { user: unknown }).user
      ).not.toBeNull();

      // Forgot-password OTP CANNOT be used for /register
      expect(
        (
          await req('/api/auth/register', {
            method: 'POST',
            headers: { 'cf-connecting-ip': '10.7.7.3' },
            json: {
              fullName: 'Hack',
              studentId: '0009998888',
              password: 'NewPass@2026',
              confirmPassword: 'NewPass@2026',
              emailCode: fpOtp,
            },
          })
        ).status
      ).toBe(400);

      // Verify forgot-password OTP -> returns resetToken, old session STILL valid before confirm
      const fpVer = await req('/api/auth/forgot-password/verify', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.4' },
        json: { studentId: '0009998888', code: fpOtp },
      });
      expect(fpVer.status).toBe(200);
      const { resetToken } = (await fpVer.json()) as { resetToken: string };
      expect(
        ((await (await req('/api/auth/me', { cookie: oldStuCookie })).json()) as { user: unknown }).user
      ).not.toBeNull();

      // Confirm new password -> succeeds & revokes old sessions!
      const fpConf = await req('/api/auth/forgot-password/confirm', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.5' },
        json: {
          resetToken,
          newPassword: 'ForgotDone@2026',
          confirmPassword: 'ForgotDone@2026',
        },
      });
      expect(fpConf.status).toBe(200);

      // Old session revoked + old password rejected + new password accepted
      expect(
        ((await (await req('/api/auth/me', { cookie: oldStuCookie })).json()) as { user: unknown }).user
      ).toBeNull();
      expect(
        (
          await req('/api/auth/login', {
            method: 'POST',
            headers: { 'cf-connecting-ip': '10.7.7.6' },
            json: { studentId: '0009998888', password: 'EmailUser@2026' },
          })
        ).status
      ).toBe(401);
      expect(
        (
          await req('/api/auth/login', {
            method: 'POST',
            headers: { 'cf-connecting-ip': '10.7.7.7' },
            json: { studentId: '0009998888', password: 'ForgotDone@2026' },
          })
        ).status
      ).toBe(200);

      // Legacy OCR student (0001202688) verifies school email in /profile
      const legHash = await hashPassword('LegacyProfile@123');
      const nowLeg = new Date().toISOString();
      const legId = 'legacy-profile-verify-1';
      sqlite
        .prepare(
          `INSERT INTO users (id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at, email_verified, is_demo, is_locked, created_at, updated_at)
           VALUES (?, '0001202688', NULL, 'Sinh viên OCR Hồ sơ', ?, 'student', 1, ?, 0, 0, 0, ?, ?)`
        )
        .run(legId, legHash, nowLeg, nowLeg, nowLeg);

      const legLogin = await req('/api/auth/login', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '10.7.7.8' },
        json: { studentId: '0001202688', password: 'LegacyProfile@123' },
      });
      expect(legLogin.status).toBe(200);
      const legCookie = extractCookie(legLogin);

      const profOtpSend = await req('/api/auth/profile/email-code', {
        method: 'POST',
        cookie: legCookie,
        headers: { 'cf-connecting-ip': '10.7.7.8' },
      });
      expect(profOtpSend.status).toBe(202);
      expect(sentEmails.length).toBe(2);
      expect(sentEmails[1].to).toBe('0001202688@ued.udn.vn');

      const profVerifyRes = await req('/api/auth/profile/verify-email', {
        method: 'POST',
        cookie: legCookie,
        headers: { 'cf-connecting-ip': '10.7.7.8' },
        json: { code: sentEmails[1].otp },
      });
      expect(profVerifyRes.status).toBe(200);
      const profBody = (await profVerifyRes.json()) as {
        user: { emailVerified: boolean; email: string };
      };
      expect(profBody.user.emailVerified).toBe(true);
      expect(profBody.user.email).toBe('0001202688@ued.udn.vn');
    } finally {
      setRedisTestRunner(null);
      setEmailTestSender(null);
      env.EMAIL_VERIFICATION_ENABLED = 'false';
    }
  });
});
