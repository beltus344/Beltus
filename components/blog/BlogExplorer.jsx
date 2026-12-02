'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useDispatch, useSelector } from 'react-redux';
import { Search, X } from 'lucide-react';
import { setCategory, setQuery, setSort, resetFilters } from '@/redux/slices/blogSlice';
import { blogCategories, posts, formatDate } from '@/data/blog';
import { apiRequest } from '@/lib/api';

const PAGE_SIZE = 9;

const accentRing = {
  blue: 'from-electric-500/15 to-electric-500/0',
  cyan: 'from-cyan-400/15 to-cyan-400/0',
  violet: 'from-violet-500/15 to-violet-500/0',
  orange: 'from-amber-400/15 to-amber-400/0',
  teal: 'from-teal-400/15 to-teal-400/0',
};

export default function BlogExplorer() {
  const dispatch = useDispatch();
  const { activeCategory, query, sort } = useSelector((s) => s.blog);
  const [remotePosts, setRemotePosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    const loadPosts = async () => {
      try {
        const response = await apiRequest('/blogs?limit=100', { cache: 'no-store' });
        if (active) {
          setRemotePosts(response?.blogs || []);
          setLoadError(false);
        }
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible') loadPosts();
    };
    loadPosts();
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, []);

  const allPosts = useMemo(() => {
    const categoryName = (id) => blogCategories.find((category) => category.id === id)?.label || id;
    const dynamic = remotePosts.map((post) => ({
      ...post,
      categoryLabel: categoryName(post.category),
      date: post.publishedAt ? new Date(post.publishedAt).toISOString().slice(0, 10) : '',
      readTime: `${Math.max(1, Math.ceil((post.content || '').trim().split(/\\s+/).filter(Boolean).length / 200))} min read`,
      accent: 'orange',
      tags: post.tags || [],
      author: post.author || 'Beltus Team',
      featuredImage: post.featuredImage?.url ? post.featuredImage : null,
    }));
    const dynamicSlugs = new Set(dynamic.map((post) => post.slug));
    return [...dynamic, ...posts.filter((post) => !dynamicSlugs.has(post.slug))];
  }, [remotePosts]);

  const filtered = useMemo(() => {
    let list = allPosts;
    if (activeCategory !== 'all') list = list.filter((p) => p.category === activeCategory);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          p.categoryLabel.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) =>
      sort === 'newest' ? new Date(b.date) - new Date(a.date) : new Date(a.date) - new Date(b.date)
    );
  }, [activeCategory, query, sort, allPosts]);

  useEffect(() => setPage(1), [activeCategory, query, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <section className="section bg-white pt-0">
      <div className="container-x">
        <div className="flex flex-col gap-4 border-b border-ink-900/[0.07] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {blogCategories.map((c) => {
              const isActive = activeCategory === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => dispatch(setCategory(c.id))}
                  aria-pressed={isActive}
                  className={`rounded-full px-3.5 py-2 text-[12px] font-medium transition-all duration-300 ease-premium ${
                    isActive
                      ? 'bg-ink-950 text-white shadow-lift'
                      : 'border border-ink-900/10 bg-white text-mist-500 hover:border-ink-900/25 hover:text-ink-900'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mist-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => dispatch(setQuery(e.target.value))}
                placeholder="Search insights…"
                aria-label="Search articles"
                className="h-10 w-full min-w-[220px] rounded-full border border-ink-900/10 bg-white pl-9 pr-9 text-[12.5px] outline-none transition-colors placeholder:text-mist-400 focus:border-electric-500/60"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => dispatch(setQuery(''))}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-mist-400 hover:bg-mist-100"
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
            <select
              value={sort}
              onChange={(e) => dispatch(setSort(e.target.value))}
              aria-label="Sort articles"
              className="h-10 rounded-full border border-ink-900/10 bg-white px-3.5 text-[12.5px] text-mist-600 outline-none focus:border-electric-500/60"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>

        <p className="mt-5 text-[12px] text-mist-400" role="status" aria-live="polite">
          {loading ? 'Loading published articles… · ' : ''}{filtered.length} {filtered.length === 1 ? 'article' : 'articles'}
          {activeCategory !== 'all' ? ` in ${blogCategories.find((c) => c.id === activeCategory)?.label}` : ''}
          {query ? ` matching “${query}”` : ''}
        </p>
        {loadError ? <p className="mt-2 text-xs text-mist-400" role="status">Newly published posts are temporarily unavailable. Please try again later.</p> : null}

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {visible.map((post, i) => (
              <motion.article
                key={post.slug}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.4, delay: Math.min(i * 0.05, 0.25) }}
                className="h-full"
              >
                <Link
                  href={`/blog/${post.slug}`}
                  className="group flex h-full flex-col overflow-hidden rounded-3xl border border-ink-900/[0.07] bg-white transition-all duration-500 hover:-translate-y-1.5 hover:border-ink-900/[0.14] hover:shadow-lift"
                >
                  <div className={`relative h-[180px] overflow-hidden bg-gradient-to-br ${accentRing[post.accent] || accentRing.orange}`}>
                    {post.featuredImage?.url ? <img src={post.featuredImage.url} alt={post.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" /> : <div className="absolute inset-0 grid-lines-light opacity-70" aria-hidden="true" />}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="rounded-full border border-ink-900/10 bg-white/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-900 backdrop-blur">
                        {post.categoryLabel}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2 text-[10.5px] text-mist-400">
                      <time dateTime={post.date}>{formatDate(post.date)}</time>
                      <span className="h-1 w-1 rounded-full bg-mist-300" />
                      <span>{post.readTime}</span>
                    </div>
                    <p className="mt-2 text-[10.5px] text-mist-400">By {post.author || 'Beltus Team'}</p>
                    <h3 className="mt-2 font-display text-[16.5px] font-semibold leading-snug text-ink-900 transition-colors group-hover:text-electric-600">
                      {post.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-mist-500">{post.excerpt}</p>
                    <div className="mt-auto flex flex-wrap gap-1 pt-4">
                      {post.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-mist-50 px-1.5 py-0.5 text-[10px] font-medium text-mist-500 ring-1 ring-inset ring-ink-900/[0.05]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                </Link>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>

        {pageCount > 1 ? <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Blog pages">
          <button type="button" disabled={page === 1} onClick={() => setPage((current) => current - 1)} className="rounded-full border border-ink-900/10 px-4 py-2 text-sm disabled:opacity-40">Previous</button>
          <span className="text-sm text-mist-500">Page {page} of {pageCount}</span>
          <button type="button" disabled={page === pageCount} onClick={() => setPage((current) => current + 1)} className="rounded-full border border-ink-900/10 px-4 py-2 text-sm disabled:opacity-40">Next</button>
        </nav> : null}

        {filtered.length === 0 ? (
          <div className="mt-12 rounded-3xl border border-ink-900/[0.07] bg-mist-50 px-6 py-12 text-center">
            <p className="font-display text-[17px] font-semibold text-ink-900">No articles match that search.</p>
            <p className="mx-auto mt-2 max-w-sm text-[13px] text-mist-500">
              Try a different keyword, or reset the filters to see everything we have published.
            </p>
            <button
              type="button"
              onClick={() => dispatch(resetFilters())}
              className="mt-5 rounded-full bg-ink-950 px-5 py-2.5 text-[12.5px] font-semibold text-white"
            >
              Reset filters
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
