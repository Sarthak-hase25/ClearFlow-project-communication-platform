'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { test } = require('node:test');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');

test('Vercel serves the Express API through the frontend host', async t => {
  const origin = 'https://clearflow-preview.vercel.app';
  process.env.NODE_ENV = 'production';
  process.env.VERCEL = '1';
  process.env.VERCEL_ENV = 'preview';
  process.env.VERCEL_URL = new URL(origin).host;
  delete process.env.CLIENT_URL;
  delete process.env.MONGODB_URI;

  const { default: handler } = await import('../../api/handler.js');
  const server = createServer((req, res) => {
    Object.defineProperty(req, 'body', {
      configurable: true,
      get() { throw new Error('Platform parser should not be used'); },
    });
    handler(req, res);
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  const missingDatabase = await fetch(`${base}/api/handler?__clearflow_api=health`);
  assert.equal(missingDatabase.status, 503);
  assert.match(missingDatabase.headers.get('content-type'), /application\/json/);
  assert.equal(missingDatabase.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await missingDatabase.json(), {
    success: false, message: 'ClearFlow API is temporarily unavailable.',
  });

  const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await database.stop();
  });
  process.env.MONGODB_URI = database.getUri();

  const [health, session] = await Promise.all([
    fetch(`${base}/api/handler?__clearflow_api=health`),
    fetch(`${base}/api/auth/session`),
  ]);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).data.database, 'connected');
  assert.equal(session.status, 401);
  assert.equal((await session.json()).message, 'Sign in to continue.');

  const credentials = { email: 'tester@example.test', password: 'a private sample passphrase' };
  const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-ArchFlow-Request': '1' };
  const invalidJson = await fetch(`${base}/api/handler?__clearflow_api=auth%2Fregister`, {
    method: 'POST', headers, body: '{',
  });
  assert.equal(invalidJson.status, 400);
  const register = await fetch(`${base}/api/handler?__clearflow_api=auth%2Fregister`, {
    method: 'POST', headers, body: JSON.stringify({ ...credentials, name: 'Tester' }),
  });
  assert.equal(register.status, 201);
  const login = await fetch(`${base}/api/handler?__clearflow_api=auth%2Flogin`, {
    method: 'POST', headers, body: JSON.stringify(credentials),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /; HttpOnly; Secure; SameSite=Strict/);
  const workspace = await fetch(`${base}/api/handler?__clearflow_api=workspace`, {
    headers: { Cookie: cookie.split(';')[0] },
  });
  assert.equal(workspace.status, 200);
  assert.deepEqual((await workspace.json()).data.projects, []);
});
