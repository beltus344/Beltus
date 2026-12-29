'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowDownWideNarrow, ArrowRight, ChevronDown, Layers, Search, X } from 'lucide-react';
import { setCategory, setQuery, setSort, resetFilters } from '@/redux/slices/blogSlice';
import { blogCategories } from '@/data/blog';
import { apiRequest } from '@/lib/api';
import ArticleCard from './ArticleCard';
import styles from './Blog.module.css';

const PAGE_SIZE = 9;

function BlogSearch({ onSubmit }) {
  const dispatch = useDispatch();
  const query = useSelector((state) => state.blog.query);
  const input = useRef(null);

  return (
    <form role="search" className={styles.search} onSubmit={onSubmit}>
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        ref={input}
        value={query}
        onChange={(event) => dispatch(setQuery(event.target.value))}
        placeholder="Search insights…"
        aria-label="Search articles"
        aria-controls="blog-results"
      />
      {query && (
        <button type="button" aria-label="Clear search" onClick={() => {
          dispatch(setQuery(''));
          input.current?.focus();
        }}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
      <button type="submit" aria-label="Show search results"><ArrowRight size={19} aria-hidden="true" /></button>
    </form>
  );
}

export default function BlogExplorer() {
  const dispatch = useDispatch();
  const results = useRef(null);
  const toolbar = useRef(null);
  const reduced = useReducedMotion();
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
    return remotePosts.map((post) => ({
      ...post,
      categoryLabel: categoryName(post.category),
      date: post.publishedAt && !Number.isNaN(Date.parse(post.publishedAt)) ? new Date(post.publishedAt).toISOString().slice(0, 10) : '',
      readTime: `${Math.max(1, Math.ceil((post.content || '').trim().split(/\s+/).filter(Boolean).length / 200))} min read`,
      tags: post.tags || [],
      author: post.author || 'Beltus Team',
      featuredImage: post.featuredImage?.url ? post.featuredImage : null,
    }));
  }, [remotePosts]);

  const filtered = useMemo(() => {
    let list = allPosts;
    if (activeCategory !== 'all') list = list.filter((p) => p.category === activeCategory);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.excerpt || '').toLowerCase().includes(q) ||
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
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  function showResults() {
    results.current?.focus({ preventScroll: true });
    toolbar.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
  }

  function changePage(next) {
    setPage(next);
    showResults();
  }

  return (
    <section className={styles.explorer}>
      <div className="container-x">
        <div className={styles.categories} role="group" aria-label="Filter articles">
          {blogCategories.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => dispatch(setCategory(id))} aria-pressed={activeCategory === id}>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.toolbar} ref={toolbar}>
          <label className={styles.picker}>
            <Layers size={16} aria-hidden="true" />
            <select
              aria-label="Filter articles"
              value={activeCategory}
              onChange={(event) => dispatch(setCategory(event.target.value))}
            >
              {blogCategories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
          <BlogSearch onSubmit={(event) => {
            event.preventDefault();
            showResults();
          }} />
          <p id="blog-results" ref={results} tabIndex={-1} role="status" aria-live="polite">
            {loading ? 'Loading published articles…' : loadError ? 'Published articles are temporarily unavailable. Please try again later.' : <>
              {filtered.length} {filtered.length === 1 ? 'article' : 'articles'}
              {activeCategory !== 'all' ? ` in ${blogCategories.find((c) => c.id === activeCategory)?.label}` : ''}
              {query ? ` matching “${query}”` : ''}
            </>}
          </p>
          <label className={styles.sort}>
            <ArrowDownWideNarrow size={16} aria-hidden="true" />
            <select value={sort} onChange={(event) => dispatch(setSort(event.target.value))} aria-label="Sort articles">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>

        <div className={styles.grid} aria-busy={loading}>
          {loading && [0, 1, 2].map((key) => <div key={key} className={styles.loadingCard} aria-hidden="true" />)}
          {visible.map((post, index) => (
            <ArticleCard key={post.slug} post={post} index={index} reduced={reduced} />
          ))}
        </div>

        {pageCount > 1 && (
          <nav className={styles.pagination} aria-label="Blog pages">
            <button type="button" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>Previous</button>
            <span>Page {currentPage} of {pageCount}</span>
            <button type="button" disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)}>Next</button>
          </nav>
        )}

        {!loading && !loadError && allPosts.length === 0 ? (
          <p className="mt-12 rounded-3xl border border-ink-900/[0.07] bg-mist-50 px-6 py-12 text-center font-display text-[17px] font-semibold text-ink-900">No articles have been published yet.</p>
        ) : !loading && !loadError && filtered.length === 0 ? (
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
