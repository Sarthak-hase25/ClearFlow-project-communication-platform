'use strict';

const mongoose      = require('mongoose');
const Communication = require('../models/Communication');
const Insight       = require('../models/Insight');
const Action        = require('../models/Action');
const Decision      = require('../models/Decision');
const Risk          = require('../models/Risk');
const { analyzeCommunication, GEMINI_MODEL } = require('../services/geminiService');
const { canAccessProject, lockProject, accessibleChildFilter, pickStringFields } = require('../security/projectAccess');

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

const editableFields = ['content', 'sourceType', 'senderName', 'senderRole', 'subject', 'communicationDate'];

/**
 * Replace the analysis atomically after confirming the source still exists.
 */
async function persistAnalysis(communication, analysis, user) {
  const links = { projectId: communication.projectId, communicationId: communication._id };
  return mongoose.connection.transaction(async session => {
    if (!await lockProject(links.projectId, user, session, true)) return null;
    if (!await Communication.exists({ _id: links.communicationId, projectId: links.projectId }).session(session)) {
      return null;
    }

    const sessionOpt = { session };
    const insight = await Insight.findOneAndUpdate(links, {
      $set: { summary: analysis.summary, model: GEMINI_MODEL, analyzedAt: new Date() },
    }, { ...sessionOpt, new: true, upsert: true, runValidators: true });

    for (const Model of [Action, Decision, Risk]) {
      await Model.deleteMany(links, sessionOpt);
    }

    // 2. Persist Actions
    let actions = [];
    if (analysis.actions && analysis.actions.length > 0) {
      const actionDocs = analysis.actions.map(a => ({
        projectId: communication.projectId,
        communicationId: communication._id,
        insightId: insight._id,
        title: a.title,
        description: a.description || null,
        assignee: a.assignee || null,
        priority: a.priority || null,
        deadline: a.deadline ? new Date(a.deadline) : null,
        status: 'pending',
      }));
      actions = await Action.insertMany(actionDocs, sessionOpt);
    }

    // 3. Persist Decisions
    let decisions = [];
    if (analysis.decisions && analysis.decisions.length > 0) {
      const decisionDocs = analysis.decisions.map(d => ({
        projectId: communication.projectId,
        communicationId: communication._id,
        insightId: insight._id,
        title: d.title,
        description: d.description || null,
        decidedBy: d.decidedBy || null,
        decisionDate: d.decisionDate ? new Date(d.decisionDate) : null,
        status: 'open',
      }));
      decisions = await Decision.insertMany(decisionDocs, sessionOpt);
    }

    // 4. Persist Risks
    let risks = [];
    if (analysis.risks && analysis.risks.length > 0) {
      const riskDocs = analysis.risks.map(r => ({
        projectId: communication.projectId,
        communicationId: communication._id,
        insightId: insight._id,
        title: r.title,
        description: r.description || null,
        severity: r.severity || null,
        impact: r.impact || null,
        status: 'open',
      }));
      risks = await Risk.insertMany(riskDocs, sessionOpt);
    }

    return { insight, actions, decisions, risks };
  });
}

/**
 * POST /api/projects/:projectId/communications
 *
 * Create a communication under a project.
 * The `content` field is stored exactly as submitted — no AI processing here.
 */
