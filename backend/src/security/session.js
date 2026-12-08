'use strict';

const Session = require('../models/Session');
const User = require('../models/User');
const { randomToken, digest } = require('./credentials');

const sessionAge = 8 * 60 * 60 * 1000;
const production = process.env.NODE_ENV === 'production';
const cookieName = production ? '__Host-archflow-session' : 'archflow-session';
const cookieOptions = { httpOnly: true, secure: production, sameSite: 'strict', path: '/' };
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

async function requestToken(req) {
  const header = req.headers.cookie;
  if (!header) return null;

  // The cookie package is ESM-only.
  const { parseCookie } = await import('cookie');
  const token = parseCookie(header)[cookieName];
  return tokenPattern.test(token || '') ? token : null;
}

async function startSession(req, res, user) {
  await endSession(req);
  const token = randomToken();
  await Session.create({
    _id: digest(token),
    userId: user._id,
    authVersion: user.authVersion,
    expiresAt: new Date(Date.now() + sessionAge),
  });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionAge });
}

async function endSession(req, res) {
  const token = await requestToken(req);
  if (token) await Session.deleteOne({ _id: digest(token) });
  if (res) res.clearCookie(cookieName, cookieOptions);
}

async function requireSession(req, res, next) {
  try {
    const token = await requestToken(req);
    if (token) {
      const session = await Session.findOne({ _id: digest(token), expiresAt: { $gt: new Date() } }).lean();
      if (session) {
        req.user = await User.findOne({
          _id: session.userId, authVersion: session.authVersion,
        }).select('_id name').lean();
        if (req.user) return next();
      }
    }
    return res.status(401).json({ success: false, message: 'Sign in to continue.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { startSession, endSession, requireSession };
