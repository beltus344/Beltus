import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';

const configured = Boolean(env.CLOUDINARY_URL || env.CLOUDINARY_CLOUD_NAME);
if (env.CLOUDINARY_URL) {
  // The Cloudinary SDK reads CLOUDINARY_URL directly from the process environment.
  cloudinary.config();
} else if (configured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export { cloudinary, configured as cloudinaryConfigured };
