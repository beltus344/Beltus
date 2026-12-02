import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Blog } from '../models/blog.model.js';
import { deleteCloudinaryAsset } from '../services/cloudinary.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const imageSchema = z.object({
  url: z.string().url().refine((value) => value.startsWith('https://res.cloudinary.com/'), 'Images must be stored in Cloudinary.'),
  publicId: z.string().trim().min(1).max(255).refine((value) => value.startsWith('blogs/'), 'Blog images must use the blogs folder.'),
});
const blogSchema = z.object({
  title: z.string().trim().min(3).max(180),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180),
  excerpt: z.string().trim().min(10).max(600),
  featuredImage: imageSchema.nullable().optional().default(null),
  content: z.string().trim().min(20).max(150000),
  contentImages: z.array(imageSchema).max(20).default([]),
  category: z.string().trim().min(1).max(80),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  author: z.string().trim().min(1).max(120),
  status: z.enum(['draft', 'published']).default('draft'),
  metaTitle: z.string().trim().max(180).default(''),
  metaDescription: z.string().trim().max(320).default(''),
  publishedAt: z.coerce.date().nullable().optional(),
});
const statusSchema = z.object({ status: z.enum(['draft', 'published']) });
const adminOnly = [authenticate, requirePermission('system.manage')];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAssetIds(blog) {
  return [blog?.featuredImage?.publicId, ...(blog?.contentImages || []).map((image) => image.publicId)].filter(Boolean);
}

async function removeUnusedAssets(previousIds, nextIds) {
  const keep = new Set(nextIds);
  await Promise.allSettled([...new Set(previousIds)].filter((id) => !keep.has(id)).map((publicId) => deleteCloudinaryAsset(publicId)));
}

function withPublishedDate(input, current = null) {
  if (input.status === 'published') return input.publishedAt || current?.publishedAt || new Date();
  return input.publishedAt === undefined ? current?.publishedAt || null : input.publishedAt;
}

router.get('/admin', ...adminOnly, async (request, response) => {
  const query = String(request.query.q || '').trim();
  const status = ['draft', 'published'].includes(request.query.status) ? request.query.status : undefined;
  const filter = {
    ...(status ? { status } : {}),
    ...(query ? { $or: [
      { title: { $regex: escapeRegex(query), $options: 'i' } },
      { excerpt: { $regex: escapeRegex(query), $options: 'i' } },
      { category: { $regex: escapeRegex(query), $options: 'i' } },
      { tags: { $regex: escapeRegex(query), $options: 'i' } },
    ] } : {}),
  };
  const blogs = await Blog.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
  response.json({ ok: true, data: { blogs } });
});

router.get('/admin/:id', ...adminOnly, async (request, response) => {
  const blog = await Blog.findById(request.params.id).lean();
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  response.json({ ok: true, data: { blog } });
});

router.post('/', ...adminOnly, async (request, response, next) => {
  try {
    const input = blogSchema.parse(request.body);
    const publishedAt = withPublishedDate(input);
    const blog = await Blog.create({ ...input, publishedAt });
    response.status(201).json({ ok: true, data: { blog } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'BLOG_SLUG_EXISTS', 'That blog URL is already in use. Choose a different slug.'));
    next(error);
  }
});

router.put('/:id', ...adminOnly, async (request, response, next) => {
  try {
    const input = blogSchema.parse(request.body);
    const blog = await Blog.findById(request.params.id);
    if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
    const previousAssetIds = getAssetIds(blog);
    const values = input.toJSON ? input.toJSON() : input;
    Object.assign(blog, values, { publishedAt: withPublishedDate(input, blog) });
    await blog.save();
    await removeUnusedAssets(previousAssetIds, getAssetIds(blog));
    response.json({ ok: true, data: { blog } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'BLOG_SLUG_EXISTS', 'That blog URL is already in use. Choose a different slug.'));
    next(error);
  }
});

router.patch('/:id/status', ...adminOnly, async (request, response) => {
  const { status } = statusSchema.parse(request.body);
  const blog = await Blog.findById(request.params.id);
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  blog.status = status;
  if (status === 'published' && !blog.publishedAt) blog.publishedAt = new Date();
  await blog.save();
  response.json({ ok: true, data: { blog } });
});

router.delete('/:id', ...adminOnly, async (request, response) => {
  const blog = await Blog.findById(request.params.id);
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  const assetIds = getAssetIds(blog);
  await blog.deleteOne();
  await removeUnusedAssets(assetIds, []);
  response.json({ ok: true, data: { deleted: true } });
});

router.get('/', async (request, response) => {
  const page = Math.max(1, Number.parseInt(request.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(request.query.limit, 10) || 12));
  const query = String(request.query.q || '').trim();
  const category = String(request.query.category || '').trim();
  const filter = { status: 'published', publishedAt: { $lte: new Date() }, ...(category ? { category } : {}) };
  if (query) filter.$or = [
    { title: { $regex: escapeRegex(query), $options: 'i' } },
    { excerpt: { $regex: escapeRegex(query), $options: 'i' } },
    { tags: { $regex: escapeRegex(query), $options: 'i' } },
  ];
  const [blogs, total] = await Promise.all([
    Blog.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Blog.countDocuments(filter),
  ]);
  response.set('Cache-Control', 'no-store');
  response.json({ ok: true, data: { blogs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
});

router.get('/:slug', async (request, response) => {
  const blog = await Blog.findOne({ slug: request.params.slug, status: 'published', publishedAt: { $lte: new Date() } }).lean();
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'The requested article could not be found.');
  response.json({ ok: true, data: { blog } });
});

export default router;
