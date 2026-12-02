import { services } from '@/data/services';
import { projects } from '@/data/projects';
import { posts } from '@/data/blog';
import { baseUrl } from '@/lib/seo';

const API_BASE = (process.env.CRM_API_INTERNAL_URL || process.env.NEXT_PUBLIC_CRM_API_URL || 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');
const BLOG_API = `${API_BASE.replace(/\/api\/v1$/, '')}/api/v1/blogs`;

export default async function sitemap() {
  const now = new Date();

  const staticRoutes = [
    { path: '/', priority: 1, changeFrequency: 'weekly' },
    { path: '/about', priority: 0.8, changeFrequency: 'monthly' },
    { path: '/services', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/portfolio', priority: 0.8, changeFrequency: 'monthly' },
    { path: '/blog', priority: 0.9, changeFrequency: 'weekly' },
    { path: '/contact', priority: 0.9, changeFrequency: 'yearly' },
    { path: '/prices', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/careers', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/privacy-policy', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/terms', priority: 0.3, changeFrequency: 'yearly' },
  ];

  let cmsPosts = [];
  try {
    const response = await fetch(`${BLOG_API}?limit=100`, { cache: 'no-store' });
    if (response.ok) {
      const payload = await response.json();
      cmsPosts = payload?.data?.blogs || [];
    }
  } catch {}
  const editorialSlugs = new Set(posts.map((post) => post.slug));

  return [
    ...staticRoutes.map((r) => ({
      url: `${baseUrl}${r.path}`,
      lastModified: now,
      changeFrequency: r.changeFrequency,
      priority: r.priority,
    })),
    ...services.map((s) => ({
      url: `${baseUrl}/services/${s.slug}`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.85,
    })),
    ...projects.map((p) => ({
      url: `${baseUrl}/portfolio/${p.slug}`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    })),
    ...posts.map((p) => ({
      url: `${baseUrl}/blog/${p.slug}`,
      lastModified: new Date(p.date),
      changeFrequency: 'yearly',
      priority: 0.65,
    })),
    ...cmsPosts.filter((post) => !editorialSlugs.has(post.slug)).map((post) => ({
      url: `${baseUrl}/blog/${post.slug}`,
      lastModified: new Date(post.updatedAt || post.publishedAt || now),
      changeFrequency: 'yearly',
      priority: 0.65,
    })),
  ];
}
