import { Router } from 'express';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { upload, verifyFileSignatures } from '../middleware/upload.js';
import { deleteCloudinaryAsset, uploadBlogImage, uploadPrivateDocument, uploadProfileImage } from '../services/cloudinary.service.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();

router.post('/profile-image', authenticate, upload.single('file'), verifyFileSignatures, async (request, response, next) => {
  try {
    if (!request.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a profile image to upload.');
    if (!request.file.mimetype.startsWith('image/')) throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', 'Upload an image file.');
    const asset = await uploadProfileImage(request.file.buffer);
    try {
      const user = await User.findById(request.user.id);
      if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
      const previousImage = user.profileImage;
      user.profileImage = asset;
      user.markModified('profileImage');
      await user.save();
      if (previousImage?.publicId && previousImage.publicId !== asset.publicId) {
        await deleteCloudinaryAsset(previousImage.publicId).catch(() => {});
      }
      response.status(201).json({ ok: true, data: { asset } });
    } catch (error) {
      await deleteCloudinaryAsset(asset.publicId).catch(() => {});
      throw error;
    }
  } catch (error) { next(error); }
});

router.delete('/profile-image', authenticate, async (request, response, next) => {
  try {
    const user = await User.findById(request.user.id);
    if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
    const image = user.profileImage;
    if (image?.publicId) await deleteCloudinaryAsset(image.publicId);
    user.profileImage = null;
    user.markModified('profileImage');
    await user.save();
    response.json({ ok: true, data: { removed: true } });
  } catch (error) { next(error); }
});

router.post('/employee-document', authenticate, requirePermission('employees.manage', { page: 'employees' }), upload.single('file'), verifyFileSignatures, async (request, response, next) => {
  try {
    if (!request.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a document to upload.');
    const asset = await uploadPrivateDocument(request.file.buffer, { resourceType: 'raw' });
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
