import createApp from '../backend/src/app.js';
import initializeDatabase from '../backend/src/config/initializeDatabase.js';

let ready;

async function startApi() {
  if (!process.env.CLIENT_URL && process.env.VERCEL === '1') {
    const deployment = process.env.VERCEL_URL;
    const alias = process.env.VERCEL_ENV === 'production'
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL;
    process.env.CLIENT_URL = [deployment, alias].filter(Boolean).map(host => `https://${host}`).join(',');
  }
  const app = createApp({ serveFrontend: false });
  await initializeDatabase({ attempts: 1, maxPoolSize: 10 });
  return app;
}

function sendError(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ success: false, message }));
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/handler') {
    const path = url.searchParams.get('__clearflow_api');
    if (!path || !/^[a-z\d_-]+(?:\/[a-z\d_-]+)*\/?$/i.test(path)) {
      return sendError(res, 404, 'API route not found.');
    }
    url.pathname = `/api/${path}`;
    url.searchParams.delete('__clearflow_api');
    req.url = url.pathname + url.search;
  }
  if (!url.pathname.startsWith('/api/')) return sendError(res, 404, 'API route not found.');

  ready ??= startApi().catch(error => {
    ready = undefined;
    throw error;
  });
  let app;
  try {
    app = await ready;
  } catch {
    console.error('ClearFlow API initialization failed. Check CLIENT_URL and MongoDB connectivity.');
    return sendError(res, 503, 'ClearFlow API is temporarily unavailable.');
  }

  // Express owns parsing and applies the API's JSON size and format checks.
  if (Object.getOwnPropertyDescriptor(req, 'body')?.get) delete req.body;
  if (Object.getOwnPropertyDescriptor(req, 'query')?.get) delete req.query;
  return app(req, res);
}
