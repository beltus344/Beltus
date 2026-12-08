'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, FileText, ImagePlus, Pencil, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { getPortalSession } from '@/lib/portalAuth';
import { blogCategories } from '@/data/blog';
import MarkdownContent from '@/components/blog/MarkdownContent';

const blankBlog = (author = '') => ({
  title: '', slug: '', excerpt: '', featuredImage: null, content: '', contentImages: [],
  category: 'web-development', tags: [], author, status: 'published', metaTitle: '', metaDescription: '', publishedAt: '',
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

export default function BlogManagement() {
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editorBlog, setEditorBlog] = useState(undefined);
  const [defaultAuthor, setDefaultAuthor] = useState('');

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
  useEffect(() => { getPortalSession().then((user) => setDefaultAuthor(user.name || '')).catch(() => {}); }, []);

  const counts = useMemo(() => ({
    all: blogs.length,
    published: blogs.filter((blog) => blog.status === 'published').length,
    draft: blogs.filter((blog) => blog.status === 'draft').length,
  }), [blogs]);

  const setStatus = async (blog, status) => {
    try {
      await apiRequest(`/blogs/${blog._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setNotice(status === 'published' ? 'Blog published on the public website.' : 'Blog unpublished and saved as a draft.');
      await loadBlogs();
    } catch (requestError) { setError(requestError.message || 'Could not update blog status.'); }
  };

  const deleteBlog = async (blog) => {
    if (!window.confirm(`Delete “${blog.title}”? This also removes its Cloudinary images.`)) return;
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
    <div className="crm-page-heading"><div><div className="crm-eyebrow">CONTENT & PUBLISHING</div><h1>Blog Management</h1><p>Create, preview, and publish posts to the public Blog page.</p></div><button type="button" className="crm-primary-button" onClick={openNew}><Plus size={16} /> Create New Blog</button></div>
    {notice && <div className="crm-employee-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
    {error && <div className="crm-employee-notice crm-blog-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={14} /></button></div>}
    <section className="crm-panel crm-full-panel">
      <div className="crm-list-toolbar"><div><h2>All blog posts <span className="crm-count-pill">{counts.all}</span></h2><p>{counts.published} published · {counts.draft} drafts</p></div><div className="crm-blog-filters"><label className="crm-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search blogs…" aria-label="Search blog posts" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter blog status"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select></div></div>
      {loading ? <p className="crm-blog-state" role="status">Loading blog posts…</p> : error && !blogs.length ? <p className="crm-blog-state">Could not load blog posts. Check your connection and try again.</p> : blogs.length ? <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Blog posts table"><table className="crm-table crm-blog-table"><thead><tr><th>POST</th><th>CATEGORY</th><th>UPDATED</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{blogs.map((blog) => <tr key={blog._id}>
        <td><div className="crm-blog-title-cell">{blog.featuredImage?.url ? <img src={blog.featuredImage.url} alt="" loading="lazy" /> : <span className="crm-blog-thumb-placeholder"><FileText size={17} /></span>}<span><strong>{blog.title}</strong><small>/{blog.slug}</small></span></div></td>
        <td>{blogCategories.find((item) => item.id === blog.category)?.label || blog.category}</td>
        <td><time dateTime={blog.updatedAt}>{new Date(blog.updatedAt).toLocaleDateString()}</time></td>
        <td><span className={`crm-blog-status ${blog.status}`}>{blog.status === 'published' ? 'Published' : 'Draft'}</span></td>
        <td><div className="crm-blog-row-actions"><button type="button" className="crm-secondary-button" onClick={() => openEdit(blog)}><Pencil size={13} /> Edit</button><button type="button" className="crm-secondary-button" onClick={() => setStatus(blog, blog.status === 'published' ? 'draft' : 'published')}><Send size={13} /> {blog.status === 'published' ? 'Unpublish' : 'Publish'}</button><button type="button" className="crm-blog-delete" onClick={() => deleteBlog(blog)} aria-label={`Delete ${blog.title}`}><Trash2 size={15} /></button></div></td>
      </tr>)}</tbody></table></div> : <div className="crm-blog-empty"><span><FileText size={22} /></span><h3>No blog posts yet</h3><p>Create a draft or publish your first article to the public website.</p><button type="button" className="crm-primary-button" onClick={openNew}><Plus size={15} /> Create New Blog</button></div>}
    </section>
    {editorBlog !== undefined && <BlogEditor blog={editorBlog} onClose={() => setEditorBlog(undefined)} onSaved={onSaved} />}
  </>;
}

function BlogEditor({ blog, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...blankBlog(), ...blog, tags: blog.tags || [], contentImages: blog.contentImages || [] }));
  const [slugEdited, setSlugEdited] = useState(Boolean(blog.slug));
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');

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
  const addContentImage = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choose a JPG, PNG, WebP, GIF, or AVIF image.'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('Choose an image smaller than 8 MB.'); return; }
    setUploading('content'); setError('');
    try {
      const image = await uploadImage(file);
      update('contentImages', [...form.contentImages, image]);
      update('content', `${form.content}${form.content ? '\n\n' : ''}![${file.name.replace(/[\[\]]/g, '')}](${image.url})\n\n`);
    } catch (requestError) { setError(explainUploadError(requestError, 'Content image upload failed.')); }
    finally { setUploading(''); }
  };
  const removeContentImage = (image) => {
    update('contentImages', form.contentImages.filter((current) => current.publicId !== image.publicId));
    const markdownImage = new RegExp(`!?\\[[^\\]]*\\]\\(${image.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'g');
    update('content', form.content.replace(markdownImage, '').replace(/\n{3,}/g, '\n\n').trim());
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true); setError('');
    const payload = { ...form, publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null };
    try {
      await apiRequest(blog._id ? `/blogs/${blog._id}` : '/blogs', { method: blog._id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      await onSaved(payload.status === 'published' ? 'Blog published on the public website.' : 'Draft saved successfully.');
    } catch (requestError) { setError(explainRequestError(requestError)); }
    finally { setSaving(false); }
  };

  return <div className="crm-modal-backdrop crm-blog-backdrop" role="presentation">
    <section className="crm-modal crm-blog-editor-modal" role="dialog" aria-modal="true" aria-labelledby="blog-editor-title">
      <div className="crm-modal-heading"><div><div className="crm-eyebrow">BLOG CONTENT</div><h2 id="blog-editor-title">{blog._id ? 'Edit blog post' : 'Create new blog'}</h2><p>{blog._id ? 'Update the post, image, content, or publishing status.' : 'Write a new draft or publish directly to the public website.'}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close editor"><X size={18} /></button></div>
      {error && <div className="crm-employee-notice crm-blog-error" role="alert">{error}</div>}
      <div className="crm-blog-editor-tabs"><button type="button" onClick={() => setPreview(false)} className={!preview ? 'active' : ''}><Pencil size={13} /> Edit</button><button type="button" onClick={() => setPreview(true)}><Eye size={13} /> Preview</button></div>
      {preview ? <div className="crm-blog-preview"><div className="crm-eyebrow">{blogCategories.find((item) => item.id === form.category)?.label || form.category}</div><h1>{form.title || 'Your blog title'}</h1><p className="crm-blog-preview-excerpt">{form.excerpt || 'Your short description will appear here.'}</p>{form.featuredImage?.url && <img className="crm-blog-preview-image" src={form.featuredImage.url} alt={form.title} />}{form.author && <p className="crm-blog-preview-author">By {form.author}</p>}<MarkdownContent content={form.content || 'Your article content preview will appear here.'} /></div> : <form className="crm-contact-form crm-blog-editor-form" onSubmit={handleSubmit}>
        <div className="crm-form-grid"><label className="crm-form-wide">Blog title<input value={form.title} required minLength="3" maxLength="180" onChange={(event) => { const title = event.target.value; setForm((current) => ({ ...current, title, ...(!slugEdited ? { slug: slugify(title) } : {}) })); }} placeholder="Write a clear, specific title" /></label><label>Blog slug<input value={form.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={(event) => { setSlugEdited(true); update('slug', slugify(event.target.value)); }} placeholder="auto-generated-from-title" /><small>Public URL: /blog/{form.slug || 'your-post-slug'}</small></label><label>Category<select value={form.category} onChange={(event) => update('category', event.target.value)}>{blogCategories.filter((item) => item.id !== 'all').map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label><label className="crm-form-wide">Short description / excerpt<textarea value={form.excerpt} required minLength="10" maxLength="600" rows="3" onChange={(event) => update('excerpt', event.target.value)} placeholder="A concise summary for blog cards and search results" /></label></div>

        <div className="crm-blog-upload-grid">
          <div className="crm-blog-upload-panel"><div className="crm-blog-upload-heading"><div><strong>Featured image</strong><small>JPG, PNG, WebP, GIF or AVIF · Up to 8 MB</small></div><label className="crm-secondary-button crm-blog-upload-button"><ImagePlus size={14} />{uploading === 'featured' ? 'Uploading…' : form.featuredImage ? 'Replace image' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => setFeaturedImage(event.target.files?.[0])} disabled={Boolean(uploading)} /></label></div>{form.featuredImage?.url ? <div className="crm-blog-feature-preview"><img src={form.featuredImage.url} alt="Featured image preview" /><button type="button" onClick={() => update('featuredImage', null)} aria-label="Remove featured image"><X size={15} /></button></div> : <p className="crm-blog-upload-empty">Featured image preview will appear here after upload.</p>}</div>
          <div className="crm-blog-upload-panel"><div className="crm-blog-upload-heading"><div><strong>Images inside the article</strong><small>Uploaded privately to your blog image library</small></div><label className="crm-secondary-button crm-blog-upload-button"><ImagePlus size={14} />{uploading === 'content' ? 'Uploading…' : 'Add image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => addContentImage(event.target.files?.[0])} disabled={Boolean(uploading) || form.contentImages.length >= 20} /></label></div>{form.contentImages.length ? <div className="crm-blog-content-images">{form.contentImages.map((image) => <div key={image.publicId}><img src={image.url} alt="Article image preview" /><button type="button" onClick={() => removeContentImage(image)} aria-label="Remove article image"><X size={13} /></button></div>)}</div> : <p className="crm-blog-upload-empty">Upload an image here to add it to the article content.</p>}</div>
        </div>

        <label>Blog content <small>Markdown is supported. Use the toolbar to add headings, lists, links, and formatting.</small><div className="crm-markdown-toolbar"><button type="button" onClick={() => update('content', `${form.content}\n\n## Heading\n`)}>H2</button><button type="button" onClick={() => update('content', `${form.content}\n\n### Heading\n`)}>H3</button><button type="button" onClick={() => update('content', `${form.content}**bold text**`)}><strong>B</strong></button><button type="button" onClick={() => update('content', `${form.content}*italic text*`)}><em>I</em></button><button type="button" onClick={() => update('content', `${form.content}\n- List item\n`)}>• List</button><button type="button" onClick={() => update('content', `${form.content}\n1. List item\n`)}>1. List</button><button type="button" onClick={() => update('content', `${form.content}[link text](https://)`)}>Link</button></div><textarea value={form.content} required minLength="20" maxLength="150000" rows="15" onChange={(event) => update('content', event.target.value)} placeholder={'Start writing your article…\n\nUse ## for section headings, **bold** for emphasis, - for lists, and [link text](https://example.com) for links.'} /></label>

        <div className="crm-form-section-label">AUTHOR & SEARCH PREVIEW</div><div className="crm-form-grid"><label>Author name<input value={form.author} required maxLength="120" onChange={(event) => update('author', event.target.value)} /></label><label>Publish status<select value={form.status} onChange={(event) => update('status', event.target.value)}><option value="draft">Draft</option><option value="published">Published</option></select></label><label>Published date<input type="datetime-local" value={form.publishedAt || ''} onChange={(event) => update('publishedAt', event.target.value)} /><small>Leave blank to use the current date when publishing.</small></label><label>SEO meta title<input value={form.metaTitle} maxLength="180" onChange={(event) => update('metaTitle', event.target.value)} placeholder="Defaults to the blog title" /></label><label className="crm-form-wide">SEO meta description<textarea value={form.metaDescription} maxLength="320" rows="2" onChange={(event) => update('metaDescription', event.target.value)} placeholder="Defaults to the short description" /></label><label className="crm-form-wide">Tags / keywords<input value={form.tags.join(', ')} onChange={(event) => update('tags', event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 20))} placeholder="SEO, Web Development, Growth" /><small>Separate tags with commas, up to 20.</small></label></div>
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="crm-primary-button" disabled={saving || Boolean(uploading)}>{saving ? 'Saving…' : form.status === 'published' ? <><Send size={14} /> Save & Publish</> : 'Save Draft'}</button></div>
      </form>}
    </section>
  </div>;
}
