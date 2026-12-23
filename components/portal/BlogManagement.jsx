'use client';

import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Eye, FileText, ImagePlus, Pencil, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { getPortalSession } from '@/lib/portalAuth';
import { blogCategories } from '@/data/blog';
import BlogArticleContent from '@/components/blog/BlogArticleContent';
import VisualBlogEditor from '@/components/portal/VisualBlogEditor';
import { sanitizeBlogHtml } from '@/backend/src/config/blog-content.mjs';

const blankBlog = (author = '') => ({
  title: '', slug: '', excerpt: '', featuredImage: null, content: '', contentHtml: '', contentImages: [],
  category: 'web-development', tags: [], author, status: 'draft', metaTitle: '', metaDescription: '', publishedAt: '',
});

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
const localDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};
const isScheduled = (blog) => blog.status === 'published' && new Date(blog.publishedAt).getTime() > Date.now();
const blogForm = (post) => ({
  ...blankBlog(), ...post, contentHtml: post.contentHtml ?? (post._id ? null : ''),
  contentImages: post.contentImages || [],
  tagInput: (post.tags || []).join(', '),
});
const savedDraftKey = 'beltus-blog-draft';
const imageTypes = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

export default function BlogManagement({ readOnly = false }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editorBlog, setEditorBlog] = useState(undefined);
  const [defaultAuthor, setDefaultAuthor] = useState('');
  const [editorUserId, setEditorUserId] = useState('');

  const loadBlogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const result = await apiRequest(`/blogs/admin?${params.toString()}`);
      setBlogs(result.blogs || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load blog posts.');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => { loadBlogs(); }, [loadBlogs]);
  useEffect(() => { getPortalSession().then((user) => {
    setDefaultAuthor(user.name || '');
    setEditorUserId(user.id || '');
  }).catch(() => {}); }, []);

  const counts = useMemo(() => ({
    all: blogs.length,
    published: blogs.filter((blog) => blog.status === 'published' && !isScheduled(blog)).length,
    scheduled: blogs.filter(isScheduled).length,
    draft: blogs.filter((blog) => blog.status === 'draft').length,
  }), [blogs]);

  const setStatus = async (blog, status) => {
    try {
      const result = await apiRequest(`/blogs/${blog._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setNotice(status === 'draft' ? 'Blog unpublished and saved as a draft.'
        : isScheduled(result.blog) ? 'Blog scheduled for publication.' : 'Blog published on the public website.');
      await loadBlogs();
    } catch (requestError) { setError(requestError.message || 'Could not update blog status.'); }
  };

  const deleteBlog = async (blog) => {
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete blog post?', actionLabel: 'Delete post',
      message: `Delete “${blog.title}” and its Cloudinary images? This cannot be undone.`,
    }))) return;
    try {
      await apiRequest(`/blogs/${blog._id}`, { method: 'DELETE' });
      setNotice('Blog post and its Cloudinary images deleted.');
      await loadBlogs();
    } catch (requestError) { setError(requestError.message || 'Could not delete blog post.'); }
  };

  const openNew = () => { setNotice(''); setError(''); setEditorBlog(blankBlog(defaultAuthor)); };
  const openEdit = (blog) => {
    setNotice(''); setError('');
    setEditorBlog({ ...blog, publishedAt: localDateTime(blog.publishedAt) });
  };
  const onSaved = async (message) => {
    setEditorBlog(undefined);
    setNotice(message);
    await loadBlogs();
  };

  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">CONTENT & PUBLISHING</div><h1>Blog Management</h1><p>{readOnly ? 'Preview published articles and drafts.' : 'Create, preview, and publish posts to the public Blog page.'}</p></div>{!readOnly && <button type="button" className="crm-primary-button" onClick={openNew}><Plus size={16} /> Create New Blog</button>}</div>
    {confirmation}
    <PortalAlert message={[notice, error].filter(Boolean).join(' ')}
      tone={error ? (notice ? 'warning' : 'error') : 'success'}
      onDismiss={() => { setNotice(''); setError(''); }} />
    <section className="crm-panel crm-full-panel">
      <div className="crm-list-toolbar"><div><h2>All blog posts <span className="crm-count-pill">{counts.all}</span></h2><p>{counts.published} published · {counts.scheduled} scheduled · {counts.draft} drafts</p></div><div className="crm-blog-filters"><label className="crm-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search blogs…" aria-label="Search blog posts" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter blog status"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select></div></div>
      {loading ? <p className="crm-blog-state" role="status">Loading blog posts…</p> : error && !blogs.length ? <p className="crm-blog-state">Could not load blog posts. Check your connection and try again.</p> : blogs.length ? <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Blog posts table"><table role="table" className="crm-responsive-table crm-table crm-blog-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">POST</th><th role="columnheader" scope="col">CATEGORY</th><th role="columnheader" scope="col">UPDATED</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col">ACTIONS</th></tr></thead><tbody role="rowgroup">{blogs.map((blog) => <tr role="row" key={blog._id}>
        <td role="cell"><div className="crm-blog-title-cell">{blog.featuredImage?.url ? <img src={blog.featuredImage.url} alt="" loading="lazy" /> : <span className="crm-blog-thumb-placeholder"><FileText size={17} /></span>}<span><strong>{blog.title}</strong><small>/{blog.slug}</small></span></div></td>
        <td role="cell" data-label="Category">{blogCategories.find((item) => item.id === blog.category)?.label || blog.category}</td>
        <td role="cell" data-label="Updated"><time dateTime={blog.updatedAt}>{new Date(blog.updatedAt).toLocaleDateString()}</time></td>
        <td role="cell" data-label="Status"><span className={`crm-blog-status ${blog.status}`}>{isScheduled(blog) ? 'Scheduled' : blog.status === 'published' ? 'Published' : 'Draft'}</span></td>
        <td role="cell"><div className="crm-blog-row-actions">{readOnly ? <button type="button" className="crm-secondary-button" onClick={() => setEditorBlog(blog)}><Eye size={14} /> Preview</button> : <><button type="button" className="crm-secondary-button" onClick={() => openEdit(blog)}><Pencil size={13} /> Edit</button><button type="button" className="crm-secondary-button" onClick={() => setStatus(blog, blog.status === 'published' ? 'draft' : 'published')}><Send size={13} /> {blog.status === 'published' ? 'Unpublish' : 'Publish'}</button><button type="button" className="crm-blog-delete" onClick={() => deleteBlog(blog)} aria-label={`Delete ${blog.title}`}><Trash2 size={15} /></button></>}</div></td>
      </tr>)}</tbody></table></div> : <div className="crm-blog-empty"><span><FileText size={22} /></span><h3>No blog posts yet</h3><p>Create a draft or publish your first article to the public website.</p>{!readOnly && <button type="button" className="crm-primary-button" onClick={openNew}><Plus size={15} /> Create New Blog</button>}</div>}
    </section>
    {editorBlog && readOnly && <div className="crm-modal-backdrop"><section className="crm-modal crm-blog-editor-modal" role="dialog" aria-label="Article preview" aria-modal="true">
      <div className="crm-modal-heading"><h2>{editorBlog.title}</h2><button type="button" className="crm-icon-button" aria-label="Close" onClick={() => setEditorBlog(undefined)}><X size={18} /></button></div>
      <div className="prose-beltus"><BlogArticleContent content={editorBlog.content} contentHtml={editorBlog.contentHtml} /></div>
    </section></div>}
    {!readOnly && editorBlog !== undefined && <BlogEditor blog={editorBlog} editorUserId={editorUserId} onClose={() => setEditorBlog(undefined)} onSaved={onSaved} />}
  </>;
}

function BlogEditor({ blog, editorUserId, onClose, onSaved }) {
  const [initialForm] = useState(() => blogForm(blog));
  const [form, setForm] = useState(initialForm);
  const [slugEdited, setSlugEdited] = useState(Boolean(blog.slug));
  const [preview, setPreview] = useState(false);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [editorVersion, setEditorVersion] = useState(0);
  const [revisions, setRevisions] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [recovery, setRecovery] = useState(null);
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const editorControls = useRef(null);
  const draftKey = editorUserId ? `${savedDraftKey}:${editorUserId}:${blog._id || 'new'}` : null;
  const visual = form.contentHtml != null;
  const scheduled = isScheduled(form);

  useEffect(() => {
    if (!draftKey) return;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey));
      if (draft?.form) setRecovery(draft.form);
    } catch { /* An unavailable or unreadable local draft does not prevent editing. */ }
  }, [draftKey]);

  const storeDraft = useCallback(() => {
    if (!draftKey || form === initialForm) return;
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
    storeDraft();
    onClose();
  }

  function replaceForm(next) {
    setForm(next);
    setSlugEdited(Boolean(next.slug));
    setEditorVersion((version) => version + 1);
  }

  async function showRevisions() {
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
    if (!file.type.startsWith('image/')) { setError('Choose a JPG, PNG, WebP, GIF, or AVIF image.'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('Choose an image smaller than 8 MB.'); return; }
    setUploading('featured'); setError('');
    try { update('featuredImage', await uploadImage(file)); }
    catch (requestError) { setError(explainUploadError(requestError, 'Featured image upload failed.')); }
    finally { setUploading(''); }
  };
  const addContentImages = async (files) => {
    if (!files.length) return;
    if (form.contentImages.length + files.length > 20) { setError('A post can have up to 20 article images.'); return; }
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
          contentImages: [...current.contentImages, ...assets.map(({ url, publicId }) => ({ url, publicId }))],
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
    setSaving(true); setError('');
    try {
      const { tagInput, ...document } = form;
      const payload = {
        ...document,
        contentImages: shownImages,
        tags: tagInput.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 20),
        publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null,
        ...(blog.updatedAt && { baseUpdatedAt: new Date(blog.updatedAt).toISOString() }),
      };
      await apiRequest(blog._id ? `/blogs/${blog._id}` : '/blogs', { method: blog._id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      if (draftKey) {
        try { localStorage.removeItem(draftKey); } catch { /* The post is already saved on the server. */ }
      }
      await onSaved(scheduled ? 'Blog scheduled for publication.'
        : payload.status === 'published' ? 'Blog published on the public website.' : 'Draft saved successfully.');
    } catch (requestError) { setError(explainRequestError(requestError)); }
    finally { setSaving(false); }
  };

  return <div className="crm-modal-backdrop crm-blog-backdrop" role="presentation">
    <section className="crm-modal crm-blog-editor-modal" role="dialog" aria-modal="true" aria-labelledby="blog-editor-title">
      <div className="crm-modal-heading"><div><div className="crm-eyebrow">BLOG CONTENT</div><h2 id="blog-editor-title">{blog._id ? 'Edit blog post' : 'Create new blog'}</h2><p>{blog._id ? 'Update the post, image, content, or publishing status.' : 'Write a new draft or publish directly to the public website.'}</p></div><button className="crm-icon-button" type="button" onClick={closeEditor} disabled={saving || Boolean(uploading)} aria-label="Close editor"><X size={18} /></button></div>
      <PortalAlert message={error} title="Blog editor" onDismiss={() => setError('')} />
      <div className="crm-blog-editor-tabs">
        <button type="button" onClick={() => setPreview(false)} disabled={Boolean(uploading)} className={!preview ? 'active' : ''}><Pencil size={13} /> Edit</button>
        <button type="button" onClick={() => setPreview(true)} disabled={Boolean(uploading)} className={preview ? 'active' : ''}><Eye size={13} /> Preview</button>
        {blog._id && <button type="button" onClick={showRevisions} disabled={saving || Boolean(uploading)} aria-expanded={showHistory}>Revisions</button>}
        {preview && <select aria-label="Preview screen size" value={previewDevice} onChange={(event) => setPreviewDevice(event.target.value)}>
          <option value="desktop">Desktop</option><option value="tablet">Tablet</option><option value="phone">Phone</option>
        </select>}
        {draftSavedAt && <small role="status">Saved on this device at {draftSavedAt}</small>}
      </div>
      {recovery && <div className="crm-editor-recovery">
        <p>Unsaved edits from this device are available.</p>
        <button type="button" className="crm-secondary-button" disabled={saving || Boolean(uploading)} onClick={() => { replaceForm(recovery); setRecovery(null); }}>Recover edits</button>
        <button type="button" className="crm-secondary-button" onClick={() => {
          try { localStorage.removeItem(draftKey); } catch { /* Recovery can still be dismissed. */ }
          setRecovery(null);
        }}>Discard recovery</button>
      </div>}
      {showHistory && <div className="crm-editor-history">
        {revisions === null ? <p role="status">Loading revisions…</p> : revisions.length ? revisions.map(({ _id, savedAt, snapshot }) => (
          <button key={_id} type="button" className="crm-secondary-button" disabled={saving || Boolean(uploading)} onClick={() => {
            replaceForm(blogForm({ ...form, ...snapshot, status: form.status, publishedAt: form.publishedAt }));
            setShowHistory(false);
            setPreview(false);
          }}>Load revision from {new Date(savedAt).toLocaleString()}</button>
        )) : <p>No previous revisions yet.</p>}
      </div>}
      {preview ? <div className="crm-blog-preview">
        <div className={`crm-blog-preview-frame preview-${previewDevice}`}>
          <div className="crm-eyebrow">{blogCategories.find((item) => item.id === form.category)?.label || form.category}</div>
          <h1>{form.title || 'Your blog title'}</h1>
          <p className="crm-blog-preview-excerpt">{form.excerpt}</p>
          {form.featuredImage?.url && <img className="crm-blog-preview-image" src={form.featuredImage.url} alt={form.title} />}
          {form.author && <p className="crm-blog-preview-author">By {form.author}</p>}
          <div className="prose-beltus"><BlogArticleContent content={form.content} contentHtml={form.contentHtml} /></div>
        </div>
      </div> : <form className="crm-contact-form crm-blog-editor-form" onSubmit={handleSubmit}>
        <div className="crm-form-grid"><label className="crm-form-wide">Blog title<input value={form.title} required minLength="3" maxLength="180" onChange={(event) => { const title = event.target.value; setForm((current) => ({ ...current, title, ...(!slugEdited ? { slug: slugify(title) } : {}) })); }} placeholder="Write a clear, specific title" /></label><label>Blog slug<input value={form.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={(event) => { setSlugEdited(true); update('slug', slugify(event.target.value)); }} placeholder="auto-generated-from-title" /><small>Public URL: /blog/{form.slug || 'your-post-slug'}</small></label><label>Category<select value={form.category} onChange={(event) => update('category', event.target.value)}>{blogCategories.filter((item) => item.id !== 'all').map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label><label className="crm-form-wide">Short description / excerpt<textarea value={form.excerpt} required={form.status === 'published'} minLength={form.status === 'published' ? 10 : undefined} maxLength="600" rows="3" onChange={(event) => update('excerpt', event.target.value)} placeholder="A concise summary for blog cards and search results" /></label></div>

        <div className="crm-blog-upload-grid">
          <div className="crm-blog-upload-panel"><div className="crm-blog-upload-heading"><div><strong>Featured image</strong><small>JPG, PNG, WebP, GIF or AVIF · Up to 8 MB</small></div><label className="crm-secondary-button crm-blog-upload-button"><ImagePlus size={14} />{uploading === 'featured' ? 'Uploading…' : form.featuredImage ? 'Replace image' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => setFeaturedImage(event.target.files?.[0])} disabled={Boolean(uploading)} /></label></div>{form.featuredImage?.url ? <div className="crm-blog-feature-preview"><img src={form.featuredImage.url} alt="Featured image preview" /><button type="button" onClick={() => update('featuredImage', null)} aria-label="Remove featured image"><X size={15} /></button></div> : <p className="crm-blog-upload-empty">Featured image preview will appear here after upload.</p>}</div>
          <div className="crm-blog-upload-panel">
            <div className="crm-blog-upload-heading">
              <strong>Article images</strong>
              <label className="crm-secondary-button crm-blog-upload-button">
                <ImagePlus size={14} />{uploading === 'content' ? 'Uploading…' : 'Add images'}
                <input type="file" accept={imageTypes} multiple disabled={Boolean(uploading) || saving || form.contentImages.length >= 20}
                  onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ''; void addContentImages(files); }} />
              </label>
            </div>
            {shownImages.length > 0 && <div className="crm-blog-content-images">{shownImages.map((image) => (
              <div key={image.publicId}>
                <img src={image.url} alt="Article image preview" />
                <button type="button" onClick={() => removeContentImage(image)} aria-label="Remove article image"><X size={13} /></button>
              </div>
            ))}</div>}
          </div>
        </div>

        <fieldset className="crm-editor-body" disabled={saving}>
          <legend>Blog content</legend>
          {visual ? <VisualBlogEditor key={editorVersion} html={form.contentHtml} editorControls={editorControls} disabled={saving}
            onChange={(content) => setForm((current) => ({ ...current, ...content }))} /> : <>
            <div className="crm-markdown-toolbar">
              <button type="button" onClick={convertToVisual} disabled={Boolean(uploading)}>Convert Markdown to visual editor</button>
            </div>
            <label>Markdown<textarea value={form.content} maxLength="150000" rows="15"
              onChange={(event) => update('content', event.target.value)} aria-label="Article body" /></label>
          </>}
        </fieldset>

        <div className="crm-form-section-label">AUTHOR & SEARCH PREVIEW</div><div className="crm-form-grid"><label>Author name<input value={form.author} required maxLength="120" onChange={(event) => update('author', event.target.value)} /></label><label>Publish status<select value={form.status} onChange={(event) => update('status', event.target.value)}><option value="draft">Draft</option><option value="published">Published</option></select></label><label>Published date<input type="datetime-local" value={form.publishedAt || ''} onChange={(event) => update('publishedAt', event.target.value)} /><small>Select a future date and Published status to schedule the post. Times use your device’s timezone.</small></label><label>SEO meta title<input value={form.metaTitle} maxLength="180" onChange={(event) => update('metaTitle', event.target.value)} placeholder="Defaults to the blog title" /></label><label className="crm-form-wide">SEO meta description<textarea value={form.metaDescription} maxLength="320" rows="2" onChange={(event) => update('metaDescription', event.target.value)} placeholder="Defaults to the short description" /></label><label className="crm-form-wide">Tags / keywords<input value={form.tagInput} onChange={(event) => update('tagInput', event.target.value)} placeholder="SEO, Web Development, Growth" /><small>Separate tags with commas, up to 20.</small></label></div>
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={closeEditor} disabled={saving || Boolean(uploading)}>Close</button><button type="submit" className="crm-primary-button" disabled={saving || Boolean(uploading)}>{saving ? 'Saving…' : scheduled ? 'Schedule Post' : form.status === 'published' ? <><Send size={14} /> Save & Publish</> : 'Save Draft'}</button></div>
      </form>}
    </section>
  </div>;
}
