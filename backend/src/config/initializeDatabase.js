'use strict';

const connectDB = require('./database');
const User = require('../models/User');
const Session = require('../models/Session');
const ProjectInvite = require('../models/ProjectInvite');

async function initializeDatabase(options) {
  await connectDB(options);
  await Promise.all([User.init(), Session.init(), ProjectInvite.init()]);
}

module.exports = initializeDatabase;
