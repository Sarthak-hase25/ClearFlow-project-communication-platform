'use strict';

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { startSession, endSession, requireSession } = require('../security/session');
const { digest, hashPassword, randomToken, verifyPassword } = require('../security/credentials');

const router = express.Router();
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = email => email.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPassword = password => typeof password === 'string' && password.length >= 15 && password.length <= 128;
const publicUser = user => ({ name: user.name });

const rateOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again later.' },
};
const limitSignUp = rateLimit({ ...rateOptions, limit: 12 });
const limitLogin = rateLimit({ ...rateOptions, limit: 40 });
const limitAccount = rateLimit({
  ...rateOptions,
  limit: 10,
  skipSuccessfulRequests: true,
  skip: req => !validEmail(normalizeEmail(req.body?.email)),
  keyGenerator: req => digest(normalizeEmail(req.body?.email)),
});

router.post('/register', limitSignUp, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const { password } = req.body;
    if (!validEmail(email) || !name || name.length > 100 || !validPassword(password)) {
      return res.status(400).json({
        success: false, message: 'Enter a name, a valid email, and a password with 15 to 128 characters.',
      });
    }

    const user = await User.create({
      email, name, passwordHash: await hashPassword(password), authVersion: randomToken(),
    });
    res.status(201).json({ success: true, data: publicUser(user) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false, message: 'This email cannot be used to create an account. Try signing in.',
      });
    }
    next(err);
  }
});

router.post('/login', limitLogin, limitAccount, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;
    if (!validEmail(email) || !validPassword(password)) {
      return res.status(400).json({ success: false, message: 'Enter a valid email and password.' });
    }
    const user = await User.findOne({ email }).select('+passwordHash +authVersion');
    if (!await verifyPassword(password, user?.passwordHash) || !user.authVersion) {
      return res.status(401).json({ success: false, message: 'Email or password is incorrect.' });
    }
    await startSession(req, res, user);
    res.json({ success: true, data: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/session', requireSession, (req, res) => {
  res.json({ success: true, data: publicUser(req.user) });
});

router.post('/logout', async (req, res, next) => {
  try {
    await endSession(req, res);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
