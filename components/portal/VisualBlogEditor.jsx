'use client';

import { useRefreshState } from './PortalRefresh';
import { useEffect, useImperativeHandle, useState } from 'react';
import {
  ArrowDown, ArrowUp, Bold, Code, Ellipsis, Italic, Link2, List, ListOrdered,
  Minus, Quote, Redo2, Strikethrough, Table, Underline, Undo2,
} from 'lucide-react';
import { EditorContent, Node, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { Selection } from '@tiptap/pm/state';
import { sanitizeBlogHtml, youtubeVideoId } from '@/backend/src/config/blog-content.mjs';

const icons = {
  Bold, Italic, Underline, Strike: Strikethrough, Bullets: List, 'Numbered list': ListOrdered,
  Quote, Code, Divider: Minus, Link: Link2, Table, 'Move block up': ArrowUp, 'Move block down': ArrowDown,
  Undo: Undo2, Redo: Redo2, 'More tools': Ellipsis,
};

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4, 5, 6] },
    link: { openOnClick: false, autolink: false },
  }),
  Image.configure({ allowBase64: false }),
  Node.create({
    name: 'imageGallery',
    group: 'block',
    content: 'image*',
    parseHTML: () => [{ tag: 'div[data-blog-gallery]' }],
    renderHTML: () => ['div', { 'data-blog-gallery': '', class: 'blog-gallery' }, 0],
  }),
  Node.create({
    name: 'videoLink',
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => ({ videoId: { default: '' } }),
    parseHTML: () => [{ tag: 'a.blog-video', getAttrs: (element) => {
      const videoId = youtubeVideoId(element.getAttribute('href'));
      return videoId ? { videoId } : false;
    } }],
    renderHTML: ({ node }) => ['a', {
      class: 'blog-video', target: '_blank', rel: 'noopener noreferrer',
      href: `https://www.youtube.com/watch?v=${encodeURIComponent(node.attrs.videoId)}`,
    }, 'Watch video on YouTube'],
  }),
  TableKit,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
];

function moveBlock(editor, step) {
  const { doc, selection, tr } = editor.state;
  const current = selection.$from.index(0);
  const next = current + step;
  if (current >= doc.childCount || next < 0 || next >= doc.childCount) return;
  const first = Math.min(current, next);
  const left = doc.child(first);
  const right = doc.child(first + 1);
  let from = 0;
  for (let index = 0; index < first; index++) from += doc.child(index).nodeSize;
  tr.replaceWith(from, from + left.nodeSize + right.nodeSize, [right, left]);
  const position = step < 0 ? from : from + right.nodeSize;
  tr.setSelection(Selection.near(tr.doc.resolve(position + 1)));
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}

function safeLink(value) {
  const url = value.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url) || /^\/(?!\/)/.test(url) || url.startsWith('#')) return url;
  return '';
}

function afterCurrentBlock(editor) {
  const { $to } = editor.state.selection;
  return $to.depth ? $to.after(1) : $to.pos;
}

