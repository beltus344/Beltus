'use client';

import { useMemo } from 'react';
import { sanitizeBlogHtml, youtubeVideoId } from '@/backend/src/config/blog-content.mjs';
import MarkdownContent from '@/components/blog/MarkdownContent';

export default function BlogArticleContent({ content, contentHtml }) {
  const html = useMemo(() => sanitizeBlogHtml(contentHtml), [contentHtml]);
  if (contentHtml == null) return <MarkdownContent content={content} />;

  function playVideo(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a.blog-video');
    const id = youtubeVideoId(link?.href);
    if (!id) return;
    event.preventDefault();
    const player = document.createElement('iframe');
    player.className = 'blog-video-player';
    player.title = 'YouTube video';
    player.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    player.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
    link.replaceWith(player);
    player.focus();
  }

  return <div className="blog-rich-content" onClick={playVideo} dangerouslySetInnerHTML={{ __html: html }} />;
}
