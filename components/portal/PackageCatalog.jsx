'use client';

import { RefreshScope, useRefreshState } from './PortalRefresh';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownUp, ArrowRight, ArrowUpRight, CalendarClock, Check, ChevronDown, Clock3, CreditCard,
  Download, FilePlus2, Gift, Headphones, Layers3, LayoutGrid, List, LoaderCircle, PackageOpen, Pencil, Plus,
  ReceiptText, RefreshCw, Search, SlidersHorizontal, Star, Trash2, X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { filterPackages, packageCatalogue, packagePriceLabel } from '@/lib/package-catalog.mjs';
import { paymentTerms, specialOffers } from '@/data/pricing';
import PortalAlert, { usePortalConfirm } from './PortalAlert';
import PackageArtwork from './PackageArtwork';
import PackageEditor from './PackageEditor';
import styles from './PackageCatalog.module.css';

const defaults = { category: '', billing: '', query: '', order: 'catalogue' };
const schedules = [
  ['delivery', 'Delivery', Clock3], ['minimumDuration', 'Minimum term', CalendarClock],
  ['completionTime', 'Project timeline', CalendarClock], ['support', 'Support', Headphones],
];
const count = (n, singular, plural = singular + 's') => n + ' ' + (n === 1 ? singular : plural);

function Price({ plan }) {
  const { amount, period } = packagePriceLabel(plan);
  return <div className={styles.price}>
    <strong>{amount}</strong><span>{period}</span>
  </div>;
}

function Features({ items }) {
  return <ul className={styles.features}>{items.map((feature, index) =>
    <li key={index}><Check aria-hidden="true" size={15} strokeWidth={2.4} /><span>{feature}</span></li>)}</ul>;
}

function PackageDetails({ entry: { plan, group }, onEdit, onQuote }) {
  const facts = [...schedules, ['taxRate', 'Tax rate', ReceiptText]];
  return <>
    <header className={styles.detailHeading}>
      <span>{group.title}</span>
      <h2 id="package-dialog-title">{plan.name}</h2>
      <Price plan={plan} />
      {plan.suitableFor && <p>Suitable for {plan.suitableFor}</p>}
    </header>
    <div className={styles.detailBody}>
      <dl className={styles.facts}>{facts.map(([key, label, Icon]) => {
        const value = key === 'taxRate' ? (plan.taxRate ?? 18) + '%' : plan[key];
        return value && <div key={key}><dt><Icon size={15} />{label}</dt><dd>{value}</dd></div>;
      })}</dl>
      {plan.note && <section className={styles.note}><h3>Package note</h3><p>{plan.note}</p></section>}
      {!!plan.features?.length && <section><h3>Included features <span>{plan.features.length}</span></h3><Features items={plan.features} /></section>}
      {!!plan.benefits?.length && <section><h3>Benefits</h3><Features items={plan.benefits} /></section>}
      {plan.reporting && <section><h3>Reporting</h3><p>{plan.reporting}</p></section>}
      <section><h3>Terms &amp; conditions</h3><p>{plan.termsAndConditions || plan.terms || 'No terms specified.'}</p></section>
    </div>
    <footer className={styles.dialogActions}>
      {onEdit && <button type="button" onClick={() => onEdit(plan)}><Pencil size={15} /> Edit package</button>}
      {onQuote && <button type="button" className={styles.primary} onClick={() => onQuote(plan)}><FilePlus2 size={16} /> Create quote</button>}
    </footer>
  </>;
}

function PackageDialog({ children, onClose, editing }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className={styles.dialog} data-editing={editing} ref={dialog} aria-labelledby="package-dialog-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (!editing && event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialogInner}>
      <button className={styles.close} type="button" aria-label="Close" onClick={onClose}><X size={19} /></button>
      {children}
    </div>
  </dialog>;
}

