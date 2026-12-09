import mongoose from 'mongoose';

const cloudinaryImageSchema = new mongoose.Schema({
  url: { type: String, required: true, trim: true },
  publicId: { type: String, required: true, trim: true },
}, { _id: false });

const blogSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 180 },
  excerpt: { type: String, trim: true, maxlength: 600, default: '' },
  featuredImage: { type: cloudinaryImageSchema, default: null },
  content: { type: String, maxlength: 150000, default: '' },
  contentHtml: { type: String, maxlength: 150000, default: null },
  contentImages: { type: [cloudinaryImageSchema], default: [] },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  tags: { type: [String], default: [], validate: [(items) => items.length <= 20, 'A blog can have up to 20 tags.'] },
  author: { type: String, required: true, trim: true, maxlength: 120 },
  status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
  metaTitle: { type: String, trim: true, maxlength: 180, default: '' },
  metaDescription: { type: String, trim: true, maxlength: 320, default: '' },
  publishedAt: { type: Date, default: null },
  revisions: {
    type: [new mongoose.Schema({
      savedAt: { type: Date, required: true },
      snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    })],
    default: [],
    select: false,
  },
}, { timestamps: true, collection: 'blogs', optimisticConcurrency: true });

blogSchema.index({ status: 1, publishedAt: -1 });
blogSchema.index({ category: 1, status: 1, publishedAt: -1 });

export const Blog = mongoose.models.Blog || mongoose.model('Blog', blogSchema);
