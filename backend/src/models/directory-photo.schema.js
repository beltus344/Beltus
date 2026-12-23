import mongoose from 'mongoose';

export const directoryPhotoSchema = new mongoose.Schema({
  publicId: { type: String, required: true },
  secureUrl: { type: String, required: true },
}, { _id: false });
