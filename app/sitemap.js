import { services } from '@/data/services';
import { projects } from '@/data/projects';
import { posts } from '@/data/blog';
import { CMS_BLOG_API } from '@/lib/cms-blog';
import { baseUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const publicPages = [
  '/', '/about', '/services', '/portfolio', '/blog', '/contact',
  '/prices', '/careers', '/privacy-policy', '/terms',
];

function validDate(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function sitemap() {
  const entries = [
    ...publicPages.map((path) => ({ url: new URL(path, baseUrl).href })),
    ...services.map(({ slug }) => ({ url: `${baseUrl}/services/${slug}` })),
    ...projects.map(({ slug }) => ({ url: `${baseUrl}/portfolio/${slug}` })),
    ...posts.map(({ slug, date }) => ({ url: `${baseUrl}/blog/${slug}`, lastModified: validDate(date) })),
  ];
  const knownSlugs = new Set(posts.map(({ slug }) => slug));
  const signal = AbortSignal.timeout(5_000);

  try {
    for (let page = 1; ; page += 1) {
      const response = await fetch(`${CMS_BLOG_API}?limit=100&page=${page}`, { cache: 'no-store', signal });
      if (!response.ok) break;
      const { data } = await response.json();
      if (!Array.isArray(data?.blogs) || data.blogs.length === 0) break;

      for (const post of data.blogs) {
        const { slug, updatedAt, publishedAt } = post;
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '') || knownSlugs.has(slug)) continue;
        knownSlugs.add(slug);
        entries.push({
          url: `${baseUrl}/blog/${slug}`,
          lastModified: validDate(updatedAt) || validDate(publishedAt),
        });
      }

      if (page >= (data.pagination?.pages || 1)) break;
    }
  } catch {
    // Keep the public pages and any CMS entries already fetched if the API is unavailable.
  }

  return entries;
}
