'use strict';

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router  = express.Router();
const limitAnalysis = rateLimit({
  windowMs: 60_000,
  limit: 8,
  keyGenerator: req => String(req.user._id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many analysis requests. Try again shortly.' },
});
const limitAnalysisService = rateLimit({
  windowMs: 60 * 60_000,
  limit: 60,
  keyGenerator: () => 'provider',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'The analysis service has reached its hourly limit.' },
});

const {
  createCommunication,
  getProjectCommunications,
  getCommunicationById,
  deleteCommunication,
  authorizeAnalysis,
  analyzeCommunicationHandler,
} = require('../controllers/communicationController');

// ── Project-scoped routes ─────────────────────────────────────────────────────
// Mounted under /api — full paths are:
//   POST /api/projects/:projectId/communications
//   GET  /api/projects/:projectId/communications
router.route('/projects/:projectId/communications')
  .post(createCommunication)
  .get(getProjectCommunications);

// ── Individual communication routes ──────────────────────────────────────────
//   GET    /api/communications/:id
//   DELETE /api/communications/:id
router.route('/communications/:id')
  .get(getCommunicationById)
  .delete(deleteCommunication);

// ── Real Gemini AI analysis route (Phase 3D-2) ────────────────────────────────
//   POST   /api/communications/:id/analyze
router.post('/communications/:id/analyze', limitAnalysis, authorizeAnalysis, limitAnalysisService, analyzeCommunicationHandler);

module.exports = router;
