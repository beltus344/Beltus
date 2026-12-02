import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Clock, Calendar } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import NewsletterForm from '@/components/forms/NewsletterForm';
import { posts, postBySlug, getRelatedPosts, formatDate } from '@/data/blog';
import { blogCategories } from '@/data/blog';
import MarkdownContent from '@/components/blog/MarkdownContent';
import { buildMetadata, breadcrumbSchema, articleSchema } from '@/lib/seo';

const API_BASE = (process.env.CRM_API_INTERNAL_URL || process.env.NEXT_PUBLIC_CRM_API_URL || 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');
const BLOG_API = `${API_BASE.replace(/\/api\/v1$/, '')}/api/v1/blogs`;

async function getCmsPost(slug) {
  try {
    const response = await fetch(`${BLOG_API}/${encodeURIComponent(slug)}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.data?.blog || null;
  } catch { return null; }
}

function toDisplayPost(blog) {
  const wordCount = (blog.content || '').trim().split(/\s+/).filter(Boolean).length;
  return {
    ...blog,
    date: blog.publishedAt ? new Date(blog.publishedAt).toISOString().slice(0, 10) : '',
    readTime: `${Math.max(1, Math.ceil(wordCount / 200))} min read`,
    categoryLabel: blogCategories.find((item) => item.id === blog.category)?.label || blog.category,
    tags: blog.tags || [],
    cms: true,
  };
}

export function generateStaticParams() {
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = postBySlug(slug) || (await getCmsPost(slug));
  if (!post) {
    return buildMetadata({
      title: 'Article not found',
      description: 'The requested article could not be found.',
      path: '/blog',
      noIndex: true,
    });
  }
  const display = post.cms ? post : toDisplayPost(post);
  return buildMetadata({
    title: display.metaTitle || display.title,
    description: display.metaDescription || display.excerpt,
    path: `/blog/${display.slug}`,
    ogType: 'article',
    keywords: display.tags,
    ...(display.featuredImage?.url ? { image: display.featuredImage.url } : {}),
  });
}

export default async function ArticlePage({ params }) {
  const { slug } = await params;
  const staticPost = postBySlug(slug);
  const cmsPost = staticPost ? null : await getCmsPost(slug);
  const post = staticPost || (cmsPost ? toDisplayPost(cmsPost) : null);
  if (!post) notFound();

  let related = getRelatedPosts(slug, 3);
  if (post.cms) {
    try {
      const response = await fetch(`${BLOG_API}?category=${encodeURIComponent(post.category)}&limit=4`, { cache: 'no-store' });
      const payload = await response.json();
      const categoryName = (id) => blogCategories.find((item) => item.id === id)?.label || id;
      const cmsRelated = (payload?.data?.blogs || []).filter((item) => item.slug !== slug).slice(0, 3).map((item) => ({ ...toDisplayPost(item), categoryLabel: categoryName(item.category) }));
      if (cmsRelated.length) related = cmsRelated;
    } catch {}
  }

  return (
    <>
      <JsonLd
        data={[
          articleSchema({
            title: post.title,
            description: post.excerpt,
            path: `/blog/${post.slug}`,
            datePublished: post.date,
            author: post.author,
          }),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />

      <article>
        <header className="relative -mt-[78px] overflow-hidden bg-ink-950 pb-14 pt-[calc(78px+64px)] text-white sm:pb-16">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute inset-0 bg-[radial-gradient(100%_70%_at_50%_-10%,rgba(232,131,78,0.28),transparent_62%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_88%_20%,rgba(242,167,121,0.2),transparent_65%)]" />
            <div className="absolute inset-0 grid-lines opacity-[0.14]" />
          </div>
          <div className="container-x relative max-w-3xl">
            <nav aria-label="Breadcrumb" className="mb-5">
              <ol className="flex flex-wrap items-center gap-1 text-[11.5px] text-mist-400">
                <li>
                  <Link href="/" className="hover:text-white">Home</Link>
                </li>
                <li className="flex items-center gap-1">
                  <span className="text-mist-600">/</span>
                  <Link href="/blog" className="hover:text-white">Blog</Link>
                </li>
                <li className="flex items-center gap-1">
                  <span className="text-mist-600">/</span>
                  <span className="text-mist-200">{post.categoryLabel}</span>
                </li>
              </ol>
            </nav>

            <Reveal>
              <span className="eyebrow eyebrow-dark">{post.categoryLabel}</span>
            </Reveal>
            <Reveal delay={0.06}>
              <h1 className="mt-5 font-display text-[2rem] font-semibold leading-[1.1] tracking-[-0.03em] text-white sm:text-[2.6rem]">
                {post.title}
              </h1>
            </Reveal>
            <Reveal delay={0.12}>
              <p className="mt-4 max-w-2xl text-[14.5px] leading-relaxed text-mist-300">{post.excerpt}</p>
            </Reveal>
            <Reveal delay={0.18}>
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-mist-400">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={12} className="text-cyan-300" />
                  <time dateTime={post.date}>{formatDate(post.date)}</time>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={12} className="text-cyan-300" /> {post.readTime}
                </span>
                <span>By {post.author}</span>
              </div>
            </Reveal>
          </div>
        </header>

        {post.featuredImage?.url ? <div className="container-x -mt-6 relative z-10"><img src={post.featuredImage.url} alt={post.title} fetchPriority="high" className="mx-auto max-h-[560px] w-full max-w-5xl rounded-3xl object-cover shadow-lift" /></div> : null}

        <div className="container-x">
          <div className="grid gap-10 py-14 lg:grid-cols-[1fr_300px] lg:gap-14">
            <div className="prose-beltus max-w-none">
              {post.cms ? <MarkdownContent content={post.content} /> : post.body.map((block, i) => {
                if (block.type === 'h2') return <h2 key={i}>{block.text}</h2>;
                if (block.type === 'h3') return <h3 key={i}>{block.text}</h3>;
                if (block.type === 'ul')
                  return (
                    <ul key={i}>
                      {block.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  );
                return <p key={i}>{block.text}</p>;
              })}

              <div className="mt-10 flex flex-wrap gap-1.5">
                {post.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-lg bg-mist-100 px-2.5 py-1 text-[11px] font-medium text-mist-600"
                  >
                    {t}
                  </span>
                ))}
              </div>

              <div className="mt-8 flex items-center justify-between border-t border-ink-900/[0.07] pt-6">
                <Link
                  href="/blog"
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-900 hover:text-electric-600"
                >
                  <ArrowLeft size={14} /> All insights
                </Link>
                <Link href="/contact" className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric-600">
                  Discuss your project
                  <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>

            <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
              <div className="rounded-2xl border border-ink-900/[0.07] bg-white p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                  Article details
                </p>
                <dl className="mt-3 space-y-2.5 text-[12px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-400">Category</dt>
                    <dd className="text-right font-medium text-ink-900">{post.categoryLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-400">Published</dt>
                    <dd className="text-right font-medium text-ink-900">{formatDate(post.date)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-400">Read time</dt>
                    <dd className="text-right font-medium text-ink-900">{post.readTime}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-2xl bg-ink-950 p-5 text-white">
                <p className="text-[13px] font-semibold">Get new insights by email</p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-mist-400">
                  Occasional notes on web, search and software. Unsubscribe any time.
                </p>
                <div className="mt-3.5">
                  <NewsletterForm />
                </div>
              </div>

              <div className="rounded-2xl border border-ink-900/[0.07] bg-white p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist-400">Related</p>
                <ul className="mt-3 space-y-3">
                  {related.map((r) => (
                    <li key={r.slug}>
                      <Link
                        href={`/blog/${r.slug}`}
                        className="group block text-[12.5px] font-medium leading-snug text-ink-900 hover:text-electric-600"
                      >
                        {r.title}
                        <span className="mt-1 block text-[10.5px] font-normal text-mist-400">
                          {r.categoryLabel} · {r.readTime}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        </div>
      </article>

      <section className="section bg-mist-50">
        <div className="container-x">
          <h2 className="h3 text-ink-900">Related reading</h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.slug}
                href={`/blog/${r.slug}`}
                className="group flex h-full flex-col rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:-translate-y-1 hover:shadow-lift"
              >
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-electric-600">
                  {r.categoryLabel}
                </span>
                <h3 className="mt-2 font-display text-[15px] font-semibold leading-snug text-ink-900">
                  {r.title}
                </h3>
                <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-mist-500">{r.excerpt}</p>
                <span className="mt-auto pt-4 text-[11.5px] font-semibold text-electric-600">
                  Read article →
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
