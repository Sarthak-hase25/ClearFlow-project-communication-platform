'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');

const origin = 'https://clearflow.example';
process.env.NODE_ENV = 'production';
process.env.CLIENT_URL = origin;

const gemini = require('../src/services/geminiService');
let analysisRequests = 0;
gemini.analyzeCommunication = async () => {
  analysisRequests += 1;
  return {
    summary: 'Design review needed',
    actions: [{ title: 'Check the drawing' }],
    decisions: [{ title: 'Approve the drawing' }],
    risks: [{ title: 'Drawing delivery could slip' }],
  };
};
const createApp = require('../src/app');
const User = require('../src/models/User');
const Project = require('../src/models/Project');
const Session = require('../src/models/Session');
const ProjectInvite = require('../src/models/ProjectInvite');
const { digest } = require('../src/security/credentials');

test('Password sign-in and project-scoped admin and member access', async t => {
  const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await database.stop();
  });
  await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));

  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(path, {
    method = 'GET', cookie, data, body, csrf = true, requestOrigin = origin,
  } = {}) {
    const headers = { Origin: requestOrigin };
    if (cookie) headers.Cookie = cookie;
    if (method !== 'GET' && csrf) headers['X-ArchFlow-Request'] = '1';
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}${path}`, {
      method, headers, body: data === undefined ? body : JSON.stringify(data),
    });
    const payload = response.headers.get('content-type')?.includes('application/json')
      ? await response.json() : await response.text();
    return { status: response.status, headers: response.headers, data: payload.data, payload };
  }

  async function createAccount(email) {
    const name = email.split('@')[0];
    const password = 'correct horse battery staple';
    const registration = await request('/api/auth/register', {
      method: 'POST', data: { name, email, password, role: 'admin' },
    });
    assert.equal(registration.status, 201);
    assert.equal(registration.headers.get('set-cookie'), null);
    const user = await User.findOne({ email }).select('+passwordHash');
    assert.notEqual(user.passwordHash, password);
    const login = await request('/api/auth/login', { method: 'POST', data: { email, password } });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie');
    assert.match(setCookie, /^__Host-archflow-session=/);
    assert.match(setCookie, /; Path=\/.*; HttpOnly; Secure; SameSite=Strict/);
    const cookie = setCookie.split(';')[0];
    assert.deepEqual(login.data, { name });
    return { user, email, password, cookie, name };
  }

  assert.equal((await request('/api/projects')).status, 401);
  assert.equal((await request('/api/auth/login', { method: 'POST', csrf: false })).status, 403);
  assert.equal((await request('/api/auth/login', {
    method: 'POST', requestOrigin: 'https://other.example',
  })).status, 403);
  assert.equal((await request('/api/projects', { method: 'POST', body: new FormData() })).status, 415);
  assert.equal((await request('/assets/app.js.map')).status, 404);
  assert.match((await request('/api/projects')).headers.get('content-security-policy'), /script-src 'self'/);

  const a = await createAccount('alice@example.test');
  const b = await createAccount('bob@example.test');
  const c = await createAccount('carol@example.test');
  assert.equal((await request('/api/auth/register', {
    method: 'POST', data: { email: a.email.toUpperCase(), name: 'Another', password: a.password },
  })).status, 409);
  assert.equal((await request('/api/auth/login', {
    method: 'POST', data: { email: a.email, password: 'invalid password guess' },
  })).status, 401);

  const legacy = await Project.create({ name: 'Legacy project' });
  const create = await request('/api/projects', {
    method: 'POST', cookie: a.cookie, data: { name: 'Alice project', createdBy: b.user.id },
  });
  assert.equal(create.status, 201);
  assert.equal(create.data.createdBy, a.user.id);
  assert.equal(create.data.role, 'admin');
  assert.equal(create.data.memberIds, undefined);
  const projectId = create.data._id;
  assert.equal((await request('/api/projects', { cookie: b.cookie })).data.length, 0);
  assert.equal((await request(`/api/projects/${legacy.id}`, { cookie: a.cookie })).status, 404);
  const update = await request(`/api/projects/${projectId}`, {
    cookie: a.cookie, method: 'PUT', data: { name: 'Updated', createdBy: b.user.id },
  });
  assert.equal(update.data.createdBy, a.user.id);
  assert.equal((await request(`/api/projects/${projectId}`, {
    cookie: a.cookie, method: 'PUT', data: { name: {} },
  })).status, 400);

  const message = await request(`/api/projects/${projectId}/communications`, {
    method: 'POST', cookie: a.cookie, data: { content: '<b>Drawing review</b>', sourceType: 'client' },
  });
  assert.equal(message.status, 201);
  const communicationId = message.data._id;
  const analysisPath = `/api/communications/${communicationId}/analyze`;
  assert.equal((await request(analysisPath, { cookie: b.cookie, method: 'POST' })).status, 404);
  assert.equal(analysisRequests, 0);
  const analysis = await request(analysisPath, { cookie: a.cookie, method: 'POST' });
  assert.equal(analysis.status, 200);
  assert.equal(analysisRequests, 1);
  assert.equal(analysis.data.communication.content, '<b>Drawing review</b>');
  const { insight, actions, decisions } = analysis.data;

  for (const [path, method, data] of [
    [`/projects/${projectId}`, 'GET'],
    [`/projects/${projectId}`, 'PUT', { name: 'Bob project' }],
    [`/projects/${projectId}`, 'DELETE'],
    ...['communications', 'intelligence', 'insights', 'actions', 'decisions', 'risks'].map(
      type => [`/projects/${projectId}/${type}`, 'GET'],
    ),
    [`/projects/${projectId}/communications`, 'POST', { content: 'Other note', sourceType: 'client' }],
    [`/communications/${communicationId}`, 'GET'],
    [`/communications/${communicationId}`, 'DELETE'],
    [`/insights/${insight._id}`, 'GET'],
    [`/insights/${communicationId}`, 'GET'],
    [`/actions/${actions[0]._id}/status`, 'PATCH', { status: 'completed' }],
    [`/decisions/${decisions[0]._id}/status`, 'PATCH', { status: 'decided' }],
  ]) {
    const result = await request(`/api${path}`, { cookie: b.cookie, method, data });
    assert.equal(result.status, 404, `${method} ${path}`);
  }
  const teamPath = `/api/projects/${projectId}`;
  const join = (person, code) => request('/api/projects/join', {
    method: 'POST', cookie: person.cookie, data: { code },
  });
  const createCode = () => request(`${teamPath}/codes`, { method: 'POST', cookie: a.cookie });
  const issued = await createCode();
  assert.equal(issued.status, 201);
  const stored = await ProjectInvite.findById(issued.data._id).select('+codeHash').lean();
  assert.equal(stored.codeHash, digest(issued.data.code));
  const pending = await request(`${teamPath}/team`, { cookie: a.cookie });
  assert.equal(pending.data.codes.length, 1);
  assert.equal(pending.data.codes[0].codeHash, undefined);
  assert.equal(pending.data.codes[0].code, undefined);

  const joins = await Promise.all([join(b, issued.data.code), join(c, issued.data.code)]);
  assert.deepEqual(joins.map(result => result.status).sort(), [200, 404]);
  const [member, outsider] = joins[0].status === 200 ? [b, c] : [c, b];
  assert.equal(joins.find(result => result.status === 200).data.role, 'member');
  const scope = await request('/api/workspace', { cookie: member.cookie });
  assert.equal(scope.data.projects[0].role, 'member');
  assert.equal(scope.data.communications[0]._id, communicationId);
  assert.deepEqual((await request('/api/workspace', { cookie: outsider.cookie })).data.communications, []);

  for (const [path, method] of [
    [teamPath, 'DELETE'], [`${teamPath}/team`, 'GET'], [`${teamPath}/codes`, 'POST'],
    [`/api/communications/${communicationId}`, 'DELETE'], [analysisPath, 'POST'],
  ]) {
    assert.equal((await request(path, { method, cookie: member.cookie })).status, 404);
  }
  assert.equal(analysisRequests, 1);

  const note = await request(`${teamPath}/communications`, {
    method: 'POST', cookie: member.cookie,
    data: { content: 'The drawings are ready.', sourceType: 'team_update', senderName: 'Another user', postedBy: outsider.user.id },
  });
  assert.equal(note.status, 201);
  assert.equal(note.data.postedBy, member.user.id);
  assert.equal(note.data.postedByName, member.name);
  assert.equal(note.data.senderName, member.name);
  const shared = await request('/api/workspace', { cookie: a.cookie });
  assert.equal(shared.data.communications[0]._id, note.data._id);
  assert.equal((await request(`/api/actions/${actions[0]._id}/status`, {
    method: 'PATCH', cookie: member.cookie, data: { status: 'completed' },
  })).status, 200);
  assert.equal((await request(`/api/decisions/${decisions[0]._id}/status`, {
    method: 'PATCH', cookie: member.cookie, data: { status: 'decided' },
  })).status, 200);

  const revocable = await createCode();
  assert.equal((await request(`${teamPath}/codes/${revocable.data._id}`, { method: 'DELETE', cookie: a.cookie })).status, 200);
  assert.equal((await join(outsider, revocable.data.code)).status, 404);
  const expiring = await createCode();
  await ProjectInvite.updateOne({ _id: expiring.data._id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await join(outsider, expiring.data.code)).status, 404);

  assert.equal((await request(`${teamPath}/members/${member.user.id}`, { method: 'DELETE', cookie: a.cookie })).status, 200);
  assert.equal((await request(`/api/communications/${note.data._id}`, { cookie: member.cookie })).status, 404);
  assert.deepEqual((await request('/api/workspace', { cookie: member.cookie })).data.projects, []);

  assert.equal((await request(`/api/insights/${communicationId}`, { cookie: a.cookie })).status, 200);
  assert.equal((await request(`/api/projects/${projectId}`, { cookie: a.cookie, method: 'DELETE' })).status, 200);
  assert.equal(await mongoose.model('Communication').countDocuments({ projectId }), 0);
  assert.equal(await mongoose.model('Insight').countDocuments({ projectId }), 0);

  const logout = await request('/api/auth/logout', { cookie: a.cookie, method: 'POST' });
  assert.equal(logout.status, 200);
  assert.equal((await request('/api/auth/session', { cookie: a.cookie })).status, 401);
  await Session.updateOne({ userId: b.user._id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await request('/api/auth/session', { cookie: b.cookie })).status, 401);

  let lastAttempt;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    lastAttempt = await request('/api/auth/login', {
      method: 'POST', data: { email: 'someone@example.test', password: 'incorrect password' },
    });
  }
  assert.equal(lastAttempt.status, 429);
});
