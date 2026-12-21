'use client';

import { PortalLoadError } from './PortalAlert';

import { useEffect, useRef, useState } from 'react';
import { Download, Minus, Plus, X } from 'lucide-react';
import styles from './OfferLetter.module.css';

export function downloadOfferLetter(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Render the issued PDF locally. No employee document is sent to an external viewer.
export default function OfferLetterPreview({ file, onClose }) {
  const dialog = useRef(null);
  const pages = useRef(null);
  const [zoom, setZoom] = useState(100);
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let disposed = false;
    let task;
    const container = pages.current;
    async function render() {
      const [pdfjs, bytes] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), file.arrayBuffer()]);
      if (disposed) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href;
      task = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
      const pdf = await task.promise;
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index);
        if (disposed) return;
        const viewport = page.getViewport({ scale: 2.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Offer letter, page ${index} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (disposed) return;
        container.appendChild(canvas);
      }
      setStatus('ready');
    }
    render().catch(() => { if (!disposed) setStatus('failed'); });
    return () => {
      disposed = true;
      container.replaceChildren();
      void task?.destroy();
    };
  }, [file, retry]);

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="offer-preview-title"
    onCancel={onClose} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
    <div className={styles.viewer}>
      <div className={styles.toolbar}>
        <h2 id="offer-preview-title">Offer letter</h2>
        <div className={styles.zoom}>
          <button type="button" aria-label="Zoom out" disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)}><Minus size={16} /></button>
          <button type="button" aria-label="Fit page width" onClick={() => setZoom(100)}>{zoom}%</button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 250} onClick={() => setZoom(zoom + 25)}><Plus size={16} /></button>
        </div>
        <button type="button" className={styles.save} onClick={() => downloadOfferLetter(file)} aria-label="Download offer letter">
          <Download size={16} /><span>Download</span>
        </button>
        <button type="button" onClick={onClose} aria-label="Close preview"><X size={18} /></button>
      </div>
      <div className={styles.paper} tabIndex={0} aria-label="Offer letter pages" role="region">
        {status === 'loading' && <p role="status">Opening your offer letter…</p>}
        {status === 'failed' && <PortalLoadError title="Preview unavailable" message="You can still download the PDF."
          onRetry={() => { setStatus('loading'); setRetry(retry + 1); }} />}
        <div className={styles.pages} hidden={status !== 'ready'} ref={pages} style={{ width: `${zoom}%` }} />
      </div>
    </div>
  </dialog>;
}
