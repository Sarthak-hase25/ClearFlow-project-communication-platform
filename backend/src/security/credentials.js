'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const passwordOptions = { N: 2 ** 16, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const dummyHash = Buffer.alloc(64).toString('hex');
const dummySalt = Buffer.alloc(16).toString('hex');

const randomToken = () => crypto.randomBytes(32).toString('base64url');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, Buffer.from(salt, 'hex'), 64, passwordOptions);
  return `${salt}.${hash.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = stored ? stored.split('.') : [dummySalt, dummyHash];
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 64, passwordOptions);
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex')) && Boolean(stored);
}

module.exports = { randomToken, digest, hashPassword, verifyPassword };