async function createCommunication(req, res, next) {
  try {
    const { projectId } = req.params;

    if (!isValidObjectId(projectId)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    const data = pickStringFields(req.body, editableFields);
    const communication = await mongoose.connection.transaction(async session => {
      if (!await lockProject(projectId, req.user, session)) return null;
      const [created] = await Communication.create([{
        ...data,
        senderName: data.sourceType === 'team_update' ? req.user.name : data.senderName,
        projectId,
        postedBy: req.user._id,
        postedByName: req.user.name,
      }], { session });
      return created;
    });
    if (!communication) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    res.status(201).json({ success: true, data: communication });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:projectId/communications
 *
 * Return all communications for a project, newest first.
 */
async function getProjectCommunications(req, res, next) {
  try {
    const { projectId } = req.params;

    if (!isValidObjectId(projectId)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    if (!await canAccessProject(projectId, req.user)) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const [communications, insights] = await Promise.all([
      Communication.find({ projectId }).sort({ createdAt: -1 }).lean(),
      Insight.find({ projectId }).select('_id communicationId').lean(),
    ]);

    const insightMap = new Map(
      insights.map(i => [i.communicationId.toString(), i._id.toString()])
    );

    const enrichedComms = communications.map(c => ({
      ...c,
      hasInsight: insightMap.has(c._id.toString()),
      insightId: insightMap.get(c._id.toString()) || null,
    }));

    res.json({ success: true, data: enrichedComms });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/communications/:id
 *
 * Return a single communication by its own ID.
 */
async function getCommunicationById(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid communication ID' });
    }

    const filter = await accessibleChildFilter(Communication, { _id: id }, req.user);
    const communication = filter && await Communication.findOne(filter).lean();
    if (!communication) {
      return res.status(404).json({ success: false, message: 'Communication not found' });
    }

    const insight = await Insight.findOne({ communicationId: id, projectId: filter.projectId }).select('_id').lean();
    const enrichedComm = {
      ...communication,
      hasInsight: Boolean(insight),
      insightId: insight ? insight._id : null,
    };

    res.json({ success: true, data: enrichedComm });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/communications/:id
 *
 * Delete a single communication and cascade deletion to dependent AI records
 * (Insight, Actions, Decisions, Risks) to maintain source traceability integrity.
 */
async function deleteCommunication(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid communication ID' });
    }

    const filter = await accessibleChildFilter(Communication, { _id: id }, req.user, true);
    const communication = filter && await mongoose.connection.transaction(async session => {
      if (!await lockProject(filter.projectId, req.user, session, true)) return null;
      const deleted = await Communication.findOneAndDelete(filter, { session });
      if (!deleted) return null;
      const links = { communicationId: id, projectId: filter.projectId };
      for (const Model of [Insight, Action, Decision, Risk]) {
        await Model.deleteMany(links, { session });
      }
      return deleted;
    });
    if (!communication) {
      return res.status(404).json({ success: false, message: 'Communication not found' });
    }

    res.json({
      success: true,
      message: 'Communication deleted',
      data: { id: communication._id },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/communications/:id/analyze
 *
 * Runs Gemini AI communication analysis, extracts Actions, Decisions, and Risks,
 * creates/updates the 1:1 Insight record, and persists all extracted items with
 * full source traceability.
 */
async function authorizeAnalysis(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid communication ID' });
    }

    const filter = await accessibleChildFilter(Communication, { _id: id }, req.user, true);
    const communication = filter && await Communication.findOne(filter);
    if (!communication) {
      return res.status(404).json({ success: false, message: 'Communication not found' });
    }
    req.communicationForAnalysis = communication;
    next();
  } catch (err) {
    next(err);
  }
}

async function analyzeCommunicationHandler(req, res, next) {
  try {
    const communication = req.communicationForAnalysis;
    // Call the Gemini service layer
    let analysis;
    try {
      analysis = await analyzeCommunication(communication);
    } catch (aiErr) {
      console.error('Communication analysis provider request failed.');
      const isConfigError = aiErr.message && aiErr.message.includes('GEMINI_API_KEY');
      const isQuotaError =
        aiErr.status === 429 ||
        (aiErr.message && /429|resource_exhausted|quota|rate limit/i.test(aiErr.message));

      if (isConfigError) {
        return res.status(500).json({
          success: false,
          message: 'Gemini API key is not configured on the server.',
        });
      }

      if (isQuotaError) {
        return res.status(429).json({
          success: false,
          message: 'Gemini API free tier quota limit reached. Please wait a moment and try again.',
        });
      }

      return res.status(502).json({
        success: false,
        message: 'Failed to analyze communication with AI service. Please try again later.',
      });
    }

    // Persist Insight, Actions, Decisions, and Risks with duplicate protection
    const persisted = await persistAnalysis(communication, analysis, req.user);
    if (!persisted) {
      return res.status(404).json({ success: false, message: 'Communication not found' });
    }

    return res.json({
      success: true,
      data: {
        communication,
        insight: persisted.insight,
        actions: persisted.actions,
        decisions: persisted.decisions,
        risks: persisted.risks,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createCommunication,
  getProjectCommunications,
  getCommunicationById,
  deleteCommunication,
  authorizeAnalysis,
  analyzeCommunicationHandler,
};
