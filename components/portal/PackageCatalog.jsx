'use client';

import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BadgeCheck, Building2, Check, CreditCard, Download, Gift, Globe2, LoaderCircle, Megaphone, Plus, Search, ShoppingBag, Sparkles, Target, Trash2, X, Pencil } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { builtInCategoryOptions, optionKey } from '@/backend/src/config/package-categories.mjs';

const builtInGroups = [
  { id: 'websites', categories: ['websites'], label: 'Websites', title: 'Website development', icon: Globe2, description: 'Responsive business websites with delivery and support clearly scoped.' },
  { id: 'ecommerce', categories: ['ecommerce'], label: 'E-Commerce', title: 'E-commerce stores', icon: ShoppingBag, description: 'Online stores with payment, catalogue and order management tools.' },
  { id: 'seo', categories: ['seo'], label: 'SEO', title: 'Search engine optimization', icon: Search, description: 'Monthly search programmes with a minimum engagement period.' },
  { id: 'marketing', categories: ['marketing'], label: 'Marketing', title: 'Digital marketing', icon: Megaphone, description: 'Social media, creative production and campaign management.' },
  { id: 'leads', categories: ['leads'], label: 'Lead generation', title: 'Lead generation', icon: Target, description: 'Campaigns and funnels designed to bring in qualified enquiries.' },
  { id: 'software', categories: ['school', 'software'], label: 'Software', title: 'Business software', icon: Building2, description: 'School management software and custom ERP or CRM projects.' },
  { id: 'amc', categories: ['amc'], label: 'AMC & support', title: 'Annual maintenance', icon: BadgeCheck, description: 'Ongoing technical care, security updates and support.' },
];
const builtInCategoryKeys = new Set(builtInCategoryOptions.map(([value]) => value));
const defaultTermsForCategory = (category) => ['websites', 'ecommerce'].includes(category) ? '50% Advance + 50% Before Delivery'
  : ['seo', 'marketing', 'leads'].includes(category) ? 'Monthly Advance Payment'
    : ['school', 'software'].includes(category) ? '40% Advance + 40% Midway + 20% Final' : category === 'amc' ? 'Annual Advance Payment' : '';
const priceTypeField = {
  name: 'priceType',
  label: 'Price type',
  options: ['One-time', 'Monthly', 'Quarterly', 'Annual', 'Custom project'],
};
const standardDeliveryOptions = ['1-3 Days', '3-5 Days', '7-10 Days', '15-20 Days', '20-30 Days', '30-45 Days'];
const scheduleFields = [
  { name: 'minimumDuration', label: 'Minimum duration', options: ['1 Month', '3 Months', '6 Months', '12 Months'] },
  { name: 'completionTime', label: 'Project timeline', options: ['1-2 Weeks', '2-4 Weeks', '30-45 Days', '45-60 Days', '60-90 Days', '60-120 Days'] },
  { name: 'support', label: 'Included support', options: ['30 Days Free Support', '3 Months', '3 Months Free Support', '6 Months', '6 Months Free Support', '1 Year'] },
];
const emptyForm = { category: 'websites', customCategory: '', customDelivery: '', name: '', price: '', priceType: 'One-time', taxRate: '18', termsAndConditions: defaultTermsForCategory('websites'), delivery: '', minimumDuration: '', completionTime: '', support: '', suitableFor: '', badge: '', reporting: '', note: '', features: '', benefits: '' };
const paymentTerms = [
  { project: 'Website Projects', terms: '50% Advance + 50% Before Delivery' },
  { project: 'SEO/Digital Marketing', terms: 'Monthly Advance Payment' },
  { project: 'Custom Software', terms: '40% Advance + 40% Midway + 20% Final' },
  { project: 'AMC', terms: 'Annual Advance Payment' },
];
const specialOffers = [
  '5% Discount on 6-Month Contracts', '10% Discount on Annual Contracts', 'Free Business Consultation',
  'Free Website Audit for New Clients', 'Priority Support for Annual Plans',
];

