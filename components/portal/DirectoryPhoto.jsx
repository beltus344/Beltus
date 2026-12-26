'use client';

import { useRefreshState } from './PortalRefresh';
import Image from 'next/image';
import RefreshFile from './RefreshFile';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Trash2, Upload, UserRound, X } from 'lucide-react';
import styles from './AccountDirectory.module.css';

const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

export function DirectoryAvatar({ account, preview, size = 44, kind }) {
  const [failed, setFailed] = useState('');
  const src = preview ?? account?.profileImage?.secureUrl;
  const initials = account?.name?.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return <span className={styles.avatar} style={{ '--size': size + 'px' }}>
    {src && src !== failed
      ? <Image src={src} alt={preview ? 'Selected ' + kind.toLowerCase() + ' photo' : account.name} width={size} height={size}
          unoptimized onError={() => setFailed(src)} />
      : initials || <UserRound aria-hidden="true" size={size * .46} strokeWidth={1.6} />}
  </span>;
}

export default function DirectoryPhoto({ account, kind, disabled }) {
  const fileInput = useRef(null);
  const [preview, setPreview] = useState('');
  const [remove, setRemove] = useRefreshState('directory.remove', false);
  const [error, setError] = useState('');
  const existing = account?.profileImage?.secureUrl;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const restorePreview = useCallback((file) => setPreview(URL.createObjectURL(file)), []);

  function reset() {
    fileInput.current.value = '';
    setPreview('');
    setError('');
    setRemove(false);
  }

  function choose(event) {
    const file = event.currentTarget.files[0];
    setError('');
    setRemove(false);
    setPreview('');
    if (!file) return;
    if (!formats.includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
      event.currentTarget.value = '';
      setError('Choose a JPG, PNG, WebP, GIF or AVIF image up to 8 MB.');
      return;
    }
    setPreview(URL.createObjectURL(file));
  }

  return <div className={styles.photoField}>
    <div className={styles.preview}>
      <DirectoryAvatar account={account} kind={kind} preview={remove ? '' : preview || undefined} size={74} />
      <span><Camera size={13} /></span>
    </div>
    <div className={styles.photoHelp}>
      <strong>{kind} photo <span>(optional)</span></strong>
      <p aria-live="polite">{remove ? 'Saving will remove the admin directory photo.' : preview
        ? 'The new photo will appear in the admin directory when you save.' : 'For the admin directory only. JPG, PNG, WebP, GIF or AVIF up to 8 MB.'}</p>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className={styles.photoActions}>
      <RefreshFile fileKey={kind + '.photo'} name="profileImage" accept={formats.join(',')} hidden
        inputRef={fileInput} onRestore={restorePreview}
        aria-label={kind + ' photo'} disabled={disabled} onChange={choose} />
      {remove && <input type="hidden" name="removeProfileImage" value="true" />}
      <button type="button" disabled={disabled} onClick={() => fileInput.current.click()}>
        <Upload size={15} />{preview || (existing && !remove) ? 'Change photo' : 'Upload photo'}
      </button>
      {preview || remove
        ? <button type="button" disabled={disabled} onClick={reset}>{remove ? <RotateCcw size={15} /> : <X size={15} />} Undo</button>
        : existing && <button type="button" className={styles.remove} disabled={disabled}
            onClick={() => setRemove(true)}><Trash2 size={15} /> Remove</button>}
    </div>
  </div>;
}
