import mongoose from 'mongoose';

const cloudinaryImageSchema = new mongoose.Schema({
  url: { type: String, required: true, trim: true },
  publicId: { type: String, required: true, trim: true },
}, { _id: false });

const blogSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 180 },
  excerpt: { type: String, required: true, trim: true, maxlength: 600 },
  featuredImage: { type: cloudinaryImageSchema, default: null },
  content: { type: String, required: true, maxlength: 150000 },
  contentImages: { type: [cloudinaryImageSchema], default: [] },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  tags: { type: [String], default: [], validate: [(items) => items.length <= 20, 'A blog can have up to 20 tags.'] },
  author: { type: String, required: true, trim: true, maxlength: 120 },
  status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
  metaTitle: { type: String, trim: true, maxlength: 180, default: '' },
  metaDescription: { type: String, trim: true, maxlength: 320, default: '' },
  publishedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'blogs' });

blogSchema.index({ status: 1, publishedAt: -1 });
blogSchema.index({ category: 1, status: 1, publishedAt: -1 });

export const Blog = mongoose.models.Blog || mongoose.model('Blog', blogSchema);
