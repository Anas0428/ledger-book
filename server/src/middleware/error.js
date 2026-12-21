import { AppError } from '../core/errors.js';
import { isTransientDbError } from '../db/database.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Endpoint not found' });
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;
  if (err instanceof AppError) {
    const body = { error: err.message };
    if (err.fields) body.fields = err.fields;
    return res.status(err.status).json(body);
  }
  if (isTransientDbError(err)) {
    console.warn('[gtex] database starting up:', err.code || err.message);
    res.setHeader('Retry-After', '2');
    return res.status(503).json({
      error: 'The database is waking up. This can take a few seconds on the first load.',
      code: 'db_starting',
      retryable: true,
    });
  }
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'A record with these values already exists.' });
  }
  if (err?.code === '23503' || err?.code === '23502') {
    return res.status(422).json({ error: 'The record references data that does not exist or is incomplete.' });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'The selected file is larger than the 5 MB limit.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed request body.' });
  }
  console.error('[gtex]', err);
  return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
}
