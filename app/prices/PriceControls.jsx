'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Layers, Plus, X } from 'lucide-react';
import styles from './prices.module.css';

export function PriceCatalogue({ children }) {
  const catalogue = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.toggleAttribute('data-visible', entry.isIntersecting);
      }
    });
    catalogue.current.querySelectorAll(`.${styles.paths}`).forEach((path) => observer.observe(path));
    return () => observer.disconnect();
  }, [children]);

  return <div ref={catalogue} className={styles.catalogue}>{children}</div>;
}

export function CategoryIndex({ items, label }) {
  const [active, setActive] = useState(items[0].id);
  const links = useRef(null);

  useEffect(() => {
    const sections = items.map(({ id }) => document.getElementById(id));
    let frame;
    function update() {
      if (!links.current) return;
      // Match the sticky header and the additional mobile category picker.
      const threshold = links.current.clientWidth ? 112 : 168;
      const current = sections.findLast((section) => section?.getBoundingClientRect().top <= threshold);
      setActive(current?.id ?? items[0].id);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [items]);

  useEffect(() => {
    const list = links.current;
    const link = list.querySelector('[aria-current]');
    if (!link || !list.clientHeight) return;
    if (link.offsetTop < list.scrollTop) list.scrollTop = link.offsetTop;
    else if (link.offsetTop + link.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = link.offsetTop + link.offsetHeight - list.clientHeight;
    }
  }, [active]);

  return <nav className={styles.index} aria-label={label}>
    <span className={styles.indexTitle}>{label}</span>
    <div ref={links} className={styles.links}>
      {items.map(({ id, label: name, count, icon }) => (
        <a key={id} href={`#${encodeURIComponent(id)}`} aria-current={active === id ? 'location' : undefined}>
          {icon}<span>{name}</span>{count != null && <small>{count}</small>}
        </a>
      ))}
    </div>
    <label className={styles.picker}>
      <Layers size={17} aria-hidden="true" />
      <select aria-label={label} value={active} onChange={(event) => {
        const id = event.target.value;
        const hash = `#${encodeURIComponent(id)}`;
        if (location.hash === hash) document.getElementById(id)?.scrollIntoView();
        else location.hash = hash;
      }}>
        {items.map(({ id, label: name, count }) => (
          <option key={id} value={id}>{name}{count != null ? ` (${count})` : ''}</option>
        ))}
      </select>
      <ChevronDown size={18} aria-hidden="true" />
    </label>
  </nav>;
}

export function PlanDetails({ name, children, action }) {
  const ref = useRef(null);
  const body = useRef(null);
  const title = useId();
  function open() {
    ref.current.showModal();
    body.current.scrollTop = 0;
  }
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={`More details for ${name}`}
      className={styles.more} onClick={open}>
      <Plus size={16} aria-hidden="true" />More details
    </button>
    <dialog ref={ref} className={styles.dialog} aria-labelledby={title}
      onClick={(event) => { if (event.target === ref.current) ref.current.close(); }}>
      <div className={styles.panel}>
        <div className={styles.detailHeader}>
          <h3 id={title}>{name}</h3>
          <button type="button" aria-label="Close details" onClick={() => ref.current.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.detailBody} ref={body} tabIndex={0} role="region" aria-labelledby={title}>
          {children}
        </div>
        <div className={styles.detailFooter}>{action}</div>
      </div>
    </dialog>
  </>;
}
