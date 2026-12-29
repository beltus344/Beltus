import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import BlogExplorer from '@/components/blog/BlogExplorer';
import BlogIllustration from '@/components/blog/BlogIllustration';
import styles from '@/components/blog/Blog.module.css';
import CtaBand from '@/components/sections/CtaBand';
import hero from '@/components/sections/PublicHero.module.css';
import JsonLd from '@/components/seo/JsonLd';
import { baseUrl, buildMetadata, breadcrumbSchema } from '@/lib/seo';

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
            url: `${baseUrl}/blog`,
          },
        ]}
      />

      <header className={hero.hero}>
        <div className={`container-x ${styles.masthead}`}>
          <div className={styles.copy}>
            <div className={styles.kicker}>
              <nav aria-label="Breadcrumb">
                <Link href="/">Home</Link>
                <ChevronRight size={14} aria-hidden="true" />
                <span aria-current="page">Blog</span>
              </nav>
              <span>Insights</span>
            </div>
            <h1 className={hero.title}>Notes on building and growing <span>digital products.</span></h1>
            <p className={styles.intro}>Evergreen, practical guidance on web performance, search visibility, campaign structure and custom software — no fluff, no invented statistics.</p>
          </div>
          <BlogIllustration />
        </div>
      </header>

      <BlogExplorer />
      <CtaBand
        title="Want this expertise applied to your project?"
        description="Reading is useful. A short conversation about your specific situation is usually more so."
      />
    </>
  );
}