function PackageCard({ entry, onView, onEdit, onDelete, onQuote, deletingId }) {
  const { plan, group, tone, variant } = entry;
  const deleting = deletingId === plan._id;
  const features = plan.features || [];
  const timings = schedules.filter(([key]) => plan[key]);
  return <article className={styles.card} data-tone={tone} aria-label={plan.name}>
    <div className={styles.cover}>
      <PackageArtwork category={group.key} variant={variant} />
      <span className={styles.category}>{group.title}</span>
      {(plan.badge || plan.isCustom) && <span className={styles.badge}>
        <Star size={12} fill="currentColor" />{plan.badge || 'Custom'}
      </span>}
    </div>
    <div className={styles.description}>
      <h2><button type="button" disabled={deleting} onClick={() => onView(entry)}>{plan.name}</button></h2>
      <Price plan={plan} />
      <div className={styles.timings}>
        {timings.slice(0, 2).map(([key, label, Icon]) =>
          <span key={key} title={label}><Icon size={14} /><span>{plan[key]}</span></span>)}
        {!timings.length && <span><ReceiptText size={14} />{plan.taxRate ?? 18}% tax</span>}
      </div>
    </div>
    <div className={styles.highlights}>
      <Features items={features.slice(0, 3)} />
      {features.length > 3 && <button type="button" disabled={deleting} onClick={() => onView(entry)}>
        + {count(features.length - 3, 'more feature')}</button>}
    </div>
    <div className={styles.cardActions}>
      <button type="button" className={styles.view} disabled={deleting} onClick={() => onView(entry)}>View details <ArrowRight size={15} /></button>
      {onEdit ? <div>
        <button type="button" aria-label={'Edit ' + plan.name} title="Edit package" disabled={Boolean(deletingId)} onClick={() => onEdit(plan)}><Pencil size={16} /></button>
        <button type="button" className={styles.delete} aria-label={'Delete ' + plan.name} title="Delete package" disabled={Boolean(deletingId)} onClick={() => onDelete(plan)}>
          {deleting ? <LoaderCircle className="animate-spin" size={16} /> : <Trash2 size={16} />}
        </button>
      </div> : onQuote && <button className={styles.quote} type="button" onClick={() => onQuote(plan)}><FilePlus2 size={15} /> Create quote</button>}
    </div>
  </article>;
}

function TermsAndOffers() {
  return <div className={styles.extras}>
    <details><summary><CreditCard size={18} />Payment terms<ChevronDown size={16} /></summary>
      <dl>{paymentTerms.map(({ project, terms }) => <div key={project}><dt>{project}</dt><dd>{terms}</dd></div>)}</dl>
    </details>
    <details><summary><Gift size={18} />Current offers<ChevronDown size={16} /></summary>
      <Features items={specialOffers} />
    </details>
  </div>;
}

