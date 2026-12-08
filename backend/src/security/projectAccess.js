'use strict';

const Project = require('../models/Project');

function ownedProject(id, user) {
  return { _id: id, createdBy: user._id };
}

function projectScope(user) {
  return { $or: [{ createdBy: user._id }, { createdBy: { $ne: null }, memberIds: user._id }] };
}

function projectFilter(id, user, adminOnly = false) {
  return adminOnly ? ownedProject(id, user) : { _id: id, ...projectScope(user) };
}

function canAccessProject(id, user, adminOnly = false) {
  return Project.exists(projectFilter(id, user, adminOnly));
}

async function lockProject(id, user, session, adminOnly = false) {
  // Serialize dependent writes with membership changes and project deletion.
  const result = await Project.updateOne(
    projectFilter(id, user, adminOnly), { $inc: { __v: 1 } }, { session, timestamps: false },
  );
  return result.matchedCount === 1;
}

async function accessibleChildFilter(Model, lookup, user, adminOnly = false) {
  const record = await Model.findOne(lookup).select('_id projectId').lean();
  if (!record || !await canAccessProject(record.projectId, user, adminOnly)) return null;
  return { _id: record._id, projectId: record.projectId };
}

function projectView(project, user) {
  const visible = { ...project };
  delete visible.memberIds;
  delete visible.__v;
  return { ...visible, role: String(project.createdBy) === String(user._id) ? 'admin' : 'member' };
}

function pickStringFields(body, fields) {
  const values = {};
  for (const field of fields) {
    if (!Object.hasOwn(body, field)) continue;
    const value = body[field];
    if (value !== null && typeof value !== 'string') {
      throw Object.assign(new Error('Invalid field type'), { status: 400 });
    }
    values[field] = value;
  }
  return values;
}

module.exports = {
  ownedProject, projectScope, projectFilter, canAccessProject, lockProject,
  accessibleChildFilter, projectView, pickStringFields,
};
