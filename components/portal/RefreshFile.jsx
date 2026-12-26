'use client';

import { useEffect, useRef, useState } from 'react';
import { forgetAttachment, keepAttachment, readAttachment } from '@/lib/portal-draft-files.mjs';
import { useRefreshSnapshot } from './PortalRefresh';

// Only for attachments sent with the form. Immediate uploads keep their returned
// asset references in React state and must never be replayed on reload.
export default function RefreshFile({ fileKey, inputRef, onChange, onRestore, ...props }) {
  const local = useRef(null);
  const input = inputRef || local;
  const attachment = useRef(null);
  const saved = useRefreshSnapshot('file.' + fileKey, () => {
    if (input.current.files.length) return attachment.current || { interrupted: true };
    return input.current.dataset.restoring ? saved : undefined;
  });
  const [restoring, setRestoring] = useState(Boolean(saved?.id));
  const [error, setError] = useState(saved?.interrupted ? 'Refresh interrupted the file selection. Choose it again.' : '');

  useEffect(() => {
    const node = input.current;
    let active = true;
    if (saved?.id) {
      attachment.current = saved;
      readAttachment(saved).then((file) => {
        if (!active || node.files.length) return;
        const transfer = new DataTransfer();
        transfer.items.add(file);
        node.files = transfer.files;
        onRestore?.(file);
      }).catch(() => {
        if (active) setError('Could not restore the attachment. Choose the file again.');
      }).finally(() => { if (active) setRestoring(false); });
    }
    return () => {
      active = false;
      if (!node.isConnected) forgetAttachment(attachment.current?.id);
    };
  }, [input, saved, onRestore]);

  async function change(event) {
    const node = event.currentTarget;
    onChange?.(event);
    setError('');
    forgetAttachment(attachment.current?.id);
    attachment.current = null;
    const file = node.files[0];
    if (!file) return;
    try {
      const next = await keepAttachment(file);
      if (node.isConnected && node.files[0] === file) attachment.current = next;
      else forgetAttachment(next.id);
    } catch {
      if (node.files[0] === file) setError('This browser cannot keep the selected file through a refresh.');
    }
  }

  return <>
    <input {...props} ref={input} type="file" onChange={change}
      disabled={restoring || props.disabled} data-restoring={restoring || undefined} />
    {restoring && <small role="status">Restoring attachment…</small>}
    {error && <small role="alert">{error}</small>}
  </>;
}
