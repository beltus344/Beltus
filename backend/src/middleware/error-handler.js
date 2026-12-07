import { ZodError } from 'zod';
import multer from 'multer';
import { logger } from '../config/logger.js';
import { captureOperationalError } from '../config/sentry.js';
import { HttpError } from '../utils/http-error.js';

export function notFound(request, response) {
  response.status(404).json({
    ok: false,
    error: { code: 'NOT_FOUND', message: 'The requested resource was not found.', requestId: request.id },
  });
}

export function errorHandler(error, request, response, _next) {
  if (response.headersSent) {
    captureOperationalError(error, { source: 'express' });
    return _next(error);
  }
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return response.status(tooLarge ? 413 : 400).json({
      ok: false,
      error: { code: error.code, message: tooLarge ? 'The uploaded file is too large.' : 'The upload could not be processed.', requestId: request.id },
    });
  }
  if (error instanceof ZodError) {
    return response.status(422).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted information.',
        fields: error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
        requestId: request.id,
      },
    });
  }

  const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  const expectedError = error instanceof HttpError;
  const code = expectedError || status < 500 ? error.code || 'REQUEST_ERROR' : 'INTERNAL_ERROR';
  if (status >= 500) {
    captureOperationalError(error, { source: 'express' });
    logger.error('Request failed', { requestId: request.id, name: error.name || 'Error', code: error.code || 'UNHANDLED' });
  }
  return response.status(status).json({
    ok: false,
    error: {
      code,
      message: expectedError || status < 500 ? error.message : 'An unexpected error occurred.',
      requestId: request.id,
    },
  });
}
