'use strict';

const mongoose = require('mongoose');

/**
 * User
 *
 * Stores workspace identities and protected sign-in credentials.
 */
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
      maxlength: [255, 'Email cannot exceed 255 characters'],
    },

    passwordHash: { type: String, select: false },
    // Keep legacy secrets excluded for records that still contain these fields.
    mfaSecret: { type: String, select: false },
    inviteHash: { type: String, select: false },
    authVersion: { type: String, select: false },
  },
  {
    timestamps: true, // adds createdAt and updatedAt automatically
  }
);

module.exports = mongoose.model('User', userSchema);
