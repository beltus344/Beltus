'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BadgeCheck, Building2, Check, CreditCard, Gift, Globe2, Megaphone, Plus, Search, ShoppingBag, Sparkles, Target, Trash2, X, Pencil } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';

const groups = [
  { id: 'websites', categories: ['websites'], label: 'Websites', title: 'Website development', icon: Globe2, description: 'Responsive business websites with delivery and support clearly scoped.' },
  { id: 'ecommerce', categories: ['ecommerce'], label: 'E-Commerce', title: 'E-commerce stores', icon: ShoppingBag, description: 'Online stores with payment, catalogue and order management tools.' },
  { id: 'seo', categories: ['seo'], label: 'SEO', title: 'Search engine optimization', icon: Search, description: 'Monthly search programmes with a minimum engagement period.' },
  { id: 'marketing', categories: ['marketing'], label: 'Marketing', title: 'Digital marketing', icon: Megaphone, description: 'Social media, creative production and campaign management.' },
  { id: 'leads', categories: ['leads'], label: 'Lead generation', title: 'Lead generation', icon: Target, description: 'Campaigns and funnels designed to bring in qualified enquiries.' },
  { id: 'software', categories: ['school', 'software'], label: 'Software', title: 'Business software', icon: Building2, description: 'School management software and custom ERP or CRM projects.' },
  { id: 'amc', categories: ['amc'], label: 'AMC & support', title: 'Annual maintenance', icon: BadgeCheck, description: 'Ongoing technical care, security updates and support.' },
];
const categoryOptions = [
  ['websites', 'Website development'], ['ecommerce', 'E-Commerce'], ['seo', 'SEO'], ['marketing', 'Digital marketing'],
  ['leads', 'Lead generation'], ['school', 'School software'], ['software', 'Custom software'], ['amc', 'AMC & support'],
];
const defaultTermsForCategory = (category) => ['websites', 'ecommerce'].includes(category) ? '50% Advance + 50% Before Delivery'
  : ['seo', 'marketing', 'leads'].includes(category) ? 'Monthly Advance Payment'
    : ['school', 'software'].includes(category) ? '40% Advance + 40% Midway + 20% Final' : 'Annual Advance Payment';
const emptyForm = { category: 'websites', name: '', price: '', priceType: 'One-time', taxRate: '18', termsAndConditions: defaultTermsForCategory('websites'), delivery: '', minimumDuration: '', completionTime: '', support: '', suitableFor: '', badge: '', reporting: '', note: '', features: '', benefits: '' };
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

