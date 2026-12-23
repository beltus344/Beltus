import sharp from 'sharp';
import { logger } from '../config/logger.js';
import { ClientDetails } from '../models/client-details.model.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { deleteCloudinaryAsset, uploadProfileImage } from './cloudinary.service.js';

export function directoryFormBody(request) {
  if (!request.is('multipart/form-data')) return request.body;
  try {
    return JSON.parse(request.body.profile);
  } catch {
    throw new HttpError(400, 'INVALID_PROFILE_FORM', 'The account form could not be read.');
  }
}

// Check for references after the write commits, including when a transaction is retried.
export async function removeDirectoryPhotos(ids) {
  const results = await Promise.allSettled([...new Set(ids.filter(Boolean))].map(async (id) => {
    if (!/^beltuz-crm\/(?:profile-images|employee-photos|client-photos)\/[\w.-]+$/.test(id)) return false;
    if (await User.exists({ 'profileImage.publicId': id })
      || await EmployeeDetails.exists({ 'directoryPhoto.publicId': id })
      || await ClientDetails.exists({ 'directoryPhoto.publicId': id })) return true;
    return deleteCloudinaryAsset(id);
  }));
  return results.every((result) => result.status === 'fulfilled' && result.value);
}

// Upload once outside retryable transactions. Roll back unused uploads on validation or write errors.
export async function withDirectoryPhoto(file, kind, save) {
  if (!file) return save();
  if (!file.mimetype.startsWith('image/')) {
    throw new HttpError(415, 'INVALID_PROFILE_IMAGE', 'Choose an image for the ' + kind + ' photo.');
  }
  let bytes;
  try {
    bytes = await sharp(file.buffer, { limitInputPixels: 50_000_000 })
      .rotate().resize(640, 640, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 }).toBuffer();
  } catch {
    throw new HttpError(415, 'INVALID_PROFILE_IMAGE', 'The photo could not be read. Choose a valid image up to 50 megapixels.');
  }
  const photo = await uploadProfileImage(bytes, { folder: 'beltuz-crm/' + kind + '-photos' });
  try {
    return await save(photo);
  } catch (error) {
    if (!await removeDirectoryPhotos([photo.publicId])) logger.warn('Could not clean up an unused directory photo.');
    throw error;
  }
}