function packagePriceAmount(price) {
  const label = String(price ?? '').trim();
  if (/^free$/i.test(label)) return 0;
  const amount = label.match(/(?:₹|\bINR\b|\bRs\.?)\s*(\d[\d,]*(?:\.\d+)?)/i)?.[1]
    ?? label.match(/^(?:(?:starting (?:price|at)|from)\s*:?\s*)?(\d[\d,]*(?:\.\d+)?)/i)?.[1];
  return amount === undefined ? null : Number(amount.replaceAll(',', ''));
}

export default function PackageCatalog({ isAdmin = false, isEmployee = false }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [packages, setPackages] = useState([]);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [priceOrder, setPriceOrder] = useState('catalogue');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest('/packages', { cache: 'no-store' });
      setPackages(result.packages || []);
    } catch (loadError) {
      setError(loadError.message || 'Could not load packages from MongoDB. Check that the CRM backend is running.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadPackages(); }, [loadPackages]);

  const exportPackages = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const pdf = await apiRequest('/packages/export.pdf', { cache: 'no-store', responseType: 'blob' });
      if (!pdf.size || pdf.type?.split(';')[0] !== 'application/pdf') throw new Error();
      const url = URL.createObjectURL(pdf);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Beltus-Packages.pdf';
      link.click();
    } catch (error) {
      setExportError(error.status === 403 ? 'Your account does not have permission to export the catalogue.'
        : error.status === 404 ? 'There are no packages to export.'
          : 'Could not download the package catalogue. Please try exporting again.');
    } finally { setExporting(false); }
  };

  const customCategories = useMemo(() => {
    const labels = new Map();
    for (const plan of packages) {
      const key = optionKey(plan.category);
      if (!builtInCategoryKeys.has(key) && !labels.has(key)) labels.set(key, plan.category);
    }
    return [...labels].sort(([, first], [, second]) => first.localeCompare(second));
  }, [packages]);

  const deliveryOptionsByKey = new Map(standardDeliveryOptions.map((value) => [optionKey(value), value]));
  for (const { delivery } of packages) {
    if (delivery && !deliveryOptionsByKey.has(optionKey(delivery))) deliveryOptionsByKey.set(optionKey(delivery), delivery);
  }
  if (form.delivery) deliveryOptionsByKey.set(optionKey(form.delivery), form.delivery);
  const deliveryOptions = [...deliveryOptionsByKey.values()];
  const categoryOptions = [...builtInCategoryOptions, ...customCategories.map(([, label]) => [label, label])];
  const groups = useMemo(() => [
    ...builtInGroups,
    ...customCategories.map(([key, label]) => ({ id: `custom:${key}`, categories: [key], label, title: label, icon: Building2 })),
  ], [customCategories]);

  const visibleGroups = useMemo(() => {
    const search = query.trim().toLowerCase();
    const orderedPackages = priceOrder === 'catalogue' ? packages : packages
      .map((plan) => ({ plan, amount: packagePriceAmount(plan.price) }))
      .sort((first, second) => {
        if (first.amount === null || second.amount === null) {
          return Number(first.amount === null) - Number(second.amount === null);
        }
        return priceOrder === 'ascending' ? first.amount - second.amount : second.amount - first.amount;
      })
      .map(({ plan }) => plan);

    return groups
      .filter((group) => category === 'all' || group.id === category)
      .map((group) => ({
        ...group,
        plans: orderedPackages.filter((plan) => group.categories.includes(optionKey(plan.category)) &&
          `${plan.name} ${plan.price} ${plan.features.join(' ')} ${group.label}`.toLowerCase().includes(search)),
      }))
      .filter((group) => group.plans.length);
  }, [category, groups, packages, priceOrder, query]);

  const savePackage = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const { category: selectedCategory, customCategory, customDelivery, ...fields } = form;
    const typedCategory = customCategory.normalize('NFC').trim().replace(/\s+/g, ' ');
    const matchingCategory = categoryOptions.find(([value, label]) =>
      [value, label].some((option) => optionKey(option) === optionKey(typedCategory)));
    const savedCategory = selectedCategory || matchingCategory?.[0] || typedCategory;
    const typedDelivery = customDelivery?.normalize('NFC').trim().replace(/\s+/g, ' ') || '';
    const savedDelivery = fields.delivery ?? deliveryOptions.find((value) => optionKey(value) === optionKey(typedDelivery)) ?? typedDelivery;
    const payload = { ...fields, delivery: savedDelivery, category: savedCategory, features: form.features.split('\n').map((item) => item.trim()).filter(Boolean), benefits: form.benefits.split('\n').map((item) => item.trim()).filter(Boolean) };
    try {
      const result = editingPlan
        ? await apiRequest(`/packages/${editingPlan._id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : await apiRequest('/packages', { method: 'POST', body: JSON.stringify(payload) });
      setPackages((current) => editingPlan
        ? current.map((item) => item._id === result.package._id ? result.package : item)
        : [...current, result.package]);
      setCategory('all');
      setShowForm(false);
      setEditingPlan(null);
      setForm(emptyForm);
      setNotice(`${result.package.name} was ${editingPlan ? 'updated' : 'saved'} in MongoDB.`);
    } catch (saveError) { setError(saveError.fields?.[0]?.message || saveError.message || `Could not ${editingPlan ? 'update' : 'create'} this package.`); }
    finally { setSaving(false); }
  };

  const deletePackage = async (plan) => {
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete package?', actionLabel: 'Delete package',
      message: `Permanently remove “${plan.name}” from the package catalogue? This cannot be undone.`,
    }))) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/packages/${plan._id}`, { method: 'DELETE' });
      setPackages((current) => current.filter((item) => item._id !== plan._id));
      setNotice(`${plan.name} was deleted.`);
    } catch (deleteError) { setError(deleteError.message || 'Could not delete this package.'); }
  };

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value, ...(name === 'category' && !editingPlan ? { termsAndConditions: defaultTermsForCategory(value) } : {}) }));
  };
  const renderPackageSelect = ({ name, label, options }) => {
    const required = name === priceTypeField.name;
    const values = new Set([...options, ...packages.map((plan) => plan[name]).filter(Boolean)]);
    if (form[name]) values.add(form[name]);

    return <label key={name}>{label}
      <select name={name} value={form[name]} onChange={updateForm} required={required}>
        {!required && <option value="">Not specified</option>}
        {[...values].map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>;
  };
  const openCreate = () => { setError(''); setEditingPlan(null); setForm(emptyForm); setShowForm(true); };
  const openEdit = (plan) => {
    setError(''); setNotice(''); setEditingPlan(plan);
    const selectedCategory = categoryOptions.find(([value]) => optionKey(value) === optionKey(plan.category))?.[0];
    setForm({ ...emptyForm, ...plan, delivery: plan.delivery || '', category: selectedCategory ?? '', customCategory: selectedCategory ? '' : plan.category, taxRate: String(plan.taxRate ?? 18), termsAndConditions: plan.termsAndConditions ?? plan.terms ?? defaultTermsForCategory(plan.category), features: (plan.features || []).join('\n'), benefits: (plan.benefits || []).join('\n') });
    setShowForm(true);
  };
  const packageCount = packages.length;

  return <>
    <div className="crm-page-heading crm-packages-heading">
      <div><div className="crm-eyebrow">SERVICES & PRICING</div><h1>Packages</h1><p>{isAdmin ? 'Manage the service catalogue shared with your team.' : 'Browse current Beltus service packages, inclusions and payment terms.'}</p></div>
      <div className="crm-package-heading-actions">
        {(isAdmin || isEmployee) && <>
          <button className="crm-primary-button" type="button" onClick={openCreate}><Plus size={15} /> Add package</button>
          <button type="button" className="crm-secondary-button crm-package-export" onClick={exportPackages}
            disabled={loading || !packageCount || exporting} aria-busy={exporting} title="Download all packages, including those hidden by filters">
            {exporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
            {exporting ? 'Exporting…' : 'Export PDF'}
          </button>
        </>}
        <Link className="crm-secondary-button" href="/prices">Public Prices page <ArrowUpRight size={14} /></Link>
      </div>
    </div>
    {confirmation}
    <PortalAlert message={exportError} title="Export unavailable" onDismiss={() => setExportError('')} />
    <PortalAlert tone="success" message={notice} onDismiss={() => setNotice('')} />
    <PortalAlert message={error} title={showForm ? 'Package could not be saved' : 'Package update failed'}
      onDismiss={() => setError('')} onRetry={showForm ? undefined : loadPackages} />
    <section className="crm-panel crm-full-panel">
      <div className="crm-package-toolbar">
        <div><h2>Package catalogue <span className="crm-count-pill">{packageCount}</span></h2></div>
        <div className="crm-package-controls">
          <label className="crm-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search packages…" aria-label="Search packages" /></label>
          <label className="crm-package-sort">
            <span>Sort by price</span>
            <select value={priceOrder} onChange={(event) => setPriceOrder(event.target.value)}>
              <option value="catalogue">Catalogue order</option>
              <option value="ascending">Low to high</option>
              <option value="descending">High to low</option>
            </select>
          </label>
        </div>
      </div>
      <div className="crm-package-filters" role="tablist" aria-label="Package categories">
        {[{ id: 'all', label: 'All packages' }, ...groups.map(({ id, label }) => ({ id, label }))].map((item) => <button key={item.id} type="button" role="tab" aria-selected={category === item.id} className={`crm-package-filter ${category === item.id ? 'active' : ''}`} onClick={() => setCategory(item.id)}>{item.label}</button>)}
      </div>
    </section>

    {loading ? <section className="crm-panel crm-package-no-results">Loading package catalogue…</section> : visibleGroups.length ? visibleGroups.map((group) => {
      const Icon = group.icon;
      return <section className="crm-package-section" key={group.id}>
        <div className="crm-package-section-heading"><span className="crm-package-icon"><Icon size={18} /></span><div><h2>{group.title}</h2>{group.description && <p>{group.description}</p>}</div></div>
        <div className="crm-package-grid">{group.plans.map((plan) => <article className="crm-panel crm-package-card" key={plan._id}>
          <div className="crm-package-card-top"><span className="crm-package-type">{plan.priceType}</span><span className="crm-package-card-actions">{plan.isCustom && <span className="crm-package-badge"><Sparkles size={12} />New</span>}{plan.badge && <span className="crm-package-badge">{plan.badge}</span>}{isAdmin && <><button className="crm-package-edit" type="button" onClick={() => openEdit(plan)} aria-label={`Edit ${plan.name}`} title="Edit package"><Pencil size={14} /></button><button className="crm-package-delete" type="button" onClick={() => void deletePackage(plan)} aria-label={`Delete ${plan.name}`} title="Delete package"><Trash2 size={14} /></button></>}</span></div>
          <h3>{plan.name}</h3><strong className="crm-package-price">{plan.price}</strong>
          <div className="crm-package-facts">{(plan.delivery ? [['Delivery', plan.delivery]] : []).concat(plan.minimumDuration ? [['Minimum term', plan.minimumDuration]] : []).concat(plan.completionTime ? [['Project timeline', plan.completionTime]] : []).concat(plan.support ? [['Support', plan.support]] : []).map(([label, value]) => <span key={label}><small>{label}</small><b>{value}</b></span>)}</div>
          {plan.suitableFor && <p className="crm-package-suitable">Suitable for: {plan.suitableFor}</p>}
          {plan.note && <p className="crm-package-note">{plan.note}</p>}
          <ul className="crm-package-features">{plan.features.map((feature, index) => <li key={`${feature}-${index}`}><Check size={14} />{feature}</li>)}</ul>
          {plan.reporting && <p className="crm-package-note">{plan.reporting}</p>}
          {plan.benefits?.length > 0 && <div className="crm-package-benefits"><strong>Benefits</strong><p>{plan.benefits.join(' · ')}</p></div>}
        </article>)}</div>
      </section>;
    }) : <section className="crm-panel crm-package-no-results">{error ? 'The saved packages could not be loaded.' : `No packages match “${query}”. Try another search or category.`}</section>}

    <section className="crm-package-bottom-grid">
      <article className="crm-panel crm-package-info"><div className="crm-package-info-title"><CreditCard size={17} /><div><h2>Payment terms</h2><p>Standard terms by service type.</p></div></div><div className="crm-package-terms">{paymentTerms.map((item) => <div key={item.project}><strong>{item.project}</strong><span>{item.terms}</span></div>)}</div></article>
      <article className="crm-panel crm-package-info"><div className="crm-package-info-title"><Gift size={17} /><div><h2>Current offers</h2><p>Available incentives for eligible clients.</p></div></div><ul className="crm-package-offers">{specialOffers.map((offer) => <li key={offer}><Check size={14} />{offer}</li>)}</ul></article>
    </section>
    <div className="crm-local-note"><BadgeCheck size={15} /><span>Package catalogue is loaded from MongoDB.</span><Link href="/prices">View public Prices page <ArrowUpRight size={13} /></Link></div>

    {showForm && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-package-modal" role="dialog" aria-modal="true" aria-labelledby="package-form-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">PACKAGE CATALOGUE</div><h2 id="package-form-title">{editingPlan ? `Edit ${editingPlan.name}` : 'Add a package'}</h2><p>{editingPlan ? 'Update the package details saved in MongoDB.' : 'Enter the package details. It will be saved to MongoDB.'}</p></div><button className="crm-icon-button" type="button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div>
      <form className="crm-contact-form" onSubmit={savePackage}>
        <div className="crm-package-category-field">
          <label>Category<select name="category" value={form.category} onChange={updateForm}>
            {categoryOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            <option value="">Other (add a category)</option>
          </select></label>
          {!form.category && <label>New category name<input name="customCategory" required maxLength="80" value={form.customCategory} onChange={updateForm} placeholder="e.g. Cloud services" /></label>}
        </div>
        <label>Package name<input name="name" required minLength="2" maxLength="120" value={form.name} onChange={updateForm} placeholder="e.g. Business Growth Package" /></label>
        <label>Price<input name="price" required maxLength="100" value={form.price} onChange={updateForm} placeholder="e.g. ₹29,999 or ₹9,999/month" /></label>
        {renderPackageSelect(priceTypeField)}
        <label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" required value={form.taxRate} onChange={updateForm} /></label>
        <div className="crm-package-category-field">
          <label>Delivery time
            <select name="delivery" value={form.delivery === null ? 'custom' : `saved:${form.delivery}`}
              onChange={(event) => {
                const value = event.target.value;
                setForm((current) => ({ ...current, delivery: value === 'custom' ? null : value.slice('saved:'.length) }));
              }}>
              <option value="saved:">Not specified</option>
              {deliveryOptions.map((value) => (
                <option key={value} value={`saved:${value}`}>{value}</option>
              ))}
              <option value="custom">Others</option>
            </select>
          </label>
          {form.delivery === null && (
            <label>Custom delivery time
              <input name="customDelivery" required pattern=".*\S.*" maxLength={80}
                value={form.customDelivery} onChange={updateForm} placeholder="e.g. 5 business days" />
            </label>
          )}
        </div>
        {scheduleFields.map(renderPackageSelect)}
        <label>Badge<input name="badge" maxLength="60" value={form.badge} onChange={updateForm} placeholder="e.g. Popular (optional)" /></label>
        <label>Suitable for<input name="suitableFor" maxLength="300" value={form.suitableFor} onChange={updateForm} placeholder="Ideal businesses or teams" /></label>
        <label>Reporting<input name="reporting" maxLength="200" value={form.reporting} onChange={updateForm} placeholder="e.g. Monthly detailed report" /></label>
        <label className="crm-package-long-field">Terms & Conditions<textarea name="termsAndConditions" rows="3" maxLength="5000" value={form.termsAndConditions} onChange={updateForm} placeholder="Payment terms, delivery requirements, and other conditions" /></label>
        <label className="crm-package-long-field">Package note<textarea name="note" rows="3" maxLength="500" value={form.note} onChange={updateForm} placeholder="Optional conditions or important notes" /></label>
        <label className="crm-package-long-field">Included features <span>(one item per line)</span><textarea name="features" rows="4" maxLength="5000" value={form.features} onChange={updateForm} placeholder={'Responsive design\nContact form\nBasic SEO setup'} /></label>
        <label className="crm-package-long-field">Benefits <span>(optional, one item per line)</span><textarea name="benefits" rows="4" maxLength="2500" value={form.benefits} onChange={updateForm} placeholder={'More enquiries\nBetter online visibility'} /></label>
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => { setShowForm(false); setEditingPlan(null); }}>Cancel</button><button className="crm-primary-button" type="submit" disabled={saving}><Plus size={15} />{saving ? 'Saving…' : editingPlan ? 'Save changes' : 'Save package'}</button></div>
      </form>
    </section></div>}
  </>;
}
