'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const path = require('node:path');

const errorHandler = require('./middleware/errorHandler');
const { requireSession } = require('./security/session');
const authRoutes = require('./routes/authRoutes');
const healthRoutes = require('./routes/health');
const projectRoutes = require('./routes/projectRoutes');
const communicationRoutes = require('./routes/communicationRoutes');
const intelligenceRoutes = require('./routes/intelligenceRoutes');
const workspaceRoutes = require('./routes/workspaceRoutes');

function createApp({ serveFrontend = true } = {}) {
  const production = process.env.NODE_ENV === 'production';
  const origins = (process.env.CLIENT_URL || (production ? '' : 'http://localhost:5173'))
    .split(',').map(origin => origin.trim()).filter(Boolean);
  if (!origins.length || origins.some(origin => {
    const url = new URL(origin);
    return url.origin !== origin || !['http:', 'https:'].includes(url.protocol) ||
      (production && url.protocol !== 'https:');
  })) {
    throw new Error('CLIENT_URL must contain exact origins and use HTTPS in production.');
  }

  const app = express();
  const trustedProxies = (process.env.TRUSTED_PROXY_CIDRS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (trustedProxies.length) app.set('trust proxy', trustedProxies);
  else if (process.env.VERCEL === '1') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
      },
    },
    strictTransportSecurity: production ? { maxAge: 31536000 } : false,
    referrerPolicy: { policy: 'no-referrer' },
  }));
  app.use((req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin && !origins.includes(origin)) {
      return res.status(403).json({ success: false, message: 'Request origin is not allowed.' });
    }
    next();
  });
  api.use(cors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-ArchFlow-Request'],
  }));
  api.use(rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests. Try again shortly.' },
  }));
  api.use((req, res, next) => {
    const hasBody = req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0;
    const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!safeMethod && req.get('X-ArchFlow-Request') !== '1') {
      return res.status(403).json({ success: false, message: 'Required request header is missing.' });
    }
    if (hasBody && !req.is('application/json')) {
      return res.status(415).json({ success: false, message: 'Only JSON request bodies are accepted.' });
    }
    next();
  });
  api.use(express.json({ limit: '256kb', inflate: false }));
  api.use((req, res, next) => {
    if (Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: 'A JSON object is required.' });
    }
    req.body ??= {};
    next();
  });

  api.use('/health', healthRoutes);
  api.use('/auth', authRoutes);
  api.use(requireSession);
  api.use('/workspace', workspaceRoutes);
  api.use('/projects', projectRoutes);
  api.use(communicationRoutes);
  api.use(intelligenceRoutes);
  api.use((req, res) => res.status(404).json({ success: false, message: 'API route not found.' }));
  app.use('/api', api);

  if (serveFrontend) {
    const frontend = path.resolve(__dirname, '../../dist');
    app.use((req, res, next) => {
      if (decodeURIComponent(req.path).toLowerCase().endsWith('.map')) return res.sendStatus(404);
      next();
    });
    app.use(express.static(frontend, { dotfiles: 'deny' }));
    app.get(/^(?!\/assets\/)/, (req, res, next) => {
      if (!req.accepts('html') || path.extname(req.path)) return next();
      res.sendFile(path.join(frontend, 'index.html'), { cacheControl: false }, err => {
        if (err) next(err);
      });
    });
  }
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
