'use strict';

const { randomBytes } = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
const Project = require('../models/Project');
const ProjectInvite = require('../models/ProjectInvite');
const User = require('../models/User');
const { digest } = require('../security/credentials');
const { ownedProject, lockProject, projectView } = require('../security/projectAccess');

const router = express.Router();
const maxMembers = 200;
const maxPendingCodes = 20;
const codeLifetime = 24 * 60 * 60 * 1000;
const activeCodes = projectId => ({ projectId, redeemedAt: null, expiresAt: { $gt: new Date() } });
const unavailable = res => res.status(404).json({ success: false, message: 'Project access is unavailable.' });
const validId = value => mongoose.isObjectIdOrHexString(value);

const limitCodes = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  keyGenerator: req => String(req.user._id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many code requests. Try again later.' },
});

router.post('/join', limitCodes, async (req, res, next) => {
  try {
    const rawCode = req.body.code;
    const code = typeof rawCode === 'string' && rawCode.length <= 64
      ? rawCode.replace(/[\s-]/g, '').toLowerCase() : '';
    if (!/^[a-f0-9]{32}$/.test(code)) {
      return res.status(400).json({ success: false, message: 'Enter a valid project code.' });
    }

    const result = await mongoose.connection.transaction(async session => {
      const codeHash = digest(code);
      const invite = await ProjectInvite.findOne({
        codeHash, redeemedAt: null, expiresAt: { $gt: new Date() },
      }).session(session).lean();
      if (!invite) return { status: 404, message: 'This project code is invalid, used, or expired.' };

      const project = await Project.findOne({
        _id: invite.projectId, createdBy: { $ne: null },
      }).session(session).lean();
      if (!project) return { status: 404, message: 'This project code is invalid, used, or expired.' };

      const userId = String(req.user._id);
      const members = project.memberIds || [];
      if (String(project.createdBy) === userId || members.some(id => String(id) === userId)) {
        return { status: 409, message: 'You already have access to this project.' };
      }
      if (members.length >= maxMembers) {
        return { status: 409, message: 'This project has reached its member limit.' };
      }

      await Project.updateOne({ _id: project._id }, { $addToSet: { memberIds: req.user._id } }, { session });
      const redeemed = await ProjectInvite.updateOne({
        _id: invite._id, ...activeCodes(project._id),
      }, {
        $set: { redeemedAt: new Date(), redeemedBy: req.user._id },
      }, { session });
      if (!redeemed.modifiedCount) {
        throw Object.assign(new Error('Project code expired during redemption'), { status: 409 });
      }
      return { project };
    });

    if (!result.project) return res.status(result.status).json({ success: false, message: result.message });
    res.json({ success: true, data: projectView(result.project, req.user) });
  } catch (err) {
    next(err);
  }
});

router.get('/:projectId/team', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    if (!validId(projectId)) return unavailable(res);
    const project = await Project.findOne(ownedProject(projectId, req.user)).select('memberIds').lean();
    if (!project) return unavailable(res);

    const [members, codes] = await Promise.all([
      User.find({ _id: { $in: project.memberIds || [] } }).select('_id name').sort({ name: 1 }).lean(),
      ProjectInvite.find(activeCodes(projectId)).select('_id createdAt expiresAt').sort({ createdAt: -1 }).lean(),
    ]);
    res.json({ success: true, data: { members, codes } });
  } catch (err) {
    next(err);
  }
});

router.post('/:projectId/codes', limitCodes, async (req, res, next) => {
  try {
    const { projectId } = req.params;
    if (!validId(projectId)) return unavailable(res);
    const code = randomBytes(16).toString('hex');
    const result = await mongoose.connection.transaction(async session => {
      if (!await lockProject(projectId, req.user, session, true)) return null;
      if (await ProjectInvite.countDocuments(activeCodes(projectId)).session(session) >= maxPendingCodes) {
        return { limitReached: true };
      }

      const [invite] = await ProjectInvite.create([{
        projectId, codeHash: digest(code), expiresAt: new Date(Date.now() + codeLifetime),
      }], { session });
      return { _id: invite._id, createdAt: invite.createdAt, expiresAt: invite.expiresAt, code };
    });
    if (!result) return unavailable(res);
    if (result.limitReached) {
      return res.status(409).json({ success: false, message: 'Revoke an unused code before creating another.' });
    }
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.delete('/:projectId/codes/:codeId', async (req, res, next) => {
  try {
    const { projectId, codeId } = req.params;
    if (!validId(projectId) || !validId(codeId)) return unavailable(res);
    const result = await mongoose.connection.transaction(async session => {
      if (!await lockProject(projectId, req.user, session, true)) return null;
      return ProjectInvite.deleteOne({ _id: codeId, ...activeCodes(projectId) }, { session });
    });
    if (!result?.deletedCount) return unavailable(res);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:projectId/members/:memberId', async (req, res, next) => {
  try {
    const { projectId, memberId } = req.params;
    if (!validId(projectId) || !validId(memberId)) return unavailable(res);
    const result = await Project.updateOne({
      ...ownedProject(projectId, req.user), memberIds: memberId,
    }, { $pull: { memberIds: memberId } });
    if (!result.modifiedCount) return unavailable(res);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
