import { AppError } from '../lib/errors.js';

function toAppError(err) {
  if (err instanceof AppError) return err;
  if (err?.type === 'entity.parse.failed') return new AppError(400, 'BAD_JSON', 'The request body is not valid JSON.');
  if (err?.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.');
  if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') return new AppError(413, 'FILE_TOO_LARGE', 'Files can be at most 10 MB.');
    return new AppError(400, 'BAD_UPLOAD', 'Upload one file in the "file" field.');
  }
  const wrapped = new AppError(500, 'INTERNAL', 'Something went wrong on our side. Please try again.');
  wrapped.cause = err;
  return wrapped;
}

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This API route does not exist.' } });
}

/** Sends every error as { error: { code, message, details? } } and logs server faults. */
export function errorHandler(logger) {
  // Express recognises error handlers by their four parameters.
  return (err, req, res, _next) => {
    const appError = toAppError(err);
    const log = req.log ?? logger;
    if (appError.cause) {
      // Unexpected faults: keep the original error and stack for debugging.
      log.error({ err: appError.cause, code: appError.code }, appError.message);
    } else if (appError.status >= 500) {
      // Known conditions such as missing configuration: no stack needed.
      log.warn({ code: appError.code }, appError.message);
    }
    if (res.headersSent) return;
    const body = { code: appError.code, message: appError.message };
    if (appError.details !== undefined) body.details = appError.details;
    res.status(appError.status).json({ error: body });
  };
}
