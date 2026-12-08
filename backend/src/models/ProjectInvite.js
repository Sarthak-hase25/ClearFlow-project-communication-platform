'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  codeHash: { type: String, required: true, unique: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
  redeemedAt: { type: Date, default: null },
  redeemedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

schema.index({ projectId: 1, redeemedAt: 1, expiresAt: 1 });

module.exports = mongoose.model('ProjectInvite', schema);
