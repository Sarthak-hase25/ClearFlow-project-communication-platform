'use strict';

const mongoose      = require('mongoose');
const Project       = require('../models/Project');
const Communication = require('../models/Communication');
const Insight       = require('../models/Insight');
const Action        = require('../models/Action');
const Decision      = require('../models/Decision');
const Risk          = require('../models/Risk');
const ProjectInvite = require('../models/ProjectInvite');
const { ownedProject, projectScope, projectFilter, projectView, pickStringFields } = require('../security/projectAccess');

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Returns true if `id` is a syntactically valid MongoDB ObjectId. */
function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

const editableFields = ['name', 'description', 'status', 'location', 'clientName', 'type'];

// ─── Controllers ─────────────────────────────────────────────────────────────

/**
 * POST /api/projects
 * Create a new project.
 */
async function createProject(req, res, next) {
  try {
    const data = pickStringFields(req.body, editableFields);
    const project = await Project.create({ ...data, createdBy: req.user._id });

    res.status(201).json({ success: true, data: projectView(project.toObject(), req.user) });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects
 * Return all projects, newest first.
 */
async function getAllProjects(req, res, next) {
  try {
    const projects = await Project.find(projectScope(req.user)).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: projects.map(project => projectView(project, req.user)) });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:id
 * Return a single project by ID.
 */
async function getProjectById(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    const project = await Project.findOne(projectFilter(id, req.user)).lean();
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    res.json({ success: true, data: projectView(project, req.user) });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/projects/:id
 * Update allowed project fields.
 */
async function updateProject(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    const updates = pickStringFields(req.body, editableFields);

    const project = await Project.findOneAndUpdate(
      ownedProject(id, req.user),
      { $set: updates },
      {
        new: true,          // return the updated document
        runValidators: true, // apply schema validation on update
      }
    ).lean();

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    res.json({ success: true, data: projectView(project, req.user) });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/projects/:id
 * Delete a project and cascade delete all associated communications,
 * insights, actions, decisions, and risks to preserve data integrity.
 */
async function deleteProject(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    const project = await mongoose.connection.transaction(async session => {
      const deleted = await Project.findOneAndDelete(ownedProject(id, req.user), { session });
      if (!deleted) return null;
      for (const Model of [Communication, Insight, Action, Decision, Risk, ProjectInvite]) {
        await Model.deleteMany({ projectId: id }, { session });
      }
      return deleted;
    });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    res.json({
      success: true,
      message: 'Project deleted',
      data: { id: project._id },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createProject,
  getAllProjects,
  getProjectById,
  updateProject,
  deleteProject,
};
