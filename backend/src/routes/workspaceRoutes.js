'use strict';

const express = require('express');
const Project = require('../models/Project');
const Communication = require('../models/Communication');
const Insight = require('../models/Insight');
const Action = require('../models/Action');
const Decision = require('../models/Decision');
const Risk = require('../models/Risk');
const { projectScope, projectView } = require('../security/projectAccess');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const projects = await Project.find(projectScope(req.user)).sort({ createdAt: -1 }).lean();
    const scope = { projectId: { $in: projects.map(project => project._id) } };
    const [communications, insights, actions, decisions, risks] = projects.length
      ? await Promise.all([Communication, Insight, Action, Decision, Risk].map(
        Model => Model.find(scope).sort({ createdAt: -1 }).lean(),
      ))
      : [[], [], [], [], []];
    res.json({ success: true, data: {
      projects: projects.map(project => projectView(project, req.user)),
      communications, insights, actions, decisions, risks,
    } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
