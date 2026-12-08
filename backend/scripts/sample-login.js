'use strict';

const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { existsSync, readdirSync } = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const { hashPassword, randomToken } = require('../src/security/credentials');
const User = require('../src/models/User');
const Session = require('../src/models/Session');
const ProjectInvite = require('../src/models/ProjectInvite');

let database;
let server;
let input;
let stopping = false;

function localMongoBinary() {
  if (process.platform !== 'win32' || process.env.MONGOMS_SYSTEM_BINARY) return undefined;

  const directory = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'MongoDB', 'Server');
  if (!existsSync(directory)) return undefined;

  const versions = readdirSync(directory).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const systemBinary = versions.map(version => path.join(directory, version, 'bin', 'mongod.exe'))
    .find(existsSync);
  if (!systemBinary) return undefined;

  try {
    const output = execFileSync(systemBinary, ['--version'], {
      encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    const version = output.match(/^db version v(\d+\.\d+\.\d+)/m)?.[1];
    return version ? { systemBinary, version } : undefined;
  } catch {
    return undefined;
  }
}

async function run() {
  if (!existsSync(path.resolve(__dirname, '../../dist/index.html'))) {
    console.error('Run npm run build in the repository root first.');
    process.exitCode = 1;
    return;
  }

  process.env.NODE_ENV = 'development';
  delete process.env.GEMINI_API_KEY;
  delete process.env.TRUSTED_PROXY_CIDRS;

  console.info('Starting a disposable local MongoDB instance.');
  database = await MongoMemoryReplSet.create({ binary: localMongoBinary(), replSet: { count: 1 } });
  await mongoose.connect(database.getUri('clearflow_sample'));
  await Promise.all([User.init(), Session.init(), ProjectInvite.init()]);

  const email = 'sample@example.test';
  const password = randomBytes(12).toString('base64url');
  await User.create({
    email,
    name: 'Sample User',
    passwordHash: await hashPassword(password),
    authVersion: randomToken(),
  });

  server = http.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  process.env.CLIENT_URL = origin;
  server.on('request', require('../src/app')());

  process.stdout.write(`Local sign-in: ${origin}\nSample email: ${email}\nSample password: ${password}\n`);
  process.stdout.write('Press Ctrl+C to stop.\n');
  input = readline.createInterface({ input: process.stdin });
  input.once('close', stop);
}

async function stop() {
  if (stopping) return;
  stopping = true;
  input?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await database?.stop();
}

run().then(() => {
  if (!server) return;
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}).catch(async () => {
  console.error('Unable to start the local sample account. Check MongoDB test-binary availability.');
  process.exitCode = 1;
  await stop();
});
