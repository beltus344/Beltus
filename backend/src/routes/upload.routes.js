import { cleanFiles, queueFileCleanup, stageQualification } from '../services/private-file.service.js';
import { removeDirectoryPhotos } from '../services/directory-photo.service.js';
import { Router } from 'express';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { upload, verifyFileSignatures } from '../middleware/upload.js';
import { uploadBlogImage, uploadProfileImage } from '../services/cloudinary.service.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();

async function replaceProfileImage(id, asset) {
  const previous = await User.db.transaction(async (session) => {
    const user = await User.findOneAndUpdate({ _id: id, deletedAt: null }, { $set: { profileImage: asset } },
      { session, returnDocument: 'before' }).select('profileImage').lean();
    if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
    const ids = [user.profileImage?.publicId];
    await queueFileCleanup(ids, session);
    return ids;
  });
  await cleanFiles(previous);
}

router.post('/profile-image', authenticate, upload.single('file'), verifyFileSignatures, async (request, response, next) => {
  try {
    if (!request.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a profile image to upload.');
    if (!request.file.mimetype.startsWith('image/')) throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', 'Upload an image file.');
    const asset = await uploadProfileImage(request.file.buffer);
    try {
      await replaceProfileImage(request.user.id, asset);
    } catch (error) {
      await removeDirectoryPhotos([asset.publicId]);
      throw error;
    }
    response.status(201).json({ ok: true, data: { asset } });
  } catch (error) { next(error); }
});

router.delete('/profile-image', authenticate, async (request, response) => {
  await replaceProfileImage(request.user.id, null);
  response.json({ ok: true, data: { removed: true } });
});

router.post('/employee-document', authenticate, requirePermission('employees.manage', { page: 'employees' }), upload.single('file'), verifyFileSignatures, async (request, response, next) => {
  try {
    if (!request.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a document to upload.');
    const asset = await stageQualification(request.file.buffer, request.user.id);
    response.status(201).json({ ok: true, data: { asset: { ...asset, originalName: request.file.originalname } } });
  } catch (error) { next(error); }
});

router.post('/blog-image', authenticate, requirePermission('system.manage', { page: 'blog' }), upload.single('file'), verifyFileSignatures, async (request, response, next) => {
  try {
    if (!request.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a blog image to upload.');
    if (!request.file.mimetype.startsWith('image/')) throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', 'Upload a JPG, PNG, WebP, GIF, or AVIF image.');
    const asset = await uploadBlogImage(request.file.buffer, { requestId: request.id });
    response.status(201).json({ ok: true, data: { asset } });
  } catch (error) { next(error); }
});

export default router;
