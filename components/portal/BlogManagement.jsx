'use client';

import { useRefreshState } from './PortalRefresh';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import {
  ArrowDownWideNarrow, ArrowUpRight, CalendarDays, CalendarClock, ChevronDown,
  ChevronLeft, ChevronRight, CircleCheck, Clock3, Ellipsis, Eye, FilePenLine, Filter,
  Layers, LayoutGrid, List, Newspaper, Pencil, Plus, RefreshCw, Search, Send, Trash2, Undo2, X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { blogCategories } from '@/data/blog';
import PortalAlert, { usePortalConfirm } from './PortalAlert';
import { BlogDialog, blankBlog, categoryName, localDateTime } from './BlogShared';
import s from './BlogManagement.module.css';

const BlogEditor = dynamic(() => import('./BlogEditor'), {
  loading: () => <div className={s.opening} role="status">Opening post…</div>,
});

const filters = [
  ['all', 'All posts', Layers], ['published', 'Published', CircleCheck],
  ['scheduled', 'Scheduled', CalendarClock], ['draft', 'Drafts', FilePenLine],
];
const views = [['grid', 'Grid', LayoutGrid], ['list', 'List', List], ['calendar', 'Calendar', CalendarDays]];
const labels = { draft: 'Draft', published: 'Published', scheduled: 'Scheduled' };
const dateLabel = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(value).toLocaleDateString('en-GB', options);
const timeLabel = (value) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dateKey = (date) => localDateTime(date).slice(0, 10);
const statusOf = (blog, now) => blog.status === 'draft' ? 'draft' : Date.parse(blog.publishedAt) > now ? 'scheduled' : 'published';
const calendarDate = (blog) => blog.status === 'draft' ? blog.updatedAt : blog.publishedAt || blog.updatedAt;
const initial = (name) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

function coverLoader({ src, width }) {
  return src.replace('/image/upload/', '/image/upload/f_auto,q_auto,c_limit,w_' + width + '/');
}

function Cover({ post }) {
  const [failures, setFailures] = useState(0);
  const url = post.featuredImage?.url;
  const resize = /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\/blogs\//.test(url);
  if (url && failures < (resize ? 2 : 1)) return <Image fill className={s.coverImage} src={url}
    loader={resize && !failures ? coverLoader : undefined} unoptimized={!resize || failures > 0}
    sizes="(max-width: 640px) 100vw, (max-width: 1150px) 48vw, 370px"
    alt="" onError={() => setFailures((current) => current + 1)} />;
  const variant = Array.from(post.slug).reduce((sum, character) => sum + character.charCodeAt(0), 0) % 4;
  return <svg className={s.art} data-variant={variant} viewBox="0 0 360 158" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="360" height="158" fill="var(--paper)" />
    <g transform={variant % 2 ? 'translate(360) scale(-1 1)' : undefined}>
      <circle cx="248" cy="56" r="98" fill="var(--print)" />
      <circle cx="98" cy="123" r="60" fill="var(--spot)" />
      <path d="M178 178V86a68 68 0 0 1 136 0v92" fill="var(--paper)" />
      <g fill="none" stroke="var(--print)" strokeWidth="1.5">
        {Array.from({ length: 11 }, (_, i) => <path key={i} d="M-30 57h87c63 0 45 80 109 80h53c43 0 40-54 74-54h104" transform={'translate(0 ' + (i * 5 - 18) + ')'} />)}
      </g>
      <path d="M244 29q0 32 32 32-32 0-32 32 0-32-32-32 32 0 32-32" fill="var(--spot)" />
    </g>
  </svg>;
}

function Post({ post, now, locked, readOnly, open, actions }) {
  const status = statusOf(post, now);
  const date = status === 'scheduled' ? post.publishedAt : post.updatedAt;
  return <article className={s.post}>
    <button type="button" disabled={locked} className={s.cover} onClick={() => open(post, true)} aria-label={'Preview ' + post.title}>
      <Cover key={post.featuredImage?.url} post={post} />
    </button>
    <span className={s.status} data-tone={status}><i />{labels[status]}</span>
    <div className={s.copy}>
      <div className={s.meta}>
        <span>{categoryName(post.category)}</span>
        <time dateTime={date} title={(status === 'scheduled' ? 'Scheduled for ' : 'Updated ') + new Date(date).toLocaleString()}>
          {status === 'scheduled' && <Clock3 size={13} />}{dateLabel(date)}{status === 'scheduled' && ' · ' + timeLabel(date)}
        </time>
      </div>
      <h2><button type="button" disabled={locked} onClick={() => open(post, readOnly)}>{post.title}</button></h2>
      <p>{post.excerpt || '/blog/' + post.slug}</p>
    </div>
    <div className={s.byline}><span aria-hidden="true">{initial(post.author)}</span><span>{post.author}</span></div>
    <div className={s.rowActions}>
      {!readOnly && <button type="button" className={s.edit} disabled={locked} onClick={() => open(post, false)}><Pencil size={15} />Edit</button>}
      <button type="button" className={s.icon} title="Preview" aria-label="Preview post" disabled={locked} onClick={() => open(post, true)}><Eye size={18} /></button>
      {!readOnly && <button type="button" className={s.icon} aria-label={'More actions for ' + post.title} disabled={locked} title="More actions" onClick={() => actions(post)}><Ellipsis size={20} /></button>}
    </div>
  </article>;
}

function Calendar({ posts, now, readOnly, open, create }) {
  const [timestamp, setDate] = useRefreshState('blog.calendar', now);
  const date = new Date(timestamp);
  const month = date.getMonth();
  const year = date.getFullYear();
  const days = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const byDate = useMemo(() => {
    const map = new Map();
    for (const post of posts) {
      const key = dateKey(calendarDate(post));
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(post);
    }
    return map;
  }, [posts]);
  const selected = dateKey(date);
  const today = dateKey(now);
  const entries = byDate.get(selected) || [];
  return <div className={s.planner}>
    <div className={s.month}>
      <div className={s.monthHead}>
        <h2 aria-live="polite">{dateLabel(date, { month: 'long', year: 'numeric' })}</h2>
        <button type="button" className={s.today} onClick={() => setDate(new Date())}>Today</button>
        <button type="button" aria-label="Previous month" className={s.icon} onClick={() => setDate(new Date(year, month - 1, 1))}><ChevronLeft size={19} /></button>
        <button type="button" aria-label="Next month" className={s.icon} onClick={() => setDate(new Date(year, month + 1, 1))}><ChevronRight size={19} /></button>
      </div>
      <div className={s.days}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => <span key={name}>{name}</span>)}
        {Array.from({ length: days }, (_, index) => {
          const day = new Date(year, month, index + 1);
          const key = dateKey(day);
          const items = byDate.get(key) || [];
          return <button type="button" style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
            key={key} aria-label={dateLabel(day) + ', ' + items.length + (items.length === 1 ? ' post' : ' posts')}
            aria-pressed={key === selected} aria-current={key === today ? 'date' : undefined} onClick={() => setDate(day)}>
            {index + 1}
            <span>{[...new Set(items.map((item) => statusOf(item, now)))].map((status) => <i key={status} data-tone={status} />)}</span>
          </button>;
        })}
      </div>
      <div className={s.legend}>{Object.entries(labels).map(([key, label]) => <span key={key} data-tone={key}><i />{label}</span>)}</div>
      <p>Drafts appear on their last edit date. Dates use your local time.</p>
    </div>
    <section className={s.agenda}>
      <h3>{dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      {entries.length ? entries.map((post) => <button type="button" key={post._id} onClick={() => open(post, readOnly)}>
        <span data-tone={statusOf(post, now)}>{timeLabel(calendarDate(post))} · {labels[statusOf(post, now)]}</span>
        {post.title}
      </button>) : <p>No matching posts for this day.</p>}
      {!readOnly && selected >= today && <button type="button" className={s.primary} onClick={() => create(selected === today ? '' : selected + 'T09:00')}>
        <Plus size={17} />{selected === today ? 'New post' : 'Schedule for ' + dateLabel(date, { day: 'numeric', month: 'short' })}
      </button>}
    </section>
  </div>;
}