export default function PackageCatalog({ isAdmin = false, isEmployee = false, onQuote }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [packages, setPackages] = useState([]);
  const [filters, setFilters] = useRefreshState('packages.filters', defaults);
  const [view, setView] = useRefreshState('packages.view', 'grid');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [selection, setDialog] = useRefreshState('packages.dialog', null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [exporting, setExporting] = useState(false);
  const { plans, categories, billingTypes } = useMemo(() => packageCatalogue(packages), [packages]);
  const entry = selection?.id ? plans.find(({ plan }) => plan._id === selection.id) : null;
  const canOpen = selection?.mode === 'create' ? isAdmin || isEmployee
    : entry && (selection.mode === 'view' || isAdmin);
  const dialog = !loading && !loadError && canOpen ? selection : null;
  const populated = categories.filter((group) => group.plans.length);
  const results = useMemo(() => filterPackages(plans, filters), [plans, filters]);
  const filtered = Boolean(filters.category || filters.billing || filters.query);
  const changeFilter = (key, value) => setFilters((previous) => ({ ...previous, [key]: value }));
  const edit = isAdmin ? (plan) => setDialog({ mode: 'edit', id: plan._id }) : null;

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await apiRequest('/packages', { cache: 'no-store' });
      setPackages(result.packages);
    } catch (err) {
      setLoadError(err.message || 'Unable to load packages. Please try again.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadPackages(); }, [loadPackages]);

  const exportPackages = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const pdf = await apiRequest('/packages/export.pdf', { cache: 'no-store', responseType: 'blob' });
      if (!pdf.size || pdf.type?.split(';')[0] !== 'application/pdf') throw new Error();
      const url = URL.createObjectURL(pdf);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Beltus-Packages.pdf';
      link.click();
    } catch (err) {
      setError(err.status === 403 ? 'Your account does not have permission to export the catalogue.'
        : err.status === 404 ? 'There are no packages to export.' : 'Could not export the catalogue. Please try again.');
    } finally { setExporting(false); }
  };

  const savePackage = async (payload) => {
    if (saving) return;
    setSaving(true);
    const id = dialog.id;
    try {
      const result = await apiRequest(id ? '/packages/' + id : '/packages', { method: id ? 'PATCH' : 'POST', body: payload });
      const saved = result.package;
      const next = id ? packages.map((item) => item._id === id ? saved : item) : [...packages, saved];
      setPackages(next);
      if (!filterPackages(packageCatalogue(next).plans, filters).some(({ plan }) => plan._id === saved._id)) {
        setFilters(defaults);
      }
      setDialog(null);
      setNotice(saved.name + (id ? ' was updated.' : ' was added to the catalogue.'));
    } catch (err) {
      setError(err.fields?.[0]?.message || err.message || 'Could not save the package.');
    } finally { setSaving(false); }
  };

  const deletePackage = async (plan) => {
    if (deletingId || !await confirmAction({
      tone: 'delete', title: 'Delete package?', actionLabel: 'Delete package',
      message: 'Permanently remove “' + plan.name + '” from the catalogue and public pricing page? This cannot be undone.',
    })) return;
    setDeletingId(plan._id);
    try {
      await apiRequest('/packages/' + plan._id, { method: 'DELETE' });
      const next = packages.filter((item) => item._id !== plan._id);
      setPackages(next);
      const remaining = packageCatalogue(next).plans;
      setFilters((current) => filterPackages(remaining, current).length ? current : defaults);
      setNotice(plan.name + ' was deleted.');
    } catch (err) { setError(err.message || 'Could not delete this package.'); }
    finally { setDeletingId(''); }
  };

  return <div className={styles.catalog}>
    {confirmation}
    <PortalAlert message={error} title={dialog ? 'Package could not be saved' : 'Package request failed'} onDismiss={() => setError('')} />
    <PortalAlert tone="success" message={notice} onDismiss={() => setNotice('')} />
    <header className={styles.heading}>
      <div>
        <h1>Packages</h1>
        <p>{loading ? 'Loading catalogue…' : loadError ? 'Service catalogue' : count(packages.length, 'package') + ' across ' + count(populated.length, 'category', 'categories')}</p>
      </div>
      <div className={styles.actions}>
        <Link href="/prices" target="_blank" rel="noopener noreferrer">Public pricing <ArrowUpRight size={15} /></Link>
        {(isAdmin || isEmployee) && <>
          <button type="button" onClick={exportPackages} disabled={loading || !packages.length || exporting || Boolean(deletingId)}
            aria-busy={exporting} title="Download all packages, including those hidden by filters">
            {exporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
            {exporting ? 'Exporting…' : 'Export PDF'}
          </button>
          <button className={styles.primary} type="button" disabled={loading || Boolean(loadError || deletingId)}
            onClick={() => setDialog({ mode: 'create' })}><Plus size={17} /> Add package</button>
        </>}
      </div>
    </header>
    {!loadError && <section className={styles.tools} aria-label="Package filters">
      <div className={styles.toolbar}>
        <div className={styles.search}><Search size={18} />
          <input value={filters.query} onChange={(e) => changeFilter('query', e.target.value)} placeholder="Search packages or features" aria-label="Search packages" />
          {filters.query && <button type="button" aria-label="Clear search" onClick={() => changeFilter('query', '')}><X size={16} /></button>}
        </div>
        <label><SlidersHorizontal size={15} />
          <select aria-label="Billing type" value={filters.billing} onChange={(e) => changeFilter('billing', e.target.value)}>
            <option value="">All billing types</option>
            {billingTypes.map((type) => <option key={type}>{type}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <label><ArrowDownUp size={15} />
          <select aria-label="Sort packages" value={filters.order} onChange={(e) => changeFilter('order', e.target.value)}>
            <option value="catalogue">Catalogue order</option>
            <option value="ascending">Price low to high</option>
            <option value="descending">Price high to low</option>
            <option value="name">Name A–Z</option>
          </select><ChevronDown size={15} />
        </label>
        <label className={styles.compactCategory}><Layers3 size={16} />
          <select aria-label="Package category" value={filters.category} onChange={(e) => changeFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {populated.map(({ key, title }) => <option key={key} value={key}>{title}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <div className={styles.viewSwitch} role="group" aria-label="Package view">
          {[[LayoutGrid, 'grid'], [List, 'list']].map(([Icon, mode]) => <button type="button" key={mode}
            aria-label={mode === 'grid' ? 'Grid view' : 'List view'} title={mode === 'grid' ? 'Grid view' : 'List view'}
            aria-pressed={view === mode} onClick={() => setView(mode)}><Icon size={17} /></button>)}
        </div>
      </div>
      <div className={styles.filters} role="group" aria-label="Package categories">
        <button type="button" aria-pressed={!filters.category} onClick={() => changeFilter('category', '')}>All packages</button>
        {populated.map(({ key, label }) => <button type="button" key={key} aria-pressed={filters.category === key}
          onClick={() => changeFilter('category', key)}>{label}</button>)}
      </div>
      {filtered && <div className={styles.matches}>
        <span role="status">{count(results.length, 'package')} found</span>
        <button type="button" onClick={() => setFilters(defaults)}>Clear filters <X size={13} /></button>
      </div>}
    </section>}
    {loading ? <div className={styles.empty} role="status"><LoaderCircle size={26} className="animate-spin" />Loading packages…</div>
      : loadError ? <div className={styles.empty} role="alert"><PackageOpen /><h2>Packages unavailable</h2><p>{loadError}</p>
        <button type="button" onClick={loadPackages}><RefreshCw size={15} /> Retry</button></div>
      : !results.length ? <section className={styles.empty}><PackageOpen size={32} />
        <h2>{packages.length ? 'No matching packages' : 'No packages yet'}</h2>
        <p>{packages.length ? 'Try another search or clear the filters.' : 'Select Add package to create your first package.'}</p>
      </section>
      : <section className={view === 'grid' ? styles.grid : styles.list} aria-label="Package catalogue">
        {results.map((entry) => <PackageCard key={entry.plan._id} entry={entry} onView={(selected) => setDialog({ mode: 'view', id: selected.plan._id })}
          onEdit={edit} onDelete={deletePackage} deletingId={deletingId} onQuote={onQuote} />)}
      </section>}
    <TermsAndOffers />
    {dialog && <PackageDialog key={dialog.mode} editing={dialog.mode !== 'view'} onClose={() => { if (!saving) setDialog(null); }}>
      {dialog.mode === 'view' ? <PackageDetails entry={entry} onEdit={deletingId ? null : edit} onQuote={onQuote} />
        : <RefreshScope name={'package:' + (dialog.id || 'new')}>
          <PackageEditor plan={entry?.plan} categories={categories} category={filters.category} packages={packages}
            onSave={savePackage} saving={saving} onCancel={() => setDialog(null)} />
        </RefreshScope>}
    </PackageDialog>}
  </div>;
}
