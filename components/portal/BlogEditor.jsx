'use client';

import { useRefreshState } from './PortalRefresh';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarClock, Check, ChevronDown, Clock3, Eye, History, ImagePlus, Monitor, Pencil,
  Send, Settings2, Smartphone, Tablet, X,
} from 'lucide-react';
import Image from 'next/image';
import { apiRequest } from '@/lib/api/client';
import { blogCategories } from '@/data/blog';
import BlogArticleContent from '@/components/blog/BlogArticleContent';
import VisualBlogEditor from './VisualBlogEditor';
import PortalAlert from './PortalAlert';
import { sanitizeBlogHtml } from '@/backend/src/config/blog-content.mjs';
import { blankBlog, BlogDialog, categoryName, localDateTime } from './BlogShared';
import s from './BlogEditor.module.css';

function explainRequestError(error) {
  const fieldErrors = Array.isArray(error?.fields) ? error.fields
    .map(({ field, message }) => `${field ? `${field}: ` : ''}${message}`)
    .filter(Boolean) : [];
  if (fieldErrors.length) return `Please fix these fields: ${fieldErrors.join(' · ')}`;
  return error?.message || 'Could not save the blog post.';
}

function explainUploadError(error, fallback) {
  const message = error.message || fallback;
  return error.requestId ? `${message} (Reference ${error.requestId})` : message;
}

const slugify = (value) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 180);
const isScheduled = (blog) => blog.status === 'published' && new Date(blog.publishedAt).getTime() > Date.now();
const blogForm = (post) => ({
  ...blankBlog(), ...post, contentHtml: post.contentHtml ?? (post._id ? null : ''),
  status: isScheduled(post) ? 'scheduled' : post.status, contentImages: post.contentImages || [],
  tagInput: (post.tags || []).join(', '),
});
const savedDraftKey = 'beltus-blog-draft';
const imageTypes = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

