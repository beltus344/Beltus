'use client';

import { useLayoutEffect, useRef } from 'react';
import { blogCategories } from '@/data/blog';

export const categoryName = (id) => blogCategories.find((item) => item.id === id)?.label || id;
export const blankBlog = (author, publishedAt = '') => ({
  title: '', slug: '', excerpt: '', featuredImage: null, content: '', contentHtml: '', contentImages: [],
  category: 'web-development', tags: [], author, status: publishedAt ? 'published' : 'draft',
  metaTitle: '', metaDescription: '', publishedAt,
});

export function BlogDialog({ label, className, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // On mobile, the software keyboard can reduce the visual viewport without changing 100dvh.
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport || viewport.scale !== 1) return;
      dialog.style.setProperty('--visible-height', viewport.height + 'px');
      dialog.style.setProperty('--visible-top', viewport.offsetTop + 'px');
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      dialog.close();
    };
  }, []);
  return <dialog ref={ref} aria-label={label} className={className}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === ref.current) onClose(); }}>
    {children}
  </dialog>;
}

export const localDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};
