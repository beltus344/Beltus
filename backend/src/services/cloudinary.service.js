import { cloudinary, cloudinaryConfigured } from '../config/cloudinary.js';
import { logger } from '../config/logger.js';
import { HttpError } from '../utils/http-error.js';

const connectionErrorCodes = new Set(['EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE']);

function ensureConfigured() {
  if (!cloudinaryConfigured) throw new HttpError(503, 'FILE_STORAGE_UNAVAILABLE', 'File storage is not configured.');
}

async function uploadStream(buffer, options, requestId) {
  try {
    return await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ ...options, disable_promises: true }, (error, result) => {
        if (error || !result) return reject(error);
        resolve(result);
      });
      stream.once('error', reject);
      stream.end(buffer);
    });
  } catch (error) {
    const providerStatus = Number.isInteger(error?.http_code) ? error.http_code : undefined;
    const connectionCode = connectionErrorCodes.has(error?.code) ? error.code : undefined;
    logger.warn('Cloudinary upload failed', { requestId, folder: options.folder, providerStatus, connectionCode });

    if (providerStatus === 401) {
      throw new HttpError(502, 'FILE_STORAGE_AUTH_FAILED', 'Cloudinary rejected the upload credentials.');
    }
    if (providerStatus === 403) {
      throw new HttpError(502, 'FILE_STORAGE_UPLOAD_DENIED', 'Cloudinary denied permission to upload the file.');
    }
    if (connectionCode || providerStatus === 499) {
      throw new HttpError(502, 'FILE_STORAGE_CONNECTION_FAILED', 'The server could not complete its connection to Cloudinary. Try again.');
    }
    throw new HttpError(502, 'FILE_UPLOAD_FAILED', 'The file could not be uploaded to Cloudinary.');
  }
}

export async function uploadProfileImage(buffer, { folder = 'beltuz-crm/profile-images' } = {}) {
  ensureConfigured();
  const result = await uploadStream(buffer, {
    folder,
    resource_type: 'image',
    type: 'upload',
    unique_filename: true,
    overwrite: false,
  });
  return { publicId: result.public_id, secureUrl: result.secure_url, format: result.format, bytes: result.bytes };
}

export async function uploadBlogImage(buffer, { requestId } = {}) {
  ensureConfigured();
  const result = await uploadStream(buffer, {
    folder: 'blogs',
    resource_type: 'image',
    type: 'upload',
    unique_filename: true,
    overwrite: false,
  }, requestId);
  return { url: result.secure_url, publicId: result.public_id, format: result.format, bytes: result.bytes };
}

export async function uploadPrivateDocument(buffer, publicId) {
  ensureConfigured();
  const result = await uploadStream(buffer, {
    public_id: publicId, resource_type: 'raw', type: 'authenticated', overwrite: false, timeout: 25_000,
  });
  if (result.public_id !== publicId || result.resource_type !== 'raw' || result.type !== 'authenticated'
      || result.existing || result.bytes !== buffer.length) {
    throw new HttpError(502, 'STORAGE_MISMATCH', 'The private file upload could not be verified.');
  }
}

export function createPrivateDownloadUrl(publicId, format, { resourceType = 'raw', expiresInSeconds = 300 } = {}) {
  ensureConfigured();
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: 'authenticated',
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
  });
}

export async function deleteCloudinaryAsset(publicId, { resourceType = 'image', visibility = 'upload' } = {}) {
  ensureConfigured();
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
    type: visibility,
    invalidate: true,
  });
  return ['ok', 'not found'].includes(result.result);
}
