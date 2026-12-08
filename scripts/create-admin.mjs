#!/usr/bin/env node
/**
 * Script tạo tài khoản Admin đầu tiên cho UedChannelExchange.
 * - Nhập mật khẩu qua lời nhắc ẩn trực tiếp trong terminal (không truyền qua tham số dòng lệnh, không in ra log).
 * - Không có mật khẩu mặc định.
 *
 * Ví dụ chạy:
 *   node scripts/create-admin.mjs --student-id ADMIN01 --name "Quản trị hệ thống UED" --remote
 *   node scripts/create-admin.mjs --student-id ADMIN01 --name "Quản trị hệ thống UED" --local
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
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
    else if (token.startsWith('--') && i + 1 < argv.length) {
      args[token.slice(2)] = argv[++i];
    }
  }
  return args;
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    if (!stdin.isTTY) {
      reject(new Error('Vui lòng chạy script này trong terminal tương tác để nhập mật khẩu ẩn.'));
      return;
    }

    stdout.write(question);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

function promptLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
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

async function main() {
  const args = parseArgs(process.argv);
  const target = args.target || 'remote';

  const studentId = (args['student-id'] || (await promptLine('Mã tài khoản Admin (ví dụ ADMIN01): '))).trim();
  const fullName = (args['name'] || (await promptLine('Họ tên hiển thị Admin: '))).trim();
  const username = (args['username'] || '').trim() || null;

  if (!studentId || !fullName) {
    console.error('Thiếu mã tài khoản hoặc họ tên Admin.');
    process.exit(1);
  }

  const password = await promptHidden('Nhập mật khẩu Admin (>= 8 ký tự, ẩn): ');
  if (password.length < 8) {
    console.error('Mật khẩu phải có ít nhất 8 ký tự.');
    process.exit(1);
  }
  const confirm = await promptHidden('Xác nhận mật khẩu Admin (ẩn): ');
  if (password !== confirm) {
    console.error('Xác nhận mật khẩu không khớp.');
    process.exit(1);
  }

  const id = crypto.randomUUID();
  const hash = hashPasswordNode(password);
  const nowIso = new Date().toISOString();

  const sql = `
INSERT INTO users (
  id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at,
  is_demo, is_locked, created_at, updated_at
)
VALUES (
  ${sqlEscape(id)}, ${sqlEscape(studentId)}, ${username ? sqlEscape(username) : 'NULL'},
  ${sqlEscape(fullName)}, ${sqlEscape(hash)}, 'admin', 1, ${sqlEscape(nowIso)},
  0, 0, ${sqlEscape(nowIso)}, ${sqlEscape(nowIso)}
)
ON CONFLICT(student_id) DO UPDATE SET
  full_name = excluded.full_name,
  username = COALESCE(excluded.username, users.username),
  password_hash = excluded.password_hash,
  role = 'admin',
  is_locked = 0,
  lock_reason = NULL,
  locked_by = NULL,
  locked_at = NULL,
  updated_at = excluded.updated_at;
`.trim();

  const tmpFile = path.join(os.tmpdir(), `ued-create-admin-${Date.now()}.sql`);
  fs.writeFileSync(tmpFile, sql, { encoding: 'utf8', mode: 0o600 });

  try {
    const flag = target === 'local' ? '--local' : '--remote';
    const wranglerCli = resolveWranglerCli();
    execFileSync(
      process.execPath,
      [wranglerCli, 'd1', 'execute', 'ued-channel-exchange-db', flag, '--file', tmpFile],
      { stdio: 'inherit' }
    );
    console.log(`Đã tạo/cập nhật tài khoản Admin (${studentId}) trên D1 (${target}).`);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Lỗi tạo tài khoản Admin.');
  process.exit(1);
});
