'use strict';

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = Number(err.statusCode || err.status);
  if (err.name === 'ValidationError' || err.name === 'CastError' || err instanceof URIError) status = 400;
  if (err.code === 11000) status = 409;
  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500;

  const messages = {
    400: 'Request data is invalid.',
    403: 'Request is forbidden.',
    404: 'Resource not found.',
    409: 'This record conflicts with an existing record.',
    413: 'Request body is too large.',
    415: 'Request body format is not supported.',
  };
  if (status >= 500) console.error('ClearFlow could not complete a request.');
  res.status(status).json({ success: false, message: messages[status] || 'Unable to complete the request.' });
}

module.exports = errorHandler;
