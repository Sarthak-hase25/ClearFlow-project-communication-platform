'use strict';

require('dotenv').config();

const dns = require('node:dns');
const initializeDatabase = require('./config/initializeDatabase');
const createApp = require('./app');

dns.setDefaultResultOrder('ipv4first');

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 5000);
  await initializeDatabase();
  app.listen(port, () => console.info(`ClearFlow listening on port ${port}.`));
}

startServer().catch(() => {
  console.error('ClearFlow startup failed. Check server configuration and database connectivity.');
  process.exit(1);
});
