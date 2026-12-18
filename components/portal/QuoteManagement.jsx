'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, CalendarDays, Check, Eye, Mail, Pencil, Plus, Printer, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import ClientForm, { clientFormPayload } from '@/components/portal/ClientForm';

const statuses = ['Draft', 'Sent', 'Accepted', 'Cancelled', 'Declined', 'Expired'];
const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0);
const dateInput = (value) => {
  const date = value ? new Date(value) : new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const dateLabel = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const senderName = (quote) => quote.sentByName || quote.createdByName || (quote.sentByRole === 'Employee' || quote.createdByRole === 'Employee' ? 'Employee' : 'Admin');
const senderEmail = (quote) => quote.sentByEmail || quote.createdByEmail || '';
const emptyItem = () => ({ title: '', description: '', quantity: '1', adjustmentPercent: '0', rate: '', taxable: true, packageId: '', packageName: '' });
const defaultForm = () => {
  const today = new Date();
  const valid = new Date(today);
  valid.setDate(valid.getDate() + 10);
  return { title: '', description: '', clientId: '', status: 'Draft', items: [emptyItem()], taxRate: '18', pricesIncludeTax: false, discountType: 'none', discountValue: '0', createdDate: dateInput(today), validUntil: dateInput(valid), terms: '' };
};
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function totalsFor(form) {
  const items = form.items.map((item) => {
    const rate = Number(item.rate || 0);
    const qty = Number(item.quantity || 0);
    const amount = Math.max(0, qty * rate * (1 + Number(item.adjustmentPercent || 0) / 100));
    return { ...item, amount: form.pricesIncludeTax && item.taxable && Number(form.taxRate) > 0 ? amount / (1 + Number(form.taxRate) / 100) : amount };
  });
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const taxable = items.filter((item) => item.taxable).reduce((sum, item) => sum + item.amount, 0);
  const discount = Math.min(subtotal, form.discountType === 'percent' ? subtotal * Math.min(Number(form.discountValue) || 0, 100) / 100 : form.discountType === 'fixed' ? Number(form.discountValue) || 0 : 0);
  const tax = taxable ? (taxable - (subtotal ? discount * taxable / subtotal : 0)) * (Number(form.taxRate) || 0) / 100 : 0;
  return { items, subtotal, discount, tax, total: subtotal - discount + tax };
}

function toForm(quote) {
  return {
    ...defaultForm(),
    title: quote.title || '', description: quote.description || '', clientId: quote.clientId,
    status: quote.status || 'Draft', taxRate: String(quote.taxRate ?? 18), pricesIncludeTax: Boolean(quote.pricesIncludeTax),
    discountType: quote.discountType || 'none', discountValue: String(quote.discountValue || 0),
    createdDate: dateInput(quote.createdDate), validUntil: dateInput(quote.validUntil), terms: quote.terms || '',
    items: (quote.items || []).map((item) => ({ ...item, quantity: String(item.quantity), adjustmentPercent: String(item.adjustmentPercent || 0), rate: String(item.rate), packageId: item.packageId || '', packageName: item.packageName || '' })),
  };
}

function printQuote(quote) {
  const itemRows = quote.items.map((item) => `<tr><td>${escapeHtml(item.title)}<br><small>${escapeHtml(item.description)}</small></td><td>${item.quantity}</td><td>${money(item.rate)}</td><td>${money(item.amount)}</td></tr>`).join('');
  const popup = window.open('', '_blank', 'width=900,height=750');
  if (!popup) { window.alert('Allow pop-ups to print or save this quote as PDF.'); return; }
  popup.opener = null;
  popup.document.write(`<!doctype html><html><head><title>${escapeHtml(quote.quoteNumber)}</title><meta charset="utf-8"><style>body{font:14px Arial,sans-serif;color:#262522;margin:48px}h1{margin:0 0 6px;font-size:28px}.muted{color:#777}header{display:flex;justify-content:space-between;border-bottom:2px solid #df7847;padding-bottom:18px;margin-bottom:24px}.box{margin:16px 0;padding:14px;background:#faf8f6;border-radius:8px}table{width:100%;border-collapse:collapse;margin-top:22px}th,td{padding:12px 9px;border-bottom:1px solid #e9e6e2;text-align:left}th{background:#f6f2ee}.totals{width:340px;margin:22px 0 0 auto}.totals div{display:flex;justify-content:space-between;padding:7px}.total{border-top:2px solid #ddd;font-size:18px;font-weight:bold}.terms{white-space:pre-wrap}@media print{body{margin:20mm}button{display:none}}</style></head><body><header><div><h1>QUOTE</h1><strong>${escapeHtml(quote.quoteNumber)}</strong><p>${escapeHtml(quote.title)}</p></div><div><strong>Beltus</strong><p>Created: ${escapeHtml(dateLabel(quote.createdDate))}</p><p>Valid until: ${escapeHtml(dateLabel(quote.validUntil))}</p></div></header><div class="box"><strong>Prepared for</strong><p>${escapeHtml(quote.clientName)}${quote.clientCompany ? `<br>${escapeHtml(quote.clientCompany)}` : ''}<br>${escapeHtml(quote.clientEmail)}</p></div><p class="terms">${escapeHtml(quote.description)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${itemRows}</tbody></table><div class="totals"><div><span>Subtotal</span><b>${money(quote.subtotal)}</b></div><div><span>Discount</span><b>− ${money(quote.discountTotal)}</b></div><div><span>Tax (${quote.taxRate}%)</span><b>${money(quote.taxTotal)}</b></div><div class="total"><span>Total due</span><b>${money(quote.total)}</b></div></div>${quote.terms ? `<h3>Terms & Conditions</h3><p class="terms">${escapeHtml(quote.terms)}</p>` : ''}<script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

export default function QuoteManagement({ role = 'admin', clients: adminClients = [], onClientCreated }) {
  const isEmployee = role === 'employee';
  const isAdmin = role === 'admin';
  const editableStatuses = isEmployee ? ['Draft', 'Sent'] : statuses;
  const [quotes, setQuotes] = useState([]);
  const [packages, setPackages] = useState([]);
  const [employeeClients, setEmployeeClients] = useState(null);
  const clients = isEmployee ? employeeClients || [] : adminClients;
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [clientFilter, setClientFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkAction, setBulkAction] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showClientForm, setShowClientForm] = useState(false);
  const [createdClient, setCreatedClient] = useState(null);
  const creationKey = useRef(null);
  const [editingQuote, setEditingQuote] = useState(null);
  const [viewingQuote, setViewingQuote] = useState(null);
  const [form, setForm] = useState(defaultForm);
  const [saving, setSaving] = useState(false);
  const quoteRefreshInFlight = useRef(false);

  const loadQuotes = useCallback(async ({ silent = false } = {}) => {
    if (quoteRefreshInFlight.current) return;
    quoteRefreshInFlight.current = true;
    if (!silent) { setLoading(true); setError(''); }
    try {
      const quoteRequest = apiRequest('/quotes', { cache: 'no-store' });
      if (silent) {
        const quoteResult = await quoteRequest;
        setQuotes(quoteResult.quotes || []);
      } else {
        const employeeClientRequest = isEmployee ? apiRequest('/quotes/clients', { cache: 'no-store' }).catch(() => {
          setEmployeeClients(null);
          setError('Could not load clients for quotes. Select Refresh to try again.');
          return null;
        }) : null;
        const [quoteResult, packageResult, employeeClientResult] = await Promise.all([
          quoteRequest,
          apiRequest('/packages', { cache: 'no-store' }).catch(() => ({ packages: [] })),
          employeeClientRequest,
        ]);
        setQuotes(quoteResult.quotes || []);
        setPackages(packageResult.packages || []);
        if (employeeClientResult) setEmployeeClients((current) => {
          const loaded = employeeClientResult.clients || [];
          return [...loaded, ...(current || []).filter(({ id }) => !loaded.some((client) => client.id === id))];
        });
      }
    } catch (loadError) { if (!silent) setError(loadError.message || 'Could not load quotes from the CRM backend.'); }
    finally {
      quoteRefreshInFlight.current = false;
      if (!silent) setLoading(false);
    }
  }, [isEmployee]);
  useEffect(() => {
    void loadQuotes();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadQuotes({ silent: true });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadQuotes]);

  const filteredQuotes = useMemo(() => quotes.filter((quote) => {
    const matchesStatus = statusFilter === 'All' || quote.status === statusFilter;
    const matchesClient = !clientFilter || String(quote.clientId) === clientFilter;
    const created = new Date(quote.createdDate);
    const now = new Date();
    const matchesDate = dateFilter === 'all'
      || (dateFilter === '30days' && created >= new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30))
      || (dateFilter === 'month' && created.getFullYear() === now.getFullYear() && created.getMonth() === now.getMonth())
      || (dateFilter === 'year' && created.getFullYear() === now.getFullYear());
    const search = `${quote.title} ${quote.quoteNumber} ${quote.clientName} ${quote.clientEmail}`.toLowerCase();
    return matchesStatus && matchesClient && matchesDate && search.includes(query.trim().toLowerCase());
  }), [quotes, statusFilter, clientFilter, dateFilter, query]);

  const setField = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };
  const updateItem = (index, key, value) => setForm((current) => ({ ...current, items: current.items.map((item, row) => row === index ? { ...item, [key]: value } : item) }));
  const addItem = () => setForm((current) => ({ ...current, items: [...current.items, emptyItem()] }));
  const removeItem = (index) => setForm((current) => {
    const items = current.items.length === 1 ? current.items : current.items.filter((_, row) => row !== index);
    if (!isEmployee) return { ...current, items };
    const remainingItem = [...items].reverse().find((item) => item.packageId);
    const defaults = packages.find((item) => item._id === remainingItem?.packageId);
    return { ...current, items, taxRate: String(defaults?.taxRate ?? 18), terms: defaults?.termsAndConditions ?? defaults?.terms ?? '' };
  });
  const choosePackage = (index, packageId) => {
    const plan = packages.find((item) => item._id === packageId);
    if (!plan) {
      setForm((current) => {
        const items = current.items.map((item, row) => row === index ? { ...item, packageId: '', packageName: '' } : item);
        const remainingPlan = [...items].reverse().find((item) => item.packageId);
        const defaults = packages.find((item) => item._id === remainingPlan?.packageId);
        return { ...current, items, taxRate: String(defaults?.taxRate ?? 18), terms: defaults?.termsAndConditions ?? defaults?.terms ?? '' };
      });
      return;
    }
    const rate = Number(String(plan.price).replace(/[^\d.]/g, '')) || 0;
    setForm((current) => ({ ...current, terms: plan.termsAndConditions ?? plan.terms ?? '', taxRate: String(plan.taxRate ?? 18), items: current.items.map((item, row) => row === index ? { ...item, packageId, packageName: plan.name, title: plan.name, description: (plan.features || []).join(', '), rate: String(rate) } : item) }));
  };

  const openCreate = () => { creationKey.current = null; setCreatedClient(null); setError(''); setEditingQuote(null); setForm(defaultForm()); setShowForm(true); };
  const openEdit = (quote) => { setCreatedClient(null); setError(''); setEditingQuote(quote); setForm(toForm(quote)); setShowForm(true); };
  const addClientToQuote = async (formData) => {
    const result = await apiRequest('/clients', { method: 'POST', body: { ...clientFormPayload(formData), sendInvitation: true } });
    const client = result.client;
    if (isEmployee) setEmployeeClients((current) => [client, ...(current || []).filter(({ id }) => id !== client.id)]);
    onClientCreated?.(client);
    setForm((current) => ({ ...current, clientId: client.id }));
    setCreatedClient(client);
    setError('');
    setShowClientForm(false);
  };
  const saveQuote = async (event) => {
    event.preventDefault();
    if (saving) return;
    const sendToClient = !editingQuote && event.nativeEvent.submitter?.value !== 'draft';
    if (isEmployee && !editingQuote && !form.items.some((item) => item.packageId)) { setError('Select at least one package so the Admin-set tax rate and terms are applied.'); return; }
    if (form.items.some((item) => !item.title.trim())) { setError('Add a title to every line item.'); return; }
    setSaving(true); setError(''); setNotice('');
    const payload = { ...form, taxRate: Number(form.taxRate), discountValue: Number(form.discountValue), items: form.items.map(({ packageId, ...item }) => ({ ...item, packageId: packageId || null, quantity: Number(item.quantity), adjustmentPercent: Number(item.adjustmentPercent), rate: Number(item.rate), taxable: Boolean(item.taxable) })) };
    try {
      if (!editingQuote) creationKey.current ??= globalThis.crypto.randomUUID();
      const result = editingQuote
        ? await apiRequest(`/quotes/${editingQuote._id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : await apiRequest('/quotes', { method: 'POST', body: { ...payload, sendToClient, creationKey: creationKey.current } });
      setQuotes((current) => editingQuote ? current.map((quote) => quote._id === result.quote._id ? result.quote : quote) : [result.quote, ...current.filter(({ _id }) => _id !== result.quote._id)]);
      setShowForm(false); setEditingQuote(null); setNotice(sendToClient ? `Quote ${result.quote.quoteNumber} is available in the Client Portal. Check its email status in the list.` : `Quote ${result.quote.quoteNumber} saved.`);
    } catch (saveError) { setError(saveError.message || 'Could not save this quote.'); }
    finally { setSaving(false); }
  };

  const changeStatus = async (quote, status) => {
    try {
      const result = await apiRequest(`/quotes/${quote._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      setNotice(`${quote.quoteNumber} status changed to ${status}.`);
    } catch (statusError) { setError(statusError.message || 'Could not update quote status.'); }
  };
  const isBillingRecord = (quote) => Boolean(quote.invoiceNumber || quote.acceptedAt || quote.status === 'Accepted');
  const canDeleteQuote = (quote) => isAdmin || (isEmployee && editableStatuses.includes(quote.status) && !isBillingRecord(quote));
  const deleteQuote = async (quote) => {
    const linkedInvoice = isBillingRecord(quote) ? ' and any linked invoice' : '';
    if (!canDeleteQuote(quote) || !window.confirm(`Permanently delete quote ${quote.quoteNumber}${linkedInvoice}?`)) return;
    try { await apiRequest(`/quotes/${quote._id}`, { method: 'DELETE' }); setQuotes((current) => current.filter((item) => item._id !== quote._id)); setNotice(`${quote.quoteNumber} was deleted.`); }
    catch (deleteError) { setError(deleteError.message || 'Could not delete this quote.'); }
  };
  const sendQuote = async (quote) => {
    setError('');
    try {
      const result = await apiRequest(`/quotes/${quote._id}/send`, { method: 'POST' });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      setNotice(result.quote.emailSentAt ? `Quote ${quote.quoteNumber} has already been emailed.` : `Quote ${quote.quoteNumber} is queued for email delivery.`);
    } catch (sendError) { setError(sendError.message || 'Could not send quote email.'); }
  };
  const applyBulkAction = async () => {
    if (!selectedIds.length || !bulkAction) return;
    if (bulkAction === 'delete') {
      const selected = quotes.filter(({ _id }) => selectedIds.includes(_id));
      if (selected.some((quote) => !canDeleteQuote(quote))) {
        setError('Your selection includes quotes you cannot delete. Deselect them and try again.');
        return;
      }
      const linkedInvoices = selected.some(isBillingRecord) ? ' and any linked invoices' : '';
      if (!window.confirm(`Permanently delete ${selectedIds.length} selected quote(s)${linkedInvoices}?`)) return;
    }
    setError(''); setNotice('');
    const actionResults = await Promise.allSettled(selectedIds.map((id) => bulkAction === 'delete'
      ? apiRequest(`/quotes/${id}`, { method: 'DELETE' })
      : apiRequest(`/quotes/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: bulkAction }) })));
    const failed = actionResults.filter((result) => result.status === 'rejected').length;
    await loadQuotes();
    setSelectedIds([]); setBulkAction('');
    if (failed) setError(`${failed} selected action(s) could not be completed. The quote list has been refreshed.`);
    else setNotice(`Bulk action completed for ${actionResults.length} quote(s).`);
  };
  const toggleSelected = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const selectVisible = (checked) => setSelectedIds((current) => checked
    ? [...new Set([...current, ...filteredQuotes.map((quote) => quote._id)])]
    : current.filter((id) => !filteredQuotes.some((quote) => quote._id === id)));
  const exportCsv = () => {
    const cell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [['Quote Number', 'Title', 'Client', 'Client Email', 'Created By', 'Creator Email', 'Sent By', 'Sender Email', 'Status', 'Created', 'Valid Until', 'Subtotal INR', 'Tax INR', 'Discount INR', 'Total INR'], ...filteredQuotes.map((quote) => [quote.quoteNumber, quote.title, quote.clientName, quote.clientEmail, quote.createdByName || '', quote.createdByEmail || '', quote.sentByName || '', quote.sentByEmail || '', quote.status, dateLabel(quote.createdDate), dateLabel(quote.validUntil), quote.subtotal, quote.taxTotal, quote.discountTotal, quote.total])];
    const blob = new Blob([rows.map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'beltus-quotes.csv'; link.click(); URL.revokeObjectURL(url);
  };

  const totals = totalsFor(form);
  const countFor = (status) => status === 'All' ? quotes.length : quotes.filter((quote) => quote.status === status).length;

  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT PROPOSALS</div><h1>Quotes</h1><p>Create, send, and track client quotations from one place.</p></div><div className="crm-package-heading-actions crm-quotes-heading-actions"><button className="crm-secondary-button" type="button" onClick={() => void loadQuotes()} disabled={loading}><RefreshCw size={15} /> {loading ? 'Refreshing…' : 'Refresh'}</button><button className="crm-secondary-button" type="button" onClick={exportCsv}><ArrowDownToLine size={15} /> Export CSV</button><button className="crm-primary-button" type="button" onClick={openCreate}><Plus size={16} /> Create quote</button></div></div>
    {notice && <div className="crm-employee-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
    {error && <div className="crm-package-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={14} /></button></div>}
    <section className="crm-panel crm-full-panel crm-quotes-panel">
      <div className="crm-quote-status-filters">{['All', ...(isEmployee ? ['Draft', 'Sent'] : statuses)].map((status) => <button key={status} type="button" className={statusFilter === status ? 'active' : ''} aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>{status} <span>{countFor(status)}</span></button>)}</div>
            <div className="crm-package-toolbar crm-quotes-toolbar"><div><h2>Quotes <span className="crm-count-pill">{filteredQuotes.length}</span></h2></div><div className="crm-quote-filters"><label className="crm-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search quotes…" aria-label="Search quotes" /></label><select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} aria-label="Filter by client"><option value="">All clients</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company || client.name}</option>)}</select></div></div>
      <div className="crm-quote-list-controls">
        <div className="crm-quote-bulk-controls">
          <label>Bulk actions<select value={bulkAction} onChange={(event) => setBulkAction(event.target.value)}>
            <option value="">Choose action</option>
            {editableStatuses.map((status) => <option key={status} value={status}>Set {status}</option>)}
            <option value="delete">Delete selected</option>
          </select></label>
          <button className="crm-secondary-button" type="button" disabled={!selectedIds.length || !bulkAction} onClick={() => void applyBulkAction()}>
            Apply{selectedIds.length ? ` (${selectedIds.length})` : ''}
          </button>
        </div>
        <label>Date created<select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)}>
          <option value="all">All dates</option><option value="30days">Last 30 days</option><option value="month">This month</option><option value="year">This year</option>
        </select></label>
      </div>
      {loading ? <div className="crm-quote-empty">Loading quotes…</div> : <div className="crm-table-wrap crm-quote-table-wrap">
        <table className="crm-table crm-quote-table" role="table" aria-label="Quotes and invoices">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col"><label className="crm-quote-selection">
              <input type="checkbox" checked={filteredQuotes.length > 0 && filteredQuotes.every((quote) => selectedIds.includes(quote._id))} onChange={(event) => selectVisible(event.target.checked)} />
              <span>Select visible quotes</span>
            </label></th>
            <th role="columnheader" scope="col">QUOTE / INVOICE</th><th role="columnheader" scope="col">CLIENT</th><th role="columnheader" scope="col">CREATED / SENT BY</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col">CREATED / VALID</th><th role="columnheader" scope="col" className="crm-table-amount">TOTAL</th><th role="columnheader" scope="col">ACTIONS</th>
          </tr></thead>
          <tbody role="rowgroup">{filteredQuotes.length ? filteredQuotes.map((quote) => <tr key={quote._id} role="row" className="crm-quote-record">
        <td role="cell" className="crm-quote-record-selection"><label className="crm-quote-selection"><input type="checkbox" checked={selectedIds.includes(quote._id)} onChange={() => toggleSelected(quote._id)} aria-label={`Select ${quote.quoteNumber}`} /></label></td>
        <td role="cell" className="crm-quote-record-title"><strong className="crm-quote-number">{quote.status === 'Accepted' ? quote.invoiceNumber || quote.quoteNumber : quote.quoteNumber}</strong><small>{quote.status === 'Accepted' ? `Invoice · ${quote.title}` : quote.title}</small></td>
        <td role="cell" data-label="Client"><strong>{quote.clientCompany || quote.clientName}</strong><small>{[quote.clientCode, quote.clientEmail].filter(Boolean).join(' · ')}</small>{quote.quoteDelivery && <small>Email: {quote.quoteDelivery.status}</small>}</td>
        <td role="cell" data-label="Created / sent by"><strong>{senderName(quote)}</strong><small>{senderEmail(quote)}</small></td>
        <td role="cell" data-label="Status"><label className={`crm-quote-status status-${quote.status.toLowerCase()}`}>{isEmployee && !editableStatuses.includes(quote.status) ? <span>{quote.status}</span> : <select value={quote.status} onChange={(event) => void changeStatus(quote, event.target.value)} aria-label={`Status for ${quote.quoteNumber}`}>{editableStatuses.map((status) => <option key={status}>{status}</option>)}</select>}</label></td>
        <td role="cell" data-label="Created / valid"><time dateTime={quote.createdDate}>{dateLabel(quote.createdDate)}</time><small>Valid until <time dateTime={quote.validUntil}>{dateLabel(quote.validUntil)}</time></small></td><td role="cell" data-label="Total" className="crm-table-amount"><strong>{money(quote.total)}</strong></td>
        <td role="cell" className="crm-quote-record-actions"><div className="crm-quote-actions"><button type="button" onClick={() => setViewingQuote(quote)} title="View quote" aria-label={`View ${quote.quoteNumber}`}><Eye size={15} /></button>{(!isEmployee || editableStatuses.includes(quote.status)) && <button type="button" onClick={() => openEdit(quote)} title="Edit quote" aria-label={`Edit ${quote.quoteNumber}`}><Pencil size={15} /></button>}<button type="button" onClick={() => printQuote(quote)} title="Print or save PDF" aria-label={`Print ${quote.quoteNumber}`}><Printer size={15} /></button>{(!isEmployee || editableStatuses.includes(quote.status)) && <><button type="button" onClick={() => void sendQuote(quote)} title="Email quote" aria-label={`Email ${quote.quoteNumber}`}><Mail size={15} /></button></>}{canDeleteQuote(quote) && <button className="delete" type="button" onClick={() => void deleteQuote(quote)} title="Delete quote" aria-label={`Delete ${quote.quoteNumber}`}><Trash2 size={15} /></button>}</div></td>
      </tr>) : <tr role="row"><td role="cell" colSpan="8" className="crm-empty">{quotes.length ? 'No quotes match these filters.' : 'No quotes yet. Create a quote to start a client proposal.'}</td></tr>}</tbody></table></div>}
    </section>

    {showForm && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-quote-modal" role="dialog" aria-modal={!showClientForm} aria-labelledby="quote-form-title">
      <div className="crm-modal-heading">
        <div className="crm-quote-heading-copy"><div className="crm-eyebrow">QUOTE DETAILS</div><h2 id="quote-form-title">{editingQuote ? `Edit ${editingQuote.quoteNumber}` : 'Create a quote'}</h2>
          <p>{isEmployee ? 'Choose an Admin package. Its tax rate and terms are locked for this quote.' : 'Client, services, tax, discount and validity.'}</p>
        </div>
        <div className="crm-quote-heading-actions">
          {!editingQuote && <button className="crm-primary-button" type="button" disabled={saving} onClick={() => setShowClientForm(true)}><Plus size={15} /> Add Client</button>}
          <button className="crm-icon-button" type="button" disabled={saving} onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button>
        </div>
      </div>
      {error && <p className="crm-package-error" role="alert">{error}</p>}
      {createdClient && createdClient.id === form.clientId && <p className="crm-employee-notice" role="status">{createdClient.name} · {createdClient.clientId} added. Client sign-in email queued.</p>}
      <form className="crm-contact-form crm-quote-form" onSubmit={saveQuote}>
        <label>Client<select name="clientId" required value={form.clientId} onChange={setField}><option value="">Choose client</option>{clients.map((client) => <option value={client.id} key={client.id}>{client.name}{client.clientId ? ` · ${client.clientId}` : ''} — {client.email}</option>)}</select></label>
        <label>Quote title<input name="title" required minLength="2" maxLength="180" value={form.title} onChange={setField} placeholder="e.g. Website development proposal" /></label>
        <label>Created date<input name="createdDate" type="date" required value={form.createdDate} onChange={setField} /></label>
        <label>Valid until<input name="validUntil" type="date" required value={form.validUntil} onChange={setField} /></label>
        <label className="crm-form-wide">Description<textarea name="description" rows="3" maxLength="10000" value={form.description} onChange={setField} placeholder="Introduce the proposal or describe the project scope." /></label>
        <div className="crm-quote-items-heading crm-form-wide"><div><h3>Line items</h3><p>Add services, quantities, rates, and item adjustments.</p></div><button className="crm-secondary-button" type="button" onClick={addItem}><Plus size={14} /> Add item</button></div>
        {form.items.map((item, index) => <div className="crm-quote-item crm-form-wide" key={index}><div className="crm-quote-item-title"><strong>Item {index + 1}</strong><button type="button" onClick={() => removeItem(index)} disabled={form.items.length === 1} aria-label={`Remove item ${index + 1}`}><X size={15} /></button></div>
          {packages.length > 0 && <label className="crm-form-wide">{isEmployee ? 'Choose an Admin package' : 'Start from a package'}<select value={item.packageId || ''} onChange={(event) => choosePackage(index, event.target.value)}><option value="">Choose a package (optional)</option>{packages.map((plan) => <option key={plan._id} value={plan._id}>{plan.name} · {plan.price}</option>)}</select></label>}
          <div className="crm-quote-item-grid"><label>Item title<input required value={item.title} onChange={(event) => updateItem(index, 'title', event.target.value)} placeholder="Service or deliverable" /></label><label>Qty<input type="number" min="0.01" step="0.01" required value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} /></label><label>Adjust (%)<input type="number" min="-100" max="1000" step="0.01" value={item.adjustmentPercent} onChange={(event) => updateItem(index, 'adjustmentPercent', event.target.value)} /></label><label>Rate (₹)<input type="number" min="0" step="0.01" required value={item.rate} onChange={(event) => updateItem(index, 'rate', event.target.value)} /></label><strong className="crm-quote-line-total">{money(totalsFor(form).items[index]?.amount || 0)}</strong></div>
          <label className="crm-form-wide">Description <span>(optional)</span><textarea rows="2" maxLength="1000" value={item.description} onChange={(event) => updateItem(index, 'description', event.target.value)} placeholder="Briefly describe this work" /></label><label className="crm-quote-taxable"><input type="checkbox" checked={item.taxable} onChange={(event) => updateItem(index, 'taxable', event.target.checked)} /> Taxable</label>
        </div>)}
        <div className="crm-quote-tax-grid crm-form-wide"><label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={setField} readOnly={isEmployee} /><small>{isEmployee ? "Fixed by Admin; choosing a package loads its settings." : "You can adjust this for this quote."}</small></label><label>Discount<select name="discountType" value={form.discountType} onChange={setField}><option value="none">No discount</option><option value="percent">Percentage (%)</option><option value="fixed">Fixed amount (₹)</option></select></label><label>Discount value<input name="discountValue" type="number" min="0" step="0.01" value={form.discountValue} onChange={setField} disabled={form.discountType === 'none'} /></label><label className="crm-quote-check"><input name="pricesIncludeTax" type="checkbox" checked={form.pricesIncludeTax} onChange={setField} /> Prices include tax</label></div>
        <div className="crm-quote-totals crm-form-wide"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div><div><span>Discount</span><strong>− {money(totals.discount)}</strong></div><div><span>Tax</span><strong>{money(totals.tax)}</strong></div><div className="grand-total"><span>Total due</span><strong>{money(totals.total)}</strong></div></div>
        <label className="crm-form-wide">Terms & Conditions<textarea name="terms" rows="4" maxLength="5000" value={form.terms} onChange={setField} readOnly={isEmployee} placeholder="Payment terms, delivery notes, and other conditions" /><small>{isEmployee ? "Fixed by Admin; choosing a package loads its settings." : "You can adjust these for this quote."}</small></label>
        {editingQuote && (isEmployee && !editableStatuses.includes(form.status) ? <label>Status (set by Admin)<input value={form.status} readOnly /></label> : <label>Status<select name="status" value={form.status} onChange={setField}>{editableStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>)}
        <div className="crm-form-actions crm-form-wide">
          <button type="button" className="crm-secondary-button" disabled={saving} onClick={() => setShowForm(false)}>Cancel</button>
          {!editingQuote && <button className="crm-secondary-button" disabled={saving} type="submit" value="draft">Save draft</button>}
          <button className="crm-primary-button" disabled={saving} type="submit" value="send"><Check size={15} />{saving ? 'Saving…' : editingQuote ? 'Save changes' : 'Create and email quote'}</button>
        </div>
      </form></section></div>}
    {showClientForm && <ClientForm invitation onClose={() => setShowClientForm(false)} onSubmit={addClientToQuote} />}

    {viewingQuote && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-quote-view-modal" role="dialog" aria-modal="true" aria-labelledby="quote-view-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">{viewingQuote.status === 'Accepted' ? `INVOICE · ${viewingQuote.invoiceNumber || viewingQuote.quoteNumber}` : viewingQuote.quoteNumber}</div><h2 id="quote-view-title">{viewingQuote.title}</h2><p>{viewingQuote.clientName} · {viewingQuote.clientEmail}</p><p>Created by {senderName(viewingQuote)}{senderEmail(viewingQuote) ? ` · ${senderEmail(viewingQuote)}` : ''}{viewingQuote.sentByName ? ` · Sent by ${senderName({ sentByName: viewingQuote.sentByName, sentByEmail: viewingQuote.sentByEmail })}${viewingQuote.sentByEmail ? ` · ${viewingQuote.sentByEmail}` : ''}` : ''}</p></div><button className="crm-icon-button" type="button" onClick={() => setViewingQuote(null)} aria-label="Close"><X size={18} /></button></div><div className="crm-quote-view-description">{viewingQuote.description || 'No quote description added.'}</div><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>ITEM</th><th>QTY</th><th>RATE</th><th>AMOUNT</th></tr></thead><tbody>{viewingQuote.items.map((item) => <tr key={item._id}><td><strong>{item.title}</strong><small>{item.description}</small></td><td>{item.quantity}</td><td>{money(item.rate)}</td><td>{money(item.amount)}</td></tr>)}</tbody></table></div><div className="crm-quote-view-total"><p>Subtotal <strong>{money(viewingQuote.subtotal)}</strong></p><p>Discount <strong>− {money(viewingQuote.discountTotal)}</strong></p><p>Tax ({viewingQuote.taxRate}%) <strong>{money(viewingQuote.taxTotal)}</strong></p><p className="grand-total">Total due <strong>{money(viewingQuote.total)}</strong></p></div><div className="crm-quote-view-dates"><span><CalendarDays size={14} />Created {dateLabel(viewingQuote.createdDate)}</span><span>Valid until {dateLabel(viewingQuote.validUntil)}</span></div>{viewingQuote.terms && <div className="crm-quote-view-terms"><strong>Terms & Conditions</strong><p>{viewingQuote.terms}</p></div>}<div className="crm-form-actions"><button className="crm-secondary-button" type="button" onClick={() => printQuote(viewingQuote)}><Printer size={14} /> Print / Save PDF</button><button className="crm-primary-button" type="button" onClick={() => { const quote = viewingQuote; setViewingQuote(null); openEdit(quote); }}><Pencil size={14} /> Edit quote</button></div></section></div>}
  </>;
}
