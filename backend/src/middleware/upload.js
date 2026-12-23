import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { HttpError } from '../utils/http-error.js';

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'application/pdf']);

export const upload = multer({
  storage: multer.memoryStorage(),
  // An employee form can include three salary slips and one profile photo.
  limits: { fileSize: 8 * 1024 * 1024, files: 4 },
  fileFilter(_request, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      return callback(new HttpError(415, 'UNSUPPORTED_FILE_TYPE', 'Upload a JPG, PNG, WebP, GIF, AVIF, or PDF file.'));
    }
    callback(null, true);
  },
});

export async function verifyFileSignatures(request, _response, next) {
  try {
    const files = request.file ? [request.file] : Object.values(request.files || {}).flat();
    for (const file of files) {
      const detected = await fileTypeFromBuffer(file.buffer);
      if (!detected || detected.mime !== file.mimetype || !allowedTypes.has(detected.mime)) {
        throw new HttpError(415, 'INVALID_FILE_CONTENT', 'The uploaded file content does not match an allowed file type.');
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}
