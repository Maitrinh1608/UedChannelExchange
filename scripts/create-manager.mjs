#!/usr/bin/env node
/**
 * Script tạo tài khoản Manager cho UedChannelExchange.
 * Tài khoản Manager CHỈ được tạo qua quy trình quản trị riêng này (không qua API đăng ký công khai).
 *
 * Ví dụ chạy:
 *   node scripts/create-manager.mjs --student-id MANAGER01 --name "Quan tri vien UED" --password "MatKhauManh@2026" --local
 *   node scripts/create-manager.mjs --student-id MANAGER01 --name "Quan tri vien UED" --password "MatKhauManh@2026" --remote
 *   node scripts/create-manager.mjs --student-id MANAGER01 --name "Quan tri vien UED" --password "MatKhauManh@2026" --sql-only
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function resolveWranglerCli() {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('wrangler/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.wrangler;
  if (!binRel) {
    throw new Error('Không tìm thấy đường dẫn CLI Wrangler trong node_modules/wrangler/package.json.');
  }
  return path.resolve(path.dirname(pkgPath), binRel);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--local') args.target = 'local';
    else if (token === '--remote') args.target = 'remote';
    else if (token === '--sql-only') args.sqlOnly = true;
    else if (token.startsWith('--') && i + 1 < argv.length) {
      args[token.slice(2)] = argv[++i];
    }
  }
  return args;
}

function hashPasswordNode(password) {
  const iterations = 100_000;
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  return `pbkdf2_sha256$${iterations}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function sqlEscape(str) {
  return `'${String(str).replace(/'/g, "''")}'`;
}

const args = parseArgs(process.argv);
const studentId = args['student-id']?.trim();
const fullName = args['name']?.trim();
const password = args['password'];

if (!studentId || !fullName || !password || password.length < 8) {
  console.error(
    'Cách dùng:\n  node scripts/create-manager.mjs --student-id <MA> --name "<HO TEN>" --password "<MAT KHAU >= 8 KY TU>" [--local | --remote | --sql-only]'
  );
  process.exit(1);
}

const id = crypto.randomUUID();
const hash = hashPasswordNode(password);
const nowIso = new Date().toISOString();

const sql = `
INSERT INTO users (id, student_id, full_name, password_hash, role, card_verified, card_verified_at, is_demo, created_at, updated_at)
VALUES (${sqlEscape(id)}, ${sqlEscape(studentId)}, ${sqlEscape(fullName)}, ${sqlEscape(hash)}, 'manager', 1, ${sqlEscape(nowIso)}, 0, ${sqlEscape(nowIso)}, ${sqlEscape(nowIso)})
ON CONFLICT(student_id) DO UPDATE SET
  full_name = excluded.full_name,
  password_hash = excluded.password_hash,
  role = 'manager',
  updated_at = excluded.updated_at;
`.trim();

if (args.sqlOnly || !args.target) {
  console.log('-- Chạy câu lệnh SQL này trên Cloudflare D1 (local hoặc remote):');
  console.log(sql);
  process.exit(0);
}

const tmpFile = path.join(os.tmpdir(), `ued-create-manager-${Date.now()}.sql`);
fs.writeFileSync(tmpFile, sql, 'utf8');

try {
  const flag = args.target === 'remote' ? '--remote' : '--local';
  const wranglerCli = resolveWranglerCli();
  execFileSync(
    process.execPath,
    [wranglerCli, 'd1', 'execute', 'ued-channel-exchange-db', flag, '--file', tmpFile],
    { stdio: 'inherit' }
  );
  console.log(`Đã tạo/cập nhật tài khoản Manager (${studentId}) trên D1 (${args.target}).`);
} finally {
  fs.rmSync(tmpFile, { force: true });
}