export default function PackageCatalog({ isAdmin = false }) {
  const [packages, setPackages] = useState([]);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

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

  const visibleGroups = useMemo(() => groups
    .filter((group) => category === 'all' || group.id === category)
    .map((group) => ({ ...group, plans: packages.filter((plan) => group.categories.includes(plan.category) && `${plan.name} ${plan.price} ${plan.features.join(' ')} ${group.label}`.toLowerCase().includes(query.trim().toLowerCase())) }))
    .filter((group) => group.plans.length), [category, packages, query]);

  const savePackage = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const payload = { ...form, features: form.features.split('\n').map((item) => item.trim()).filter(Boolean), benefits: form.benefits.split('\n').map((item) => item.trim()).filter(Boolean) };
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
    } catch (saveError) { setError(saveError.message || `Could not ${editingPlan ? 'update' : 'create'} this package.`); }
    finally { setSaving(false); }
  };

  const deletePackage = async (plan) => {
    if (!window.confirm(`Permanently delete “${plan.name}” from the package catalogue?`)) return;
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
  const openCreate = () => { setError(''); setEditingPlan(null); setForm(emptyForm); setShowForm(true); };
  const openEdit = (plan) => {
    setError(''); setNotice(''); setEditingPlan(plan);
    setForm({ ...emptyForm, ...plan, taxRate: String(plan.taxRate ?? 18), termsAndConditions: plan.termsAndConditions ?? plan.terms ?? defaultTermsForCategory(plan.category), features: (plan.features || []).join('\n'), benefits: (plan.benefits || []).join('\n') });
    setShowForm(true);
  };
  const packageCount = packages.length;

  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">SERVICES & PRICING</div><h1>Packages</h1><p>{isAdmin ? 'Manage the service catalogue shared with your team.' : 'Browse current Beltus service packages, inclusions and payment terms.'}</p></div><div className="crm-package-heading-actions">{isAdmin && <button className="crm-primary-button" type="button" onClick={openCreate}><Plus size={15} /> Add package</button>}<Link className="crm-secondary-button" href="/prices">Public Prices page <ArrowUpRight size={14} /></Link></div></div>
    {notice && <div className="crm-employee-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
    {error && <div className="crm-package-error" role="alert">{error}<button type="button" onClick={() => void loadPackages()}>Retry</button></div>}
    <section className="crm-panel crm-full-panel">
      <div className="crm-package-toolbar"><div><h2>Package catalogue <span className="crm-count-pill">{packageCount}</span></h2><p>{loading ? 'Loading saved packages…' : 'Packages are saved in MongoDB and shared with the team.'}</p></div><label className="crm-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search packages…" aria-label="Search packages" /></label></div>
      <div className="crm-package-filters" role="tablist" aria-label="Package categories">
        {[{ id: 'all', label: 'All packages' }, ...groups.map(({ id, label }) => ({ id, label }))].map((item) => <button key={item.id} type="button" role="tab" aria-selected={category === item.id} className={`crm-package-filter ${category === item.id ? 'active' : ''}`} onClick={() => setCategory(item.id)}>{item.label}</button>)}
      </div>
    </section>

    {loading ? <section className="crm-panel crm-package-no-results">Loading package catalogue…</section> : visibleGroups.length ? visibleGroups.map((group) => {
      const Icon = group.icon;
      return <section className="crm-package-section" key={group.id}>
        <div className="crm-package-section-heading"><span className="crm-package-icon"><Icon size={18} /></span><div><h2>{group.title}</h2><p>{group.description}</p></div></div>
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
        <label>Category<select name="category" value={form.category} onChange={updateForm}>{categoryOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Package name<input name="name" required minLength="2" maxLength="120" value={form.name} onChange={updateForm} placeholder="e.g. Business Growth Package" /></label>
        <label>Price<input name="price" required maxLength="100" value={form.price} onChange={updateForm} placeholder="e.g. ₹29,999 or ₹9,999/month" /></label>
        <label>Price type<input name="priceType" required maxLength="50" value={form.priceType} onChange={updateForm} placeholder="One-time, Monthly, Annual…" /></label>
        <label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" required value={form.taxRate} onChange={updateForm} /></label>
        <label className="crm-form-wide">Terms & Conditions<textarea name="termsAndConditions" rows="4" maxLength="5000" value={form.termsAndConditions} onChange={updateForm} placeholder="Payment terms, delivery requirements, and other conditions" /></label>
        <label>Delivery time<input name="delivery" maxLength="80" value={form.delivery} onChange={updateForm} placeholder="e.g. 15-20 Days" /></label>
        <label>Minimum duration<input name="minimumDuration" maxLength="80" value={form.minimumDuration} onChange={updateForm} placeholder="e.g. 6 Months" /></label>
        <label>Project timeline<input name="completionTime" maxLength="80" value={form.completionTime} onChange={updateForm} placeholder="e.g. 45-60 Days" /></label>
        <label>Included support<input name="support" maxLength="100" value={form.support} onChange={updateForm} placeholder="e.g. 3 Months Free Support" /></label>
        <label>Badge<input name="badge" maxLength="60" value={form.badge} onChange={updateForm} placeholder="e.g. Popular (optional)" /></label>
        <label>Suitable for<input name="suitableFor" maxLength="300" value={form.suitableFor} onChange={updateForm} placeholder="Ideal businesses or teams" /></label>
        <label>Reporting<input name="reporting" maxLength="200" value={form.reporting} onChange={updateForm} placeholder="e.g. Monthly detailed report" /></label>
        <label className="crm-form-wide">Package note<textarea name="note" rows="2" maxLength="500" value={form.note} onChange={updateForm} placeholder="Optional conditions or important notes" /></label>
        <label className="crm-form-wide">Included features <span>(one item per line)</span><textarea name="features" rows="5" maxLength="5000" value={form.features} onChange={updateForm} placeholder={'Responsive design\nContact form\nBasic SEO setup'} /></label>
        <label className="crm-form-wide">Benefits <span>(optional, one item per line)</span><textarea name="benefits" rows="3" maxLength="2500" value={form.benefits} onChange={updateForm} placeholder={'More enquiries\nBetter online visibility'} /></label>
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => { setShowForm(false); setEditingPlan(null); }}>Cancel</button><button className="crm-primary-button" type="submit" disabled={saving}><Plus size={15} />{saving ? 'Saving…' : editingPlan ? 'Save changes' : 'Save package'}</button></div>
      </form>
    </section></div>}
  </>;
}
