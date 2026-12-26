import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Blog } from '../models/blog.model.js';
import { sanitizeBlogHtml } from '../config/blog-content.mjs';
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
  excerpt: z.string().trim().max(600),
  featuredImage: imageSchema.nullable().optional().default(null),
  content: z.string().trim().max(150000),
  contentHtml: z.string().max(150000).transform(sanitizeBlogHtml).pipe(z.string().max(150000)).nullable().optional(),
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
const adminOnly = [authenticate, requirePermission('system.manage', { page: 'blog' })];
const revisionLimit = 8;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAssetIds(blog) {
  return [blog?.featuredImage?.publicId, ...(blog?.contentImages || []).map((image) => image.publicId)].filter(Boolean);
}

function retainedAssets(blog) {
  return [...getAssetIds(blog), ...(blog.revisions || []).flatMap(({ snapshot }) => getAssetIds(snapshot))];
}

function requirePublishable(blog) {
  if (blog.status !== 'published') return;
  if (blog.excerpt.trim().length < 10) {
    throw new HttpError(422, 'BLOG_EXCERPT_REQUIRED', 'Add an excerpt of at least 10 characters before publishing.');
  }
  const hasContent = blog.contentHtml != null
    ? /<img\b/.test(blog.contentHtml) || Boolean(blog.contentHtml.replace(/<[^>]*>|&nbsp;|&#160;/g, '').trim())
    : Boolean(blog.content.trim());
  if (!hasContent) throw new HttpError(422, 'BLOG_CONTENT_REQUIRED', 'Write some article content before publishing.');
}

async function saveBlog(blog) {
  try {
    await blog.save();
  } catch (error) {
    if (error.name === 'VersionError') throw new HttpError(409, 'BLOG_CHANGED', 'This post was changed elsewhere. Reopen it and recover your unsaved edits.');
    throw error;
  }
}

async function removeUnusedAssets(previousIds, nextIds) {
  const keep = new Set(nextIds);
  await Promise.allSettled([...new Set(previousIds)].filter((id) => !keep.has(id)).map((publicId) => deleteCloudinaryAsset(publicId)));
}

function withPublishedDate(input, current = null) {
  if (input.status === 'published') {
    // Clearing a future date explicitly publishes now. Preserve the original date on live articles.
    if (input.publishedAt === null && current?.publishedAt > new Date()) return new Date();
    return input.publishedAt || current?.publishedAt || new Date();
  }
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
  if (request.query.view === 'library') {
    // Mobile browsing and calendar filters only need metadata. Fetch the body when a post opens.
    const after = z.string().regex(/^[a-f0-9]{24}$/i).optional().parse(request.query.after);
    if (after) filter._id = { $lt: after };
    const blogs = await Blog.find(filter).select('title slug excerpt featuredImage.url category tags author status publishedAt updatedAt')
      .sort({ _id: -1 }).limit(201).lean();
    const more = blogs.length > 200;
    if (more) blogs.pop();
    return response.set('Cache-Control', 'private, no-store').json({
      ok: true, data: { blogs, next: more ? String(blogs.at(-1)._id) : null },
    });
  }
  const blogs = await Blog.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
  response.json({ ok: true, data: { blogs } });
});

router.get('/admin/:id', ...adminOnly, async (request, response) => {
  const blog = await Blog.findById(request.params.id).lean();
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  response.json({ ok: true, data: { blog } });
});

router.get('/admin/:id/revisions', ...adminOnly, async (request, response) => {
  const blog = await Blog.findById(request.params.id).select('+revisions').lean();
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  response.json({ ok: true, data: { revisions: [...(blog.revisions || [])].reverse() } });
});

router.post('/', ...adminOnly, async (request, response, next) => {
  try {
    const input = blogSchema.parse(request.body);
    requirePublishable(input);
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
    const blog = await Blog.findById(request.params.id).select('+revisions');
    if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
    const baseUpdatedAt = z.iso.datetime().optional().parse(request.body?.baseUpdatedAt);
    if (baseUpdatedAt && baseUpdatedAt !== blog.updatedAt?.toISOString()) {
      throw new HttpError(409, 'BLOG_CHANGED', 'This post was changed elsewhere. Reopen it and recover your unsaved edits.');
    }
    const previousAssetIds = retainedAssets(blog);
    const previous = blog.toObject();
    const snapshot = Object.fromEntries(Object.keys(blogSchema.shape).map((key) => [key, previous[key]]));
    Object.assign(blog, input, { publishedAt: withPublishedDate(input, blog) });
    requirePublishable(blog);
    if (blog.isModified()) {
      blog.revisions = [...(blog.revisions || []), { savedAt: previous.updatedAt || new Date(), snapshot }].slice(-revisionLimit);
      await saveBlog(blog);
      await removeUnusedAssets(previousAssetIds, retainedAssets(blog));
    }
    const { revisions: _revisions, ...updated } = blog.toObject();
    response.json({ ok: true, data: { blog: updated } });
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
  requirePublishable(blog);
  if (status === 'published' && !blog.publishedAt) blog.publishedAt = new Date();
  await saveBlog(blog);
  response.json({ ok: true, data: { blog } });
});

router.delete('/:id', ...adminOnly, async (request, response) => {
  const blog = await Blog.findById(request.params.id).select('+revisions');
  if (!blog) throw new HttpError(404, 'BLOG_NOT_FOUND', 'Blog post was not found.');
  const assetIds = retainedAssets(blog);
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
