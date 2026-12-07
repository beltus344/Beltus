const internalUrl = process.env.CRM_API_INTERNAL_URL?.trim();
const publicUrl = process.env.NEXT_PUBLIC_CRM_API_URL?.trim();
const apiUrl = internalUrl || (/^https?:\/\//i.test(publicUrl || '') ? publicUrl : 'http://127.0.0.1:4000');
const origin = apiUrl.replace(/\/+$/, '').replace(/\/api\/v1$/, '');

export const CMS_BLOG_API = `${origin}/api/v1/blogs`;
