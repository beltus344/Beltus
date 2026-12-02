import { cloudinary, cloudinaryConfigured } from '../config/cloudinary.js';
import { HttpError } from '../utils/http-error.js';

function ensureConfigured() {
  if (!cloudinaryConfigured) throw new HttpError(503, 'FILE_STORAGE_UNAVAILABLE', 'File storage is not configured.');
}

function uploadStream(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error) return reject(new HttpError(502, 'FILE_UPLOAD_FAILED', 'The file could not be uploaded.'));
      if (!result) return reject(new HttpError(502, 'FILE_UPLOAD_FAILED', 'The file could not be uploaded.'));
      resolve(result);
    });
    stream.end(buffer);
  });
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

export async function uploadBlogImage(buffer) {
  ensureConfigured();
  const result = await uploadStream(buffer, {
    folder: 'blogs',
    resource_type: 'image',
    type: 'upload',
    unique_filename: true,
    overwrite: false,
  });
  return { url: result.secure_url, publicId: result.public_id, format: result.format, bytes: result.bytes };
}

export async function uploadPrivateDocument(buffer, { folder = 'beltuz-crm/private-documents', resourceType = 'raw' } = {}) {
  ensureConfigured();
  const result = await uploadStream(buffer, {
    folder,
    resource_type: resourceType,
    type: 'authenticated',
    unique_filename: true,
    overwrite: false,
  });
  return { publicId: result.public_id, resourceType: result.resource_type, format: result.format, bytes: result.bytes };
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
  return result.result === 'ok';
}