export default function BlogEditor({ blog, editorUserId, onClose, onSaved, previewOnly = false, canEdit, onEdit }) {
  const [initialForm] = useState(() => blogForm(blog));
  const [form, setForm, resumed] = useRefreshState('blog.form', initialForm);
  const [slugEdited, setSlugEdited] = useRefreshState('blog.slugEdited', Boolean(blog.slug));
  const [tab, setTab] = useRefreshState('blog.tab', previewOnly ? 'preview' : 'write');
  const scroller = useRef(null);
  const [previewDevice, setPreviewDevice] = useRefreshState('blog.previewDevice', 'desktop');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [editorVersion, setEditorVersion] = useState(0);
  const [revisions, setRevisions] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [recovery, setRecovery] = useState(null);
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const editorControls = useRef(null);
  const draftKey = !previewOnly && editorUserId ? `${savedDraftKey}:${editorUserId}:${blog._id || 'new'}` : null;
  const visual = form.contentHtml != null;
  const scheduled = form.status === 'scheduled';
  const busy = saving || Boolean(uploading);
  const published = form.status !== 'draft';
  const [problem, setProblem] = useState('');
  const submitted = useRef(false);

  const switchTab = (next) => {
    setProblem('');
    setTab(next);
    setShowHistory(false);
    scroller.current?.scrollTo(0, 0);
  };

  const setPublication = (status) => {
    setProblem('');
    let publishedAt = form.publishedAt;
    if (status === 'scheduled') {
      if (!(Date.parse(publishedAt) > Date.now())) {
        const next = new Date();
        next.setDate(next.getDate() + 1);
        next.setHours(9, 0, 0, 0);
        publishedAt = localDateTime(next);
      }
      switchTab('details');
    } else if (status === 'published' && Date.parse(publishedAt) > Date.now()) {
      publishedAt = '';
    }
    setForm((current) => ({ ...current, status, publishedAt }));
  };

  useEffect(() => {
    if (!draftKey || resumed) return;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey));
      if (draft?.form) setRecovery({ ...draft.form, status: isScheduled(draft.form) ? 'scheduled' : draft.form.status });
    } catch { /* An unavailable or unreadable local draft does not prevent editing. */ }
  }, [draftKey, resumed]);

  const storeDraft = useCallback(() => {
    if (!draftKey || submitted.current || form === initialForm) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ form }));
      setDraftSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch { setDraftSavedAt(''); }
  }, [draftKey, form, initialForm]);

  useEffect(() => {
    const timer = setTimeout(storeDraft, 750);
    const saveOnExit = () => storeDraft();
    window.addEventListener('pagehide', saveOnExit);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', saveOnExit);
    };
  }, [storeDraft]);

  function closeEditor() {
    if (busy) return;
    storeDraft();
    onClose();
  }

  function replaceForm(next) {
    setForm(next);
    setSlugEdited(Boolean(next.slug));
    setEditorVersion((version) => version + 1);
  }

  async function showRevisions() {
    scroller.current?.scrollTo(0, 0);
    setShowHistory(!showHistory);
    if (showHistory || revisions !== null) return;
    try {
      const result = await apiRequest(`/blogs/admin/${blog._id}/revisions`, { cache: 'no-store' });
      setRevisions(result.revisions || []);
    } catch (requestError) {
      setShowHistory(false);
      setError(explainRequestError(requestError));
    }
  }

  async function convertToVisual() {
    try {
      const { marked } = await import('marked');
      const contentHtml = sanitizeBlogHtml(marked.parse(form.content));
      const doc = new DOMParser().parseFromString(contentHtml, 'text/html');
      replaceForm({ ...form, contentHtml, content: doc.body.textContent || '' });
    } catch { setError('The Markdown could not be converted. Your original text is still available.'); }
  }

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const uploadImage = async (file) => {
    const body = new FormData();
    body.append('file', file);
    const { asset } = await apiRequest('/uploads/blog-image', { method: 'POST', body });
    return { url: asset.url, publicId: asset.publicId };
  };
  const setFeaturedImage = async (file) => {
    if (!file) return;
    if (!imageTypes.split(',').includes(file.type)) { setError('Choose a JPG, PNG, WebP, GIF, or AVIF image.'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('Choose an image smaller than 8 MB.'); return; }
    setUploading('featured'); setError('');
    try { update('featuredImage', await uploadImage(file)); }
    catch (requestError) { setError(explainUploadError(requestError, 'Featured image upload failed.')); }
    finally { setUploading(''); }
  };
  const addContentImages = async (files) => {
    if (!files.length) return;
    if (shownImages.length + files.length > 20) { setError('A post can have up to 20 article images.'); return; }
    if (files.some((file) => !imageTypes.split(',').includes(file.type) || file.size > 8 * 1024 * 1024)) {
      setError('Choose JPG, PNG, WebP, GIF, or AVIF images up to 8 MB each.');
      return;
    }
    setUploading('content'); setError('');
    const assets = [];
    try {
      for (const file of files) {
        const image = await uploadImage(file);
        const alt = file.name.replace(/\.[^.]+$/, '').replace(/[\[\]]/g, '');
        assets.push({ ...image, alt });
      }
    } catch (requestError) { setError(explainUploadError(requestError, 'Content image upload failed.')); }
    finally {
      if (assets.length) {
        const inserted = !visual || editorControls.current?.insertImages(assets);
        if (!inserted) setError('The images could not be inserted in the visual editor.');
        else setForm((current) => ({
          ...current,
          contentImages: [...shownImages, ...assets.map(({ url, publicId }) => ({ url, publicId }))],
          ...(!visual && { content: [current.content, ...assets.map(({ url, alt }) => `![${alt}](${url})`)].filter(Boolean).join('\n\n') }),
        }));
      }
      setUploading('');
    }
  };
  const removeContentImage = (image) => {
    if (visual) { editorControls.current?.removeImage(image.url); return; }
    const markdownImage = new RegExp(`!?\\[[^\\]]*\\]\\(${image.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'g');
    setForm((current) => ({
      ...current,
      contentImages: current.contentImages.filter((item) => item.publicId !== image.publicId),
      content: current.content.replace(markdownImage, '').replace(/\n{3,}/g, '\n\n').trim(),
    }));
  };
  const shownImages = visual ? form.contentImages.filter((image) => form.contentHtml.includes(image.url)) : form.contentImages;
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy || previewOnly || showHistory) return;
    const invalid = (section, message) => {
      switchTab(section);
      setProblem(message);
    };
    if (form.title.trim().length < 3) return invalid('write', 'Give your post a title of at least three characters.');
    if (published && !(visual ? /<img\b/.test(form.contentHtml) || form.content.trim() : form.content.trim())) {
      return invalid('write', 'Write some content before publishing.');
    }
    if (!form.author.trim()) return invalid('details', 'Add the author’s name.');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.slug)) return invalid('details', 'Use letters a–z, numbers and single hyphens for the URL.');
    if (published && form.excerpt.trim().length < 10) return invalid('details', 'Write a summary of at least ten characters before publishing.');
    if (scheduled && !(Date.parse(form.publishedAt) > Date.now())) return invalid('details', 'Choose a future date and time to schedule this post.');
    const tags = form.tagInput.split(',').map((tag) => tag.trim()).filter(Boolean);
    if (tags.length > 20 || tags.some((tag) => tag.length > 40)) return invalid('details', 'Use up to 20 tags with 40 characters each.');
    setProblem(''); setSaving(true); setError('');
    try {
      const { title, slug, excerpt, featuredImage, content, contentHtml, category, author, metaTitle, metaDescription } = form;
      const payload = {
        title, slug, excerpt, featuredImage, content, contentHtml, category, author, metaTitle, metaDescription,
        contentImages: shownImages,
        tags, status: published ? 'published' : 'draft',
        publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null,
        ...(blog.updatedAt && { baseUpdatedAt: new Date(blog.updatedAt).toISOString() }),
      };
      await apiRequest(blog._id ? `/blogs/${blog._id}` : '/blogs', { method: blog._id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      submitted.current = true;
      if (draftKey) {
        try { localStorage.removeItem(draftKey); } catch { /* The post is already saved on the server. */ }
      }
      await onSaved(scheduled ? 'Blog scheduled for publication.'
        : payload.status === 'published' ? 'Blog published on the public website.' : 'Draft saved successfully.');
    } catch (requestError) { setError(explainRequestError(requestError)); }
    finally { setSaving(false); }
  };

  const wordCount = form.content.trim().split(/\s+/).filter(Boolean).length;
  const tabs = [['write', 'Write', Pencil], ['details', 'Details', Settings2], ['preview', 'Preview', Eye]];
  const title = previewOnly ? 'Post preview' : blog._id ? 'Edit post' : 'New post';
  const saveLabel = saving ? 'Saving…' : scheduled ? 'Schedule post' : !published ? 'Save draft'
    : blog.status === 'published' && !isScheduled(blog) ? 'Save changes' : 'Publish post';

  return <BlogDialog className={s.dialog} label={title} onClose={closeEditor}>
    <form className={s.editor} noValidate onSubmit={handleSubmit} onChange={() => setProblem('')}>
      <header className={s.head}>
        <h2>{title}</h2>
        {!previewOnly && <div className={s.tabs} role="group" aria-label="Editor sections">
          {tabs.map(([key, label, Icon]) => <button type="button" key={key} disabled={busy}
            aria-pressed={tab === key && !showHistory} onClick={() => switchTab(key)}><Icon size={15} />{label}</button>)}
        </div>}
        <div className={s.tools}>
          {blog._id && !previewOnly && <button type="button" disabled={busy} aria-label="Revisions" title="Revisions"
            onClick={showRevisions} aria-expanded={showHistory}><History size={19} /></button>}
          <button type="button" aria-label="Close editor" title="Close editor" disabled={busy} onClick={closeEditor}><X size={21} /></button>
        </div>
      </header>
      <div className={s.scroll} ref={scroller}>
        {problem && <div className={s.problem} role="alert">{problem}</div>}
        {recovery && <div className={s.recovery}>
          <p>Unsaved edits are available on this device.</p>
          <button type="button" disabled={busy} onClick={() => { replaceForm(recovery); setRecovery(null); switchTab('write'); }}>Recover edits</button>
          <button type="button" disabled={busy} onClick={() => {
            try { localStorage.removeItem(draftKey); } catch { /* Recovery can still be dismissed. */ }
            setRecovery(null);
          }}>Discard</button>
        </div>}
        {showHistory && <section className={s.history}>
          <h3>Revision history</h3>
          <p>Load a previous version to review it before saving. Your publishing date and status stay the same.</p>
          {revisions === null ? <p role="status">Loading revisions…</p> : revisions.length ? revisions.map(({ _id, savedAt, snapshot }) => (
            <button key={_id} type="button" disabled={busy} onClick={() => {
              replaceForm(blogForm({ ...form, ...snapshot, status: form.status, publishedAt: form.publishedAt }));
              switchTab('write');
            }}><History size={19} /><span><strong>{snapshot.title}</strong>{new Date(savedAt).toLocaleString()}</span>Load</button>
          )) : <p>No earlier versions yet.</p>}
        </section>}

        {!previewOnly && <>
          <fieldset className={s.write} hidden={tab !== 'write' || showHistory} disabled={saving}>
            <label className={s.title}><span>Post title</span>
              <input value={form.title} required minLength={3} maxLength={180} placeholder="Give your post a title"
                onChange={(event) => { const title = event.target.value; setForm((current) => ({
                  ...current, title, ...(!slugEdited && { slug: slugify(title) }),
                })); }} /></label>
            <div className={s.bodyHead}><strong>Article</strong>
              <label className={s.upload}><ImagePlus size={17} />{uploading === 'content' ? 'Uploading…' : 'Add images'}
                <input type="file" accept={imageTypes} multiple disabled={busy || shownImages.length >= 20}
                  onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ''; void addContentImages(files); }} />
              </label>
            </div>
            {visual ? <VisualBlogEditor key={editorVersion} html={form.contentHtml} editorControls={editorControls} disabled={saving}
              onChange={(content) => setForm((current) => ({ ...current, ...content }))} /> : <div className={s.markdown}>
              <button type="button" onClick={convertToVisual} disabled={busy}>Convert Markdown to visual editor</button>
              <label>Markdown<textarea value={form.content} maxLength={150000} rows="15"
                onChange={(event) => update('content', event.target.value)} aria-label="Article body" /></label>
            </div>}
            {shownImages.length > 0 && <div className={s.images}>{shownImages.map((image, index) => (
              <div key={image.publicId}>
                <Image unoptimized width={112} height={78} src={image.url} alt="" />
                <button type="button" disabled={busy} onClick={() => removeContentImage(image)} aria-label={'Remove article image ' + (index + 1)}><X size={16} /></button>
              </div>
            ))}</div>}
            <div className={s.next}><button type="button" disabled={busy} onClick={() => switchTab('details')}>Cover, summary & publishing <Settings2 size={16} /></button></div>
          </fieldset>

          <fieldset hidden={tab !== 'details' || showHistory} disabled={saving} className={s.details}>
            <h3>Publishing details</h3>
            <div className={s.fields}>
              <label>Author name<input value={form.author} required maxLength={120} onChange={(event) => update('author', event.target.value)} /></label>
              <label>Category<select value={form.category} onChange={(event) => update('category', event.target.value)}>
                {blogCategories.filter((item) => item.id !== 'all').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select></label>
              <label>Publish date & time<input type="datetime-local" value={form.publishedAt || ''} onChange={(event) => {
                const publishedAt = event.target.value;
                setForm((current) => ({ ...current, publishedAt,
                  status: publishedAt && Date.parse(publishedAt) > Date.now() && published ? 'scheduled' : current.status }));
              }} /><small>{scheduled ? 'Use a future time in your local timezone.' : 'Choose Schedule below for a future date.'}</small></label>
              <label>Post URL<input value={form.slug} required maxLength={180} onChange={(event) => {
                setSlugEdited(true); update('slug', event.target.value.toLowerCase().replace(/\s/g, '-'));
              }} placeholder="your-post-slug" /><small>/blog/{form.slug || 'your-post-slug'}</small></label>
              <label className={s.full}>Short description<textarea value={form.excerpt} required={published} maxLength={600}
                rows="3" onChange={(event) => update('excerpt', event.target.value)} placeholder="What will readers learn?" />
                <small>{form.excerpt.length} / 600 · At least 10 characters to publish</small></label>
              <div className={s.featured}>
                <div>
                  <strong>Featured image</strong><small>JPG, PNG, WebP, GIF or AVIF · Up to 8 MB</small>
                  <label className={s.upload}><ImagePlus size={17} />{uploading === 'featured' ? 'Uploading…' : form.featuredImage ? 'Replace image' : 'Upload image'}
                    <input type="file" accept={imageTypes} disabled={busy} onChange={(event) => {
                      const file = event.target.files?.[0]; event.target.value = ''; void setFeaturedImage(file);
                    }} />
                  </label>
                </div>
                {form.featuredImage?.url && <div className={s.images}><div>
                  <Image unoptimized width={182} height={100} src={form.featuredImage.url} alt="Featured image preview" />
                  <button type="button" disabled={busy} onClick={() => update('featuredImage', null)} aria-label="Remove featured image"><X size={16} /></button>
                </div></div>}
              </div>
              <label className={s.full}>Tags<input value={form.tagInput} onChange={(event) => update('tagInput', event.target.value)}
                placeholder="SEO, Web Development, Growth" /><small>Separate up to 20 tags with commas.</small></label>
            </div>
            <h3>Search preview</h3>
            <div className={s.snippet}>
              <small>beltus.in/blog/{form.slug || 'your-post-slug'}</small>
              <strong>{form.metaTitle || form.title || 'Your article title'}</strong>
              <p>{form.metaDescription || form.excerpt || 'Add a short description to see it here.'}</p>
            </div>
            <label>SEO meta title<input value={form.metaTitle} maxLength={180} placeholder="Defaults to the post title" onChange={(event) => update('metaTitle', event.target.value)} /></label>
            <label>SEO meta description<textarea value={form.metaDescription} maxLength={320} rows={3} placeholder="Defaults to the short description"
              onChange={(event) => update('metaDescription', event.target.value)} /></label>
          </fieldset>
        </>}

        {tab === 'preview' && !showHistory && <div className={s.preview}>
          <div className={s.devices} role="group" aria-label="Preview screen size">
            {[['desktop', Monitor], ['tablet', Tablet], ['phone', Smartphone]].map(([device, Icon]) =>
              <button type="button" key={device} aria-label={device + ' preview'} title={device} onClick={() => setPreviewDevice(device)}
                aria-pressed={device === previewDevice}><Icon size={17} /></button>)}
          </div>
          <article data-device={previewDevice}>
            <span>{categoryName(form.category)}</span>
            <h1>{form.title || 'Your post title'}</h1>
            <p>{form.excerpt}</p>
            <small>{form.author && 'By ' + form.author}<Clock3 size={14} />{Math.max(1, Math.ceil(wordCount / 200))} min read</small>
            {form.featuredImage?.url && <Image unoptimized width={960} height={480} src={form.featuredImage.url} alt={form.title} />}
            <div className="prose-beltus"><BlogArticleContent content={form.content} contentHtml={form.contentHtml} /></div>
          </article>
        </div>}
      </div>
      {showHistory ? <footer className={s.footer}>
        <button type="button" onClick={() => setShowHistory(false)}>Back to post</button>
      </footer> : previewOnly ? canEdit && <footer className={s.footer}>
        <button type="button" onClick={closeEditor}>Close</button><button className={s.save} type="button"
          onClick={() => { onEdit(); switchTab('write'); }}><Pencil size={16} />Edit post</button>
      </footer> : <footer className={s.footer}>
        {draftSavedAt && <small role="status"><Check size={15} />Saved on device at {draftSavedAt}</small>}
        <label><select aria-label="Publish status" disabled={busy} value={form.status} onChange={(event) => setPublication(event.target.value)}>
          <option value="draft">Draft</option><option value="published">Published</option><option value="scheduled">Schedule</option>
        </select><ChevronDown size={15} /></label>
        {scheduled && <button type="button" disabled={busy} className={s.schedule} onClick={() => switchTab('details')}>
          <CalendarClock size={16} />{form.publishedAt ? new Date(form.publishedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Choose date'}
        </button>}
        <button type="submit" className={s.save} disabled={busy}>
          {scheduled ? <CalendarClock size={16} /> : published ? <Send size={16} /> : <Check size={17} />}{saveLabel}
        </button>
      </footer>}
    </form>
    <PortalAlert message={error} title="Blog editor" onDismiss={() => setError('')} />
  </BlogDialog>;
}