export default function BlogManagement({ readOnly = false, user }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useRefreshState('blog.query', '');
  const [status, setStatusFilter] = useRefreshState('blog.status', 'all');
  const [category, setCategory] = useRefreshState('blog.category', '');
  const [sort, setSort] = useRefreshState('blog.sort', 'recent');
  const [view, setView] = useRefreshState('blog.view', 'grid');
  const [limit, setLimit] = useRefreshState('blog.limit', 12);
  const [editor, setEditor] = useRefreshState('blog.editor', null, (open) => {
    if (!open) return null;
    // The editor keeps the working copy. Keep the original version for conflict checks.
    const { _id, updatedAt, status, publishedAt } = open.blog;
    return { blog: { _id, updatedAt, status, publishedAt }, previewOnly: open.previewOnly };
  });
  const [menu, setMenu] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const request = useRef(null);

  const loadBlogs = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    setError('');
    try {
      let after;
      const posts = [];
      do {
        const result = await apiRequest('/blogs/admin?view=library' + (after ? '&after=' + after : ''), { signal, cache: 'no-store' });
        posts.push(...result.blogs);
        after = result.next;
      } while (after && !signal.aborted);
      if (!signal.aborted) { setBlogs(posts); setNow(Date.now()); }
    } catch (failure) {
      if (!signal.aborted) setError(failure.message || 'Could not load posts.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBlogs();
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => { request.current?.abort(); clearInterval(timer); };
  }, [loadBlogs]);

  const counts = useMemo(() => {
    const totals = { all: blogs.length, published: 0, scheduled: 0, draft: 0 };
    for (const post of blogs) totals[statusOf(post, now)]++;
    return totals;
  }, [blogs, now]);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return blogs.filter((post) => (status === 'all' || statusOf(post, now) === status)
      && (!category || category === post.category)
      && (!term || [post.title, post.author, post.slug, post.excerpt, post.category, categoryName(post.category), ...(post.tags || [])]
        .some((text) => text?.toLowerCase().includes(term))))
      .sort((a, b) => view === 'calendar' ? Date.parse(calendarDate(a)) - Date.parse(calendarDate(b))
        : sort === 'title' ? a.title.localeCompare(b.title) : (sort === 'oldest' ? -1 : 1) * (Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
  }, [blogs, category, now, query, sort, status, view]);
  const filtered = Boolean(category || query || status !== 'all');
  const reset = () => { setCategory(''); setQuery(''); setStatusFilter('all'); setLimit(12); };
  const create = (date = '') => {
    setNotice('');
    setEditor({ blog: blankBlog(user?.name || '', date), previewOnly: false });
  };
  const open = async (post, previewOnly) => {
    if (busy) return;
    setBusy(true); setNotice('');
    try {
      const { blog } = await apiRequest('/blogs/admin/' + post._id, { cache: 'no-store' });
      setEditor({ blog: { ...blog, publishedAt: localDateTime(blog.publishedAt) }, previewOnly });
    } catch (failure) { setError(failure.message || 'Could not open the post.'); }
    finally { setBusy(false); }
  };
  const onSaved = async (message) => {
    setEditor(null);
    setNotice(message);
    await loadBlogs();
  };
  const changePost = async (post, remove) => {
    setMenu(null);
    const movingToDraft = post.status === 'published';
    const planned = Date.parse(post.publishedAt) > Date.now();
    const actionLabel = remove ? 'Delete post' : movingToDraft ? (planned ? 'Cancel schedule' : 'Unpublish') : planned ? 'Schedule' : 'Publish';
    if (!await confirmAction({
      tone: remove ? 'delete' : 'send', title: actionLabel + '?', actionLabel,
      message: remove ? 'Delete “' + post.title + '” and its images? This cannot be undone.'
        : movingToDraft ? '“' + post.title + '” will return to drafts.'
          : planned ? '“' + post.title + '” will go live on ' + new Date(post.publishedAt).toLocaleString() + '.'
            : '“' + post.title + '” will be visible on your public blog.',
    })) return;
    setBusy(true);
    try {
      await apiRequest('/blogs/' + post._id + (remove ? '' : '/status'), remove ? { method: 'DELETE' } : {
        method: 'PATCH', body: JSON.stringify({ status: movingToDraft ? 'draft' : 'published' }),
      });
      await onSaved(remove ? 'Post deleted.' : movingToDraft ? 'Moved to drafts.' : planned ? 'Post scheduled.' : 'Post published.');
    } catch (failure) { setError(failure.message || 'Could not update the post.'); }
    finally { setBusy(false); }
  };

  return <div className={s.library}>
    <header className={s.heading}>
      <div><h1>Blog Management</h1><p>{readOnly ? 'Browse articles and preview upcoming posts.' : 'Write, schedule and publish articles for your website.'}</p></div>
      <div className={s.actions}>
        <a className={s.site} href="/blog" target="_blank" rel="noreferrer" aria-label="View blog in a new tab"><span>View blog</span><ArrowUpRight size={17} /></a>
        {!readOnly && <button type="button" className={s.primary} disabled={busy} onClick={() => create()}><Plus size={18} />New post</button>}
      </div>
    </header>
    <div className={s.metrics} role="group" aria-label="Filter by status">
      {filters.map(([key, label, Icon]) => <button key={key} type="button" data-tone={key} aria-pressed={key === status}
        onClick={() => { setStatusFilter(key); setLimit(12); }}>
        <span><Icon size={20} /></span><strong>{loading && !blogs.length ? '–' : counts[key]}</strong><small>{label}</small>
      </button>)}
    </div>
    <div className={s.bar}>
      <div className={s.search}>
        <Search size={18} /><input type="search" value={query} aria-label="Search posts" placeholder="Search posts, authors or tags"
          onChange={(event) => { setQuery(event.target.value); setLimit(12); }} />
        {query && <button type="button" className={s.icon} aria-label="Clear search" onClick={() => setQuery('')}><X size={16} /></button>}
      </div>
      <label className={s.select} data-empty={!category}><Filter size={15} /><select aria-label="Filter category" value={category}
        onChange={(event) => { setCategory(event.target.value); setLimit(12); }}>
        <option value="">All categories</option>
        {blogCategories.filter((item) => item.id !== 'all').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select><ChevronDown size={15} /></label>
      {view !== 'calendar' && <label className={s.select}><ArrowDownWideNarrow size={16} />
        <select aria-label="Sort posts" title="Sort posts" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="recent">Last updated</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option>
        </select><ChevronDown size={15} /></label>}
      <div className={s.views} role="group" aria-label="Post layout">
        {views.map(([mode, title, Icon]) => <button type="button" key={mode} title={title} aria-label={title + ' view'} aria-pressed={view === mode}
          onClick={() => setView(mode)}><Icon size={18} /></button>)}
      </div>
    </div>
    {filtered && <div className={s.matches}><span role="status">{visible.length} matching {visible.length === 1 ? 'post' : 'posts'}</span>
      <button type="button" onClick={reset}>Clear filters <X size={14} /></button></div>}
    {loading && !blogs.length ? <div className={s.grid} role="status" aria-label="Loading posts">
      {[1, 2, 3].map((id) => <div className={s.skeleton} key={id} />)}
    </div> : view === 'calendar' && !error ? <Calendar posts={visible} now={now} readOnly={readOnly} open={open} create={create} />
      : visible.length ? <>
        <div className={view === 'list' ? s.list : s.grid} aria-busy={busy || loading}>
          {visible.slice(0, limit).map((post) => <Post key={post._id} post={post} now={now} locked={busy || loading} readOnly={readOnly} open={open} actions={setMenu} />)}
        </div>
        {limit < visible.length && <button type="button" className={s.more} onClick={() => setLimit(limit + 12)}>Show more posts <ChevronDown size={17} /></button>}
      </> : <div className={s.empty}><Newspaper size={33} />
        <h2>{error ? 'Could not load your library' : filtered ? 'No matching posts' : 'Your first post starts here'}</h2>
        <p>{error ? 'Check your connection and try again.' : filtered ? 'Try a different keyword or clear your filters.' : 'Drafts and published articles will appear here.'}</p>
        {error ? <button type="button" className={s.primary} onClick={loadBlogs}><RefreshCw size={16} />Retry</button>
          : filtered ? <button type="button" className={s.primary} onClick={reset}>Clear filters</button>
            : !readOnly && <button type="button" className={s.primary} onClick={() => create()}><Plus size={17} />New post</button>}
      </div>}
    {menu && <BlogDialog label="Post actions" className={s.menu} onClose={() => setMenu(null)}>
      <section><header><h2>{menu.title}</h2><button type="button" className={s.icon} aria-label="Close actions" onClick={() => setMenu(null)}><X size={20} /></button></header>
        {statusOf(menu, now) === 'published' && <a href={'/blog/' + menu.slug} target="_blank" rel="noreferrer"><ArrowUpRight size={18} />View live post</a>}
        <button type="button" onClick={() => changePost(menu, false)}>
          {menu.status === 'published' ? <><Undo2 size={18} />{statusOf(menu, now) === 'scheduled' ? 'Cancel schedule' : 'Unpublish'}</>
            : <><Send size={18} />{Date.parse(menu.publishedAt) > now ? 'Schedule' : 'Publish'}</>}
        </button>
        <button type="button" className={s.danger} onClick={() => changePost(menu, true)}><Trash2 size={18} />Delete post</button>
      </section>
    </BlogDialog>}
    {confirmation}
    <PortalAlert message={error || notice} tone={error ? 'error' : 'success'} onDismiss={() => { setNotice(''); setError(''); }} />
    {editor && <BlogEditor {...editor} canEdit={!readOnly} editorUserId={user?.id} onClose={() => setEditor(null)}
      onEdit={() => setEditor({ ...editor, previewOnly: false })} onSaved={onSaved} />}
  </div>;
}
