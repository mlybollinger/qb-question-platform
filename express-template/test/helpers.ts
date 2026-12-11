/**
 * Shared test setup: HTTP requests against a real Postgres. The tests use their own
 * database (TEST_DATABASE_URL, default qb_platform_test on the `npm run db:up`
 * container), which is migrated before each file and emptied by it.
 */
import { execSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://user:password@localhost:5432/qb_platform_test';
if (!/\/[^/?]*_test(\?|$)/.test(url)) throw new Error('TEST_DATABASE_URL must name a database ending in _test');
process.env.DATABASE_URL = url;
process.env.JWT_SECRET = 'test-secret';

// Required after the environment is set: these read it when first loaded.
const app = require('../src/app').default;
export const prisma = require('../src/lib/prisma').default;
const jwt = require('jsonwebtoken');

let server: Server;
let base: string;

export const start = async () => {
  execSync('npx prisma migrate deploy', { env: process.env, stdio: 'pipe' });
  await prisma.$executeRawUnsafe('TRUNCATE "user", tournament, category RESTART IDENTITY CASCADE');
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
};

export const stop = async () => {
  server?.close();
  await prisma.$disconnect();
};

export const api = async (method: string, path: string, user?: { id: number }, body?: unknown) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(user ? { Authorization: `Bearer ${jwt.sign({ sub: user.id }, 'test-secret')}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
};

export const makeUser = (username: string) =>
  prisma.user.create({
    data: { username, firstName: username, lastName: 'T', email: `${username}@example.com`, passwordHash: 'x' },
  });

/** A GET that returns the response bytes. */
export const download = async (path: string, user: { id: number }) => {
  const res = await fetch(base + path, { headers: { Authorization: `Bearer ${jwt.sign({ sub: user.id }, 'test-secret')}` } });
  return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
};
