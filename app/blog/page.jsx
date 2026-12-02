import PageHero from '@/components/sections/PageHero';
import BlogExplorer from '@/components/blog/BlogExplorer';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { posts } from '@/data/blog';

export const metadata = buildMetadata({
  title: 'Insights — Web Development, SEO, Marketing & SaaS',
  description:
    'Practical articles from Beltus on web development, technical SEO, digital marketing, lead generation, SaaS and business automation — written for people making decisions, not just developers.',
  path: '/blog',
});

export default function BlogPage() {
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'Blog',
            name: 'Beltus Insights',
            url: 'https://www.beltuz.com/blog',
            blogPost: posts.slice(0, 10).map((p) => ({
              '@type': 'BlogPosting',
              headline: p.title,
              datePublished: p.date,
              url: `https://www.beltuz.com/blog/${p.slug}`,
            })),
          },
        ]}
      />

      <PageHero
        eyebrow="Insights"
        title="Notes on building and growing digital products."
        description="Evergreen, practical guidance on web performance, search visibility, campaign structure and custom software — no fluff, no invented statistics."
        breadcrumbs={[{ name: 'Blog', path: '/blog', current: true }]}
        size="lg"
      />

      <BlogExplorer />
      <CtaBand
        title="Want this expertise applied to your project?"
        description="Reading is useful. A short conversation about your specific situation is usually more so."
      />
    </>
  );
}