export default function VisualBlogEditor({ html, onChange, editorControls, disabled }) {
  const [initialHtml] = useState(() => sanitizeBlogHtml(html));
  const [linkMode, setLinkMode] = useRefreshState('blog.linkMode', '');
  const [linkUrl, setLinkUrl] = useRefreshState('blog.linkUrl', '');
  const [linkLabel, setLinkLabel] = useRefreshState('blog.linkLabel', '');
  const [linkError, setLinkError] = useState('');
  const [more, setMore] = useRefreshState('blog.more', false);
  const [outlineOpen, setOutlineOpen] = useRefreshState('blog.outlineOpen', false);
  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content: initialHtml,
    editable: !disabled,
    editorProps: {
      attributes: { class: 'prose-beltus blog-rich-content crm-visual-content', role: 'textbox', 'aria-label': 'Article body', 'aria-multiline': 'true' },
      transformPastedHTML: sanitizeBlogHtml,
    },
    onUpdate: ({ editor }) => onChange({ content: editor.getText(), contentHtml: editor.isEmpty ? '' : editor.getHTML() }),
  });
  useEffect(() => editor?.setEditable(!disabled, false), [editor, disabled]);

  useImperativeHandle(editorControls, () => ({
    insertImages(images) {
      if (!editor) return false;
      const nodes = images.map(({ url, alt }) => ({ type: 'image', attrs: { src: url, alt } }));
      const block = nodes.length === 1 ? nodes[0] : { type: 'imageGallery', content: nodes };
      return editor.chain().focus().insertContentAt(afterCurrentBlock(editor), block).run();
    },
    removeImage(url) {
      if (!editor) return;
      const matches = [];
      editor.state.doc.descendants((node, position) => {
        if (node.type.name === 'image' && node.attrs.src === url) matches.push({ position, size: node.nodeSize });
      });
      if (!matches.length) return;
      const { tr } = editor.state;
      for (const { position, size } of matches.reverse()) tr.delete(position, position + size);
      editor.view.dispatch(tr);
    },
  }), [editor]);

  if (!editor) return <p role="status">Loading the article editor…</p>;

  const chain = () => editor.chain().focus();
  const headings = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === 'heading' && node.textContent) headings.push({ position, text: node.textContent, level: node.attrs.level });
  });
  const words = editor.getText().trim().split(/\s+/).filter(Boolean).length;
  const inTable = editor.isActive('table');
  const toolbarButton = (label, action, pressed, inactive) => {
    const Icon = icons[label];
    return <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={action}
      aria-label={label} title={label} aria-pressed={pressed} disabled={inactive}>
      {Icon ? <Icon size={17} aria-hidden="true" /> : label}
    </button>;
  };
  const beginLink = (mode) => {
    setLinkMode(mode);
    setLinkUrl(editor.getAttributes('link').href || '');
    setLinkLabel('');
    setLinkError('');
  };
  const applyLink = () => {
    if (linkMode === 'video') {
      const videoId = youtubeVideoId(linkUrl);
      if (!videoId) { setLinkError('Enter a valid YouTube video URL.'); return; }
      chain().insertContentAt(afterCurrentBlock(editor), { type: 'videoLink', attrs: { videoId } }).run();
      setLinkMode('');
      return;
    }
    const href = safeLink(linkUrl);
    if (!href) { setLinkError('Enter a website URL, email address link, or site path.'); return; }
    const attributes = { href, class: linkMode === 'button' ? 'blog-content-button' : null };
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain().insertContent({ type: 'text', text: linkLabel.trim() || href, marks: [{ type: 'link', attrs: attributes }] }).run();
    } else {
      chain().extendMarkRange('link').setLink(attributes).run();
    }
    setLinkMode('');
  };

  return <div className="crm-visual-editor">
    <div className="crm-visual-toolbar" role="group" aria-label="Article formatting">
      <select aria-label="Block type"
        value={editor.isActive('heading') ? editor.getAttributes('heading').level : ''}
        onChange={(event) => event.target.value
          ? chain().setHeading({ level: Number(event.target.value) }).run()
          : chain().setParagraph().run()}>
        <option value="">Paragraph</option>
        {[2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>Heading {level}</option>)}
      </select>
      {toolbarButton('Bold', () => chain().toggleBold().run(), editor.isActive('bold'))}
      {toolbarButton('Italic', () => chain().toggleItalic().run(), editor.isActive('italic'))}
      {toolbarButton('Bullets', () => chain().toggleBulletList().run(), editor.isActive('bulletList'))}
      {toolbarButton('Link', () => beginLink('link'), editor.isActive('link'))}
      {toolbarButton('Undo', () => chain().undo().run(), undefined, !editor.can().undo())}
      {toolbarButton('Redo', () => chain().redo().run(), undefined, !editor.can().redo())}
      {toolbarButton('More tools', () => setMore(!more), more)}
    </div>
    {more && <div className="crm-visual-toolbar" role="group" aria-label="More formatting tools">
      {toolbarButton('Underline', () => chain().toggleUnderline().run(), editor.isActive('underline'))}
      {toolbarButton('Strike', () => chain().toggleStrike().run(), editor.isActive('strike'))}
      {toolbarButton('Numbered list', () => chain().toggleOrderedList().run(), editor.isActive('orderedList'))}
      {toolbarButton('Quote', () => chain().toggleBlockquote().run(), editor.isActive('blockquote'))}
      {toolbarButton('Code', () => chain().toggleCodeBlock().run(), editor.isActive('codeBlock'))}
      {toolbarButton('Divider', () => chain().setHorizontalRule().run())}
      {toolbarButton('Button', () => beginLink('button'))}
      {toolbarButton('YouTube video', () => beginLink('video'))}
      {toolbarButton('Table', () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
      <select aria-label="Text alignment" defaultValue="" onChange={(event) => {
        chain().setTextAlign(event.target.value).run();
        event.target.value = '';
      }}>
        <option value="" disabled>Align text</option>
        {['Left', 'Center', 'Right', 'Justify'].map((value) => <option key={value} value={value.toLowerCase()}>{value}</option>)}
      </select>
      {toolbarButton('Move block up', () => moveBlock(editor, -1), undefined, editor.state.selection.$from.index(0) === 0)}
      {toolbarButton('Move block down', () => moveBlock(editor, 1), undefined, editor.state.selection.$from.index(0) >= editor.state.doc.childCount - 1)}
      {toolbarButton('Outline', () => setOutlineOpen(!outlineOpen), outlineOpen)}
      <select aria-label="Insert a writing pattern" value="" onChange={(event) => {
        const pattern = event.target.value;
        if (pattern === 'faq') chain().insertContent('<h2>Frequently asked questions</h2><h3>Question</h3><p>Write your answer here.</p>').run();
        if (pattern === 'callout') chain().insertContent('<blockquote><p>Highlight an important point here.</p></blockquote>').run();
      }}>
        <option value="" disabled>Insert pattern</option>
        <option value="faq">FAQ section</option>
        <option value="callout">Callout</option>
      </select>
    </div>}
    {inTable && <div className="crm-visual-toolbar" role="group" aria-label="Table controls">
      {toolbarButton('Add row', () => chain().addRowAfter().run())}
      {toolbarButton('Add column', () => chain().addColumnAfter().run())}
      {toolbarButton('Delete row', () => chain().deleteRow().run())}
      {toolbarButton('Delete column', () => chain().deleteColumn().run())}
      {toolbarButton('Delete table', () => chain().deleteTable().run())}
    </div>}
    {linkMode && <div className="crm-editor-detail" onKeyDown={(event) => {
      if (event.target.tagName === 'INPUT' && event.key === 'Enter' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        applyLink();
      }
    }}>
      <label>{linkMode === 'video' ? 'YouTube URL' : 'Link URL'}<input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} /></label>
      {linkMode !== 'video' && editor.state.selection.empty && !editor.isActive('link') && <label>Link text<input value={linkLabel} onChange={(event) => setLinkLabel(event.target.value)} /></label>}
      <button type="button" className="crm-secondary-button" onClick={applyLink}>Apply {linkMode}</button>
      {editor.isActive('link') && <button type="button" className="crm-secondary-button" onClick={() => { chain().extendMarkRange('link').unsetLink().run(); setLinkMode(''); }}>Remove link</button>}
      <button type="button" className="crm-secondary-button" onClick={() => setLinkMode('')}>Cancel</button>
      {linkError && <small role="alert">{linkError}</small>}
    </div>}
    {editor.isActive('image') && <div className="crm-editor-detail">
      <label>Image alt text<input value={editor.getAttributes('image').alt || ''}
        onChange={(event) => editor.commands.updateAttributes('image', { alt: event.target.value })} /></label>
    </div>}
    {outlineOpen && <nav className="crm-editor-outline" aria-label="Article outline">
      {headings.length ? headings.map(({ position, text, level }) => (
        <button key={position} type="button" onClick={() => chain().setTextSelection(position + 1).scrollIntoView().run()}>H{level} {text}</button>
      )) : <p>Add headings to build the article outline.</p>}
    </nav>}
    <EditorContent editor={editor} />
    <p className="crm-editor-count">{words} {words === 1 ? 'word' : 'words'} · {Math.max(1, Math.ceil(words / 200))} min read</p>
  </div>;
}
