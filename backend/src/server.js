'use strict';

require('dotenv').config();

const dns = require('node:dns');
const connectDB = require('./config/database');
const createApp = require('./app');
const User = require('./models/User');
const Session = require('./models/Session');
const ProjectInvite = require('./models/ProjectInvite');

dns.setDefaultResultOrder('ipv4first');

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 5000);
  await connectDB();
  await Promise.all([User.init(), Session.init(), ProjectInvite.init()]);
  app.listen(port, () => console.info(`ClearFlow listening on port ${port}.`));
}

startServer().catch(() => {
  console.error('ClearFlow startup failed. Check server configuration and database connectivity.');
  process.exit(1);
});
