'use client';

import { useRefreshRecord, useRefreshState } from './PortalRefresh';
import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, CalendarDays, Check, Clock3, Eye, FileText, Mail, Pencil, Plus, Printer, ReceiptText, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { packagePriceAmount } from '@/lib/package-catalog.mjs';
import QuoteItems from './QuoteItems';
import styles from './QuoteManagement.module.css';
import { calculateTotals, MAX_ITEM_DESCRIPTION } from '@/backend/src/config/quote-limits.mjs';
import { hasInvoice, openQuotePdf } from '@/lib/api/quote-pdf';
import ClientForm, { clientRequestBody, clientInvitationNotice } from '@/components/portal/ClientForm';

const filterStatuses = ['All', 'Draft', 'Sent', 'Invoiced', 'Accepted', 'Cancelled', 'Declined', 'Expired'];
const statuses = filterStatuses.filter((status) => status !== 'All' && status !== 'Invoiced');
const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0);
const indiaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const dateInput = (value) => indiaDay.format(value ? new Date(value) : new Date());
const dateLabel = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const senderName = (quote) => quote.sentByName || quote.createdByName || (quote.sentByRole === 'Employee' || quote.createdByRole === 'Employee' ? 'Employee' : 'Admin');
const senderEmail = (quote) => quote.sentByEmail || quote.createdByEmail || '';
const canReviewInvoice = (quote) => !quote.clientRemoved && quote.status === 'Draft' && !quote.invoiceNumber;
const isInvoiced = (quote) => Boolean(hasInvoice(quote) || quote.invoiceNumber || quote.invoiceIssuedAt);
const paise = (amount) => Math.round(Number(amount || 0) * 100);
const summarize = (rows) => ({
  count: rows.length,
  total: rows.reduce((sum, row) => sum + paise(row.total), 0) / 100,
});
const emptyItem = () => ({ title: '', description: '', quantity: '1', adjustmentPercent: '0', rate: '', taxable: true, packageId: '', packageName: '' });
const defaultForm = () => {
  const today = new Date();
  const valid = new Date(today);
  valid.setDate(valid.getDate() + 10);
  return { title: '', description: '', clientId: '', status: 'Draft', items: [emptyItem()], taxRate: '18', pricesIncludeTax: false, discountType: 'none', discountValue: '0', createdDate: dateInput(today), validUntil: dateInput(valid), terms: '' };
};

function quoteSaveError(error) {
  if (!error.fields?.length) return error.message || 'Could not save this quote.';
  return error.fields.map(({ field, message }) => {
    const item = /^items\.(\d+)\.(.+)$/.exec(field);
    const name = item ? item[2] : field;
    const label = { clientId: 'Client', title: item ? 'Item title' : 'Quote title', items: 'Line items' }[name]
      || name.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
    return `${item ? `Item ${Number(item[1]) + 1} · ` : ''}${label} — ${message}`;
  }).join('\n');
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

function applyPackage(form, index, plan) {
  const rate = packagePriceAmount(plan.price);
  return {
    ...form, terms: plan.termsAndConditions ?? plan.terms ?? '', taxRate: String(plan.taxRate ?? 18),
    items: form.items.map((item, row) => row === index ? {
      ...item, packageId: plan._id, packageName: plan.name, packageNote: plan.note || '',
      packageDelivery: plan.delivery || plan.completionTime || '', packageSupport: plan.support || '',
      packageMinimumDuration: plan.minimumDuration || '', title: plan.name,
      description: (plan.features || []).join('\n'), rate: rate === null ? '' : String(rate),
    } : item),
  };
}

export default function QuoteManagement({ role = 'admin', ownId, canManageClients = role === 'admin', onClientCreated, initialCreate = false, initialPackage, initialClientId }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const isEmployee = role === 'employee';
  const isAdmin = role === 'admin';
  const editableStatuses = isEmployee ? ['Draft', 'Sent'] : statuses;
  const [quotes, setQuoteRows] = useState([]);
  const [billing, setBilling] = useState({});
  const mutation = useRef(0);
  const [packages, setPackages] = useState(() => initialPackage ? [initialPackage] : []);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useRefreshState('quotes.query', '');
  const [statusFilter, setStatusFilter] = useRefreshState('quotes.statusFilter', 'All');
  const [clientFilter, setClientFilter] = useRefreshState('quotes.clientFilter', '');
  const [dateFilter, setDateFilter] = useRefreshState('quotes.dateFilter', 'all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkAction, setBulkAction] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useRefreshState('quotes.showForm', initialCreate);
  const [showClientForm, setShowClientForm] = useRefreshState('quotes.showClientForm', false);
  const [createdClient, setCreatedClient] = useState(null);
  const creationKey = useRef(null);
  const [editingQuote, setEditingQuote, editingId] = useRefreshRecord('quotes.edit', quotes);
  const [viewingId, setViewingId] = useRefreshState('quotes.viewingId', null);
  const viewingQuote = quotes.find((quote) => quote._id === viewingId);
  const [billingId, setBillingId] = useState(null);
  const [form, setForm] = useRefreshState('quotes.form', () => initialPackage ? applyPackage(defaultForm(), 0, initialPackage) : { ...defaultForm(), clientId: initialClientId || '' },
    (draft) => showForm ? draft : undefined);
  const [saving, setSaving] = useState(false);
  const quoteRefreshInFlight = useRef(false);

  const printQuote = async (quote, options) => {
    setError('');
    try {
      await openQuotePdf(quote, options);
    } catch (pdfError) {
      if (options?.invoicePreview && pdfError.status === 409) {
        setError('The draft is no longer available for review. Refresh the quote list to check its status.');
        return;
      }
      setError(pdfError.message || 'Could not open the PDF for printing.');
    }
  };

  const loadQuotes = useCallback(async ({ silent = false, afterChange = false } = {}) => {
    if (silent && !afterChange && quoteRefreshInFlight.current) return;
    const request = Symbol();
    const version = mutation.current;
    quoteRefreshInFlight.current = request;
    if (!silent) { setLoading(true); setError(''); }
    try {
      const quoteRequest = apiRequest('/quotes?includeInvoiceSummary=true', { cache: 'no-store' });
      const [quoteResult, packageResult, clientResult] = await Promise.all([
        quoteRequest,
        !silent && apiRequest('/packages', { cache: 'no-store' }).catch(() => {
          setError('Could not load packages. Select Refresh to try again.');
          return { packages: [] };
        }),
        !silent && apiRequest('/quotes/clients', { cache: 'no-store' }).catch(() => {
          setError('Could not load clients for quotes. Select Refresh to try again.');
          return { clients: [] };
        }),
      ]);
      if (mutation.current === version && quoteRefreshInFlight.current === request) {
        setQuoteRows(quoteResult.quotes || []);
        setBilling({ invoiced: quoteResult.invoiceSummary, awaiting: quoteResult.awaitingSummary });
      }
      if (!silent) {
        setPackages(packageResult.packages || []);
        setClients(clientResult.clients || []);
      }
    } catch (loadError) {
      if (!silent || afterChange) setError(loadError.message || 'Could not refresh quotes and invoice totals.');
    } finally {
      if (quoteRefreshInFlight.current === request) quoteRefreshInFlight.current = false;
      if (!silent) setLoading(false);
    }
  }, []);
  function setQuotes(update) {
    mutation.current += 1;
    setQuoteRows(update);
    // Refresh the full invoice total immediately, superseding any older poll.
    void loadQuotes({ silent: true, afterChange: true });
  }
  useEffect(() => {
    void loadQuotes();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadQuotes({ silent: true });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadQuotes]);

  // Keep older quotes searchable even when their account is no longer eligible for a new quote.
  const filterClients = useMemo(() => {
    const options = new Map(clients.map((client) => [client.id, client]));
    for (const quote of quotes) {
      if (quote.clientId && !options.has(quote.clientId)) {
        options.set(quote.clientId, { id: quote.clientId, name: quote.clientName, company: quote.clientCompany });
      }
    }
    return Array.from(options.values());
  }, [clients, quotes]);

  const filteredQuotes = useMemo(() => {
    const today = dateInput();
    const firstDay = dateInput(Date.now() - 29 * 86400000);
    return quotes.filter((quote) => {
      const matchesStatus = statusFilter === 'All' || quote.status === statusFilter;
      const matchesClient = !clientFilter || String(quote.clientId) === clientFilter;
      const created = dateInput(quote.createdDate);
      const matchesDate = dateFilter === 'all'
        || (dateFilter === '30days' && created >= firstDay && created <= today)
        || (dateFilter === 'month' && created.slice(0, 7) === today.slice(0, 7))
        || (dateFilter === 'year' && created.slice(0, 4) === today.slice(0, 4));
      const search = [quote.title, quote.quoteNumber, quote.invoiceNumber, quote.clientName, quote.clientCompany, quote.clientCode, quote.clientEmail, senderName(quote)].join(' ').toLowerCase();
      return matchesStatus && matchesClient && matchesDate && search.includes(query.trim().toLowerCase());
    });
  }, [quotes, statusFilter, clientFilter, dateFilter, query]);

  const filtered = Boolean(query || clientFilter || dateFilter !== 'all' || statusFilter !== 'All');
  const resetFilters = () => {
    setQuery(''); setClientFilter(''); setDateFilter('all'); setStatusFilter('All');
  };
  const canChange = (quote) => !quote.clientRemoved && (!ownId || String(quote.createdById) === ownId);
  const selectable = filteredQuotes.filter(canChange);
  const visibleSelection = selectable.filter((q) => selectedIds.includes(q._id)).map((q) => q._id);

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
        const items = current.items.map((item, row) => row === index ? { ...item, packageId: '', packageName: '', packageNote: '', packageDelivery: '', packageSupport: '', packageMinimumDuration: '' } : item);
        const remainingPlan = [...items].reverse().find((item) => item.packageId);
        const defaults = packages.find((item) => item._id === remainingPlan?.packageId);
        return { ...current, items, taxRate: String(defaults?.taxRate ?? 18), terms: defaults?.termsAndConditions ?? defaults?.terms ?? '' };
      });
      return;
    }
    setForm((current) => applyPackage(current, index, plan));
  };

  const openCreate = () => { creationKey.current = null; setCreatedClient(null); setError(''); setEditingQuote(null); setForm(defaultForm()); setShowForm(true); };
  const openEdit = (quote) => { setCreatedClient(null); setError(''); setEditingQuote(quote); setForm(toForm(quote)); setShowForm(true); };
  const addClientToQuote = async (formData) => {
    const result = await apiRequest('/clients', { method: 'POST', body: clientRequestBody(formData, true) });
    const client = result.client;
    setClients((current) => [client, ...current.filter(({ id }) => id !== client.id)]);
    onClientCreated?.(client);
    setForm((current) => ({ ...current, clientId: client.id }));
    setCreatedClient(client);
    setError('');
    setShowClientForm(false);
  };
  const showDelivery = (result, fallback) => {
    if (!hasInvoice(result.quote)) {
      setNotice(fallback);
      if (result.quote.quoteDelivery?.status === 'Failed') setError('Quote email failed. Use Email quote to retry.');
      if (result.quote.quoteDelivery?.status === 'Needs review') setError('Quote email delivery is unconfirmed. Check with the email provider.');
      return;
    }
    const { invoiceNumber, invoiceEmailSentAt } = result.quote;
    setNotice(`Invoice ${invoiceNumber} is available in the Client Portal.${invoiceEmailSentAt ? ' It was emailed to the registered address.' : ''}`);
    if (result.invoiceEmailMessage) setError(result.invoiceEmailMessage);
  };
  const saveQuote = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (form.validUntil < form.createdDate) { setError('Choose a valid-until date on or after the created date.'); return; }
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
      setShowForm(false); setEditingQuote(null);
      if (!editingQuote) {
        resetFilters(); setSelectedIds([]);
      }
      if (canReviewInvoice(result.quote)) {
        setNotice(`Draft ${result.quote.quoteNumber} saved. Select Review invoice to preview the invoice PDF.`);
      } else {
        showDelivery(result, sendToClient ? `Quote ${result.quote.quoteNumber} is available in the Client Portal. Check its email status in the list.` : `Quote ${result.quote.quoteNumber} saved.`);
      }
    } catch (saveError) { setError(quoteSaveError(saveError)); }
    finally { setSaving(false); }
  };

  const changeStatus = async (quote, status) => {
    setNotice(''); setError('');
    try {
      const result = await apiRequest(`/quotes/${quote._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      showDelivery(result, `${quote.quoteNumber} status changed to ${status}.`);
    } catch (statusError) { setError(statusError.message || 'Could not update quote status.'); }
  };
  const isBillingRecord = (quote) => Boolean(quote.invoiceNumber || quote.acceptedAt || hasInvoice(quote));
  const canSendInvoice = (quote) => isAdmin && !quote.clientRemoved && !quote.invoiceEmailSentAt &&
    (hasInvoice(quote) || (quote.status === 'Sent' && !quote.invoiceNumber));
  const sendInvoice = async (quote) => {
    if (billingId || !canSendInvoice(quote)) return;
    const action = hasInvoice(quote) ? `Email invoice ${quote.invoiceNumber}` : `Issue a ${money(quote.total)} invoice for ${quote.quoteNumber} without waiting for acceptance`;
    const detail = quote.quoteDelivery?.status === 'Pending' ? ' This will replace the queued quotation email.' : '';
    if (!(await confirmAction({
      tone: 'send', title: 'Send invoice?', actionLabel: 'Send invoice',
      message: `${action}? The invoice will be available in ${quote.clientName}’s portal and emailed to their registered address.${detail}`,
    }))) return;
    setViewingId(null);
    setBillingId(quote._id);
    setNotice(''); setError('');
    try {
      const result = await apiRequest(`/quotes/${quote._id}/invoice`, { method: 'POST' });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      if (statusFilter === 'Sent') setStatusFilter(result.quote.status);
      showDelivery(result);
    } catch (invoiceError) {
      setError(invoiceError.message || 'Could not send the invoice.');
      void loadQuotes({ silent: true });
    } finally { setBillingId(null); }
  };
  const invoiceButton = (quote) => {
    if (canReviewInvoice(quote)) {
      return <button type="button" className={`crm-secondary-button ${styles.reviewInvoice}`} disabled={bulkBusy}
        title="Preview the invoice without sending it. The number and date may change before issue." onClick={() => void printQuote(quote, { invoicePreview: true })}>
        <ReceiptText size={15} /> Review invoice
      </button>;
    }
    if (!canSendInvoice(quote)) return null;
    const waiting = quote.quoteDelivery?.status === 'Sending';
    const label = hasInvoice(quote) ? 'Email invoice' : 'Send invoice';
    return <button type="button" className="crm-invoice-action" disabled={Boolean(billingId) || bulkBusy || waiting}
      title={waiting ? 'The quotation email is being sent' : label} onClick={() => void sendInvoice(quote)}>
      <ReceiptText size={15} /> {billingId === quote._id ? 'Sending…' : label}
    </button>;
  };
  const canDeleteQuote = (quote) => isAdmin || (isEmployee && canChange(quote) && editableStatuses.includes(quote.status) && !isBillingRecord(quote));
  const deleteQuote = async (quote) => {
    const linkedInvoice = isBillingRecord(quote) ? ' and any linked invoice' : '';
    if (!canDeleteQuote(quote) || !(await confirmAction({
      tone: 'delete', title: 'Delete quote?', actionLabel: 'Delete quote',
      message: `Permanently delete quote ${quote.quoteNumber}${linkedInvoice}? This cannot be undone.`,
    }))) return;
    try { await apiRequest(`/quotes/${quote._id}`, { method: 'DELETE' }); setQuotes((current) => current.filter((item) => item._id !== quote._id)); setNotice(`${quote.quoteNumber} was deleted.`); }
    catch (deleteError) { setError(deleteError.message || 'Could not delete this quote.'); }
  };
  const sendQuote = async (quote) => {
    setNotice('');
    setError('');
    try {
      const result = await apiRequest(`/quotes/${quote._id}/send`, { method: 'POST' });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      showDelivery(result, `Quote ${quote.quoteNumber} is in the Client Portal. Email status · ${result.quote.quoteDelivery?.status || 'Pending'}`);
    } catch (sendError) { setError(sendError.message || 'Could not send quote email.'); }
  };
  const applyBulkAction = async () => {
    if (!visibleSelection.length || !bulkAction || bulkBusy) return;
    if (bulkAction !== 'delete' && quotes.some((quote) => visibleSelection.includes(quote._id) && !editableStatuses.includes(quote.status))) {
      setError('Deselect quotes with a locked status before changing the selection.');
      return;
    }
    if (bulkAction === 'delete') {
      const selected = quotes.filter(({ _id }) => visibleSelection.includes(_id));
      if (selected.some((quote) => !canDeleteQuote(quote))) {
        setError('Your selection includes quotes you cannot delete. Deselect them and try again.');
        return;
      }
      const linkedInvoices = selected.some(isBillingRecord) ? ' and any linked invoices' : '';
      if (!(await confirmAction({
        tone: 'delete', title: 'Delete selected quotes?', actionLabel: 'Delete quotes',
        message: `Permanently delete ${visibleSelection.length} selected quote${visibleSelection.length === 1 ? '' : 's'}${linkedInvoices}? This cannot be undone.`,
      }))) return;
    }
    setError(''); setNotice('');
    setBulkBusy(true);
    const actionResults = await Promise.allSettled(visibleSelection.map((id) => bulkAction === 'delete'
      ? apiRequest(`/quotes/${id}`, { method: 'DELETE' })
      : apiRequest(`/quotes/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: bulkAction }) })));
    const failed = actionResults.filter((result) => result.status === 'rejected').length;
    mutation.current += 1;
    await loadQuotes();
    setBulkBusy(false);
    setSelectedIds([]); setBulkAction('');
    const emailFailures = actionResults.filter((result) => result.status === 'fulfilled' && result.value.invoiceEmailSent === false).length;
    if (failed || emailFailures) setError([
      failed && `${failed} selected action(s) could not be completed.`,
      emailFailures && `Email delivery was not confirmed for ${emailFailures} invoice(s). Check the invoice email status below.`,
    ].filter(Boolean).join(' '));
    else setNotice(`Bulk action completed for ${actionResults.length} quote(s).`);
  };
  const toggleSelected = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const selectVisible = (checked) => setSelectedIds((current) => checked
    ? [...new Set([...current, ...selectable.map((quote) => quote._id)])]
    : current.filter((id) => !filteredQuotes.some((quote) => quote._id === id)));
  const exportCsv = () => {
    const cell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [['Quote Number', 'Invoice Number', 'Title', 'Client', 'Client Email', 'Created By', 'Creator Email', 'Sent By', 'Sender Email', 'Status', 'Created', 'Valid Until', 'Subtotal INR', 'Tax INR', 'Discount INR', 'Total INR'], ...filteredQuotes.map((quote) => [quote.quoteNumber, quote.invoiceNumber, quote.title, quote.clientName, quote.clientEmail, quote.createdByName || '', quote.createdByEmail || '', quote.sentByName || '', quote.sentByEmail || '', quote.status, dateLabel(quote.createdDate), dateLabel(quote.validUntil), quote.subtotal, quote.taxTotal, quote.discountTotal, quote.total])];
    const blob = new Blob([rows.map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'beltus-quotes.csv'; link.click(); URL.revokeObjectURL(url);
  };

  // Support older API responses during a rolling deployment.
  const invoiced = billing.invoiced ?? summarize(quotes.filter(isInvoiced));
  const awaiting = billing.awaiting ?? summarize(quotes.filter((q) => q.status === 'Sent' && !isInvoiced(q)));
  const sentAndInvoiced = (paise(invoiced.total) + paise(awaiting.total)) / 100;
  const totals = calculateTotals(form);
  const countFor = (status) => status === 'All' ? quotes.length : quotes.filter((quote) => quote.status === status).length;

  return <>
    <div className={styles.workspace}>
      <div className={styles.heading}>
        <div><h1>Quotes</h1><p>{isAdmin ? 'Manage proposals, follow up with clients and issue invoices.' : 'Prepare proposals and track your client decisions.'}</p></div>
        <div className={styles.buttons}>
          <button type="button" onClick={() => void loadQuotes()} disabled={loading} aria-label="Refresh" title="Refresh">
            <RefreshCw size={16} />
          </button>
          <button type="button" onClick={exportCsv}><ArrowDownToLine size={16} /> Export CSV</button>
          <button className={styles.primary} type="button" onClick={openCreate} disabled={loading}><Plus size={18} /> Create quote</button>
        </div>
      </div>
      <div className={styles.stats}>
        {[
          ['All quotes', summarize(quotes), FileText, 'orange'],
          ['Drafts', summarize(quotes.filter((q) => q.status === 'Draft')), Pencil, 'purple'],
          ['Awaiting decision', awaiting, Clock3, 'blue'],
        ].map(([title, summary, Icon, tone]) => (
          <div key={title} className={styles.stat} data-tone={tone}>
            <span><Icon size={17} />{title}</span>
            <strong>{loading ? '—' : summary.count}</strong>
            <small>{loading ? 'Loading…' : money(summary.total)}</small>
          </div>
        ))}
        <div className={styles.stat} data-tone="green" aria-live="polite">
          <span><ReceiptText size={17} />Sent + invoiced</span>
          <strong>{loading ? '—' : money(sentAndInvoiced)}</strong>
          <small>{loading ? 'Loading…' : invoiced.count
            ? `${invoiced.count} invoice${invoiced.count === 1 ? '' : 's'} · ${money(invoiced.total)}`
            : 'No invoices issued'}</small>
        </div>
      </div>
      {confirmation}
      <PortalAlert message={[notice, error].filter(Boolean).join(' ')}
        tone={error ? (notice ? 'warning' : 'error') : 'success'}
        onDismiss={() => { setNotice(''); setError(''); }} />
      <section className={styles.panel} aria-label="Quote register">
        <div className={styles.tabs}>{filterStatuses.map((status) =>
          <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
            {status} <span>{countFor(status)}</span>
          </button>)}</div>
        <div className={styles.toolbar}>
          <label className={styles.search}><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search quote, invoice or client" aria-label="Search quotes, invoices or clients" /></label>
          <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} aria-label="Filter by client">
            <option value="">All clients</option>{filterClients.map((client) => <option key={client.id} value={client.id}>{client.company || client.name}</option>)}
          </select>
          <select aria-label="Date created" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)}>
            <option value="all">All dates</option><option value="30days">Last 30 days</option><option value="month">This month</option><option value="year">This year</option>
          </select>
          {filtered && <button type="button" className={styles.reset} onClick={resetFilters}>Clear filters</button>}
        </div>
        {visibleSelection.length > 0 && <div className={styles.bulk}>
          <strong>{visibleSelection.length} selected</strong>
          <select aria-label="Bulk actions" value={bulkAction} onChange={(event) => setBulkAction(event.target.value)}>
            <option value="">Choose action</option>
            {editableStatuses.map((status) => <option key={status} value={status}>Set {status}</option>)}
            <option value="delete">Delete selected</option>
          </select>
          <button type="button" disabled={!bulkAction || bulkBusy} onClick={() => void applyBulkAction()}>{bulkBusy ? 'Applying…' : 'Apply'}</button>
          <button type="button" aria-label="Deselect all" onClick={() => setSelectedIds([])}><X size={15} /></button>
        </div>}
        {loading ? <div className={styles.empty}>Loading quotes…</div> : !filteredQuotes.length ?
          <div className={styles.empty}>
            <FileText size={26} />
            <strong>{filtered ? 'No quotes match these filters.' : 'No quotes yet'}</strong>
            <button type="button" onClick={filtered ? resetFilters : openCreate}>{filtered ? 'Show all quotes' : 'Create your first quote'}</button>
          </div> :
          <div role="table" className={styles.table} aria-label="Quotes and invoices">
            <div role="row" className={styles.head}>
              <div role="columnheader"><input type="checkbox" aria-label="Select visible quotes"
                disabled={!selectable.length} checked={selectable.length > 0 && visibleSelection.length === selectable.length} onChange={(event) => selectVisible(event.target.checked)} /></div>
              {['Quote / Invoice', 'Client', 'Status', 'Dates', 'Total', 'Actions'].map((s) => <div key={s} role="columnheader">{s}</div>)}
            </div>
            {filteredQuotes.map((quote) => {
              const billed = hasInvoice(quote);
              const active = selectedIds.includes(quote._id);
              const delivery = billed ? quote.invoiceEmailSentAt ? 'Sent' : 'Unconfirmed' : quote.quoteDelivery?.status;
              const busy = bulkBusy || billingId === quote._id;
              const canEmail = canChange(quote) && ['Draft', 'Sent'].includes(quote.status) && !quote.emailSentAt && !['Pending', 'Sending', 'Sent', 'Needs review'].includes(delivery);
              return <div key={quote._id} role="row" className={styles.row} data-selected={active}>
                <div role="cell" className={styles.select}><input type="checkbox" disabled={!canChange(quote)} checked={active} onChange={() => toggleSelected(quote._id)} aria-label={`Select ${quote.quoteNumber}`} /></div>
                <div role="cell" className={styles.identity}>
                  <button className={styles.reference} type="button" onClick={() => setViewingId(quote._id)}>{(billed && quote.invoiceNumber) || quote.quoteNumber}</button>
                  {billed && quote.invoiceNumber && <small>{quote.quoteNumber}</small>}
                  <span title={quote.title}>{quote.title}</span>
                  <small title={senderEmail(quote)}>By {senderName(quote)}</small>
                </div>
                <div role="cell" className={styles.client}>
                  <strong>{quote.clientCompany || quote.clientName}</strong>
                  <small title={quote.clientEmail}>{quote.clientEmail}</small>
                  {!quote.clientRemoved && delivery && <small className={styles.delivery} data-status={delivery}><Mail size={12} />{billed ? 'Invoice' : 'Quote'} email · {delivery}</small>}
                </div>
                <div role="cell" className={styles.status} data-status={quote.status}>
                  {canChange(quote) && editableStatuses.includes(quote.status) ?
                    <select disabled={busy} value={quote.status} onChange={(event) => void changeStatus(quote, event.target.value)} aria-label={`Status for ${quote.quoteNumber}`}>
                      {editableStatuses.map((status) => <option key={status}>{status}</option>)}
                    </select> : <span>{quote.status}</span>}
                </div>
                <div role="cell" className={styles.dates}>
                  <time dateTime={quote.createdDate}>{dateLabel(quote.createdDate)}</time>
                  <small>{billed ? `Issued ${dateLabel(quote.invoiceIssuedAt || quote.acceptedAt)}` : `Until ${dateLabel(quote.validUntil)}`}</small>
                </div>
                <div role="cell" className={styles.amount}>{money(quote.total)}</div>
                <div role="cell" className={styles.actions}>
                  <button type="button" onClick={() => setViewingId(quote._id)} title="View details" aria-label={`View ${quote.quoteNumber}`}><Eye size={16} /></button>
                  {canChange(quote) && editableStatuses.includes(quote.status) && <button type="button" disabled={busy} onClick={() => openEdit(quote)} title="Edit quote" aria-label={`Edit ${quote.quoteNumber}`}><Pencil size={15} /></button>}
                  <button type="button" onClick={() => printQuote(quote)} title="Print or save PDF" aria-label={`Print ${quote.invoiceNumber || quote.quoteNumber}`}><Printer size={16} /></button>
                  {canEmail && <button type="button" disabled={busy} onClick={() => void sendQuote(quote)} title="Email quote" aria-label={`Email quote ${quote.quoteNumber}`}><Mail size={16} /></button>}
                  {canDeleteQuote(quote) && <button className={styles.delete} type="button" disabled={busy} onClick={() => void deleteQuote(quote)} title="Delete quote" aria-label={`Delete ${quote.quoteNumber}`}><Trash2 size={15} /></button>}
                  {invoiceButton(quote)}
                </div>
              </div>;
            })}
          </div>}
        {filteredQuotes.length > 0 && <footer className={styles.footer}>
          <span>{filteredQuotes.length} of {quotes.length} quotes</span>
          <span>Filtered total <strong>{money(filteredQuotes.reduce((sum, row) => sum + Number(row.total || 0), 0))}</strong></span>
        </footer>}
      </section>
    </div>

    {showForm && (!editingId || (editingQuote && canChange(editingQuote) && editableStatuses.includes(editingQuote.status))) && <div className="crm-modal-backdrop" role="presentation"><section className={`crm-modal crm-quote-modal ${styles.editor}`} role="dialog" aria-modal={!showClientForm} aria-labelledby="quote-form-title">
      <div className="crm-modal-heading">
        <div className="crm-quote-heading-copy"><div className="crm-eyebrow">QUOTE DETAILS</div><h2 id="quote-form-title">{editingQuote ? `Edit ${editingQuote.quoteNumber}` : 'Create a quote'}</h2>
          <p>{isEmployee ? 'Choose an Admin package. Its tax rate and terms are locked for this quote.' : 'Client, services, tax, discount and validity.'}</p>
        </div>
        <div className="crm-quote-heading-actions">
          {!editingQuote && <button className="crm-primary-button" type="button" disabled={saving} onClick={() => setShowClientForm(true)}><Plus size={15} /> Add Client</button>}
          <button className="crm-icon-button" type="button" disabled={saving} onClick={() => { setShowForm(false); setEditingQuote(null); }} aria-label="Close"><X size={18} /></button>
        </div>
      </div>
      {createdClient && createdClient.id === form.clientId && (
        <PortalAlert title="Client added" tone={['Failed', 'Needs review'].includes(createdClient.invitationStatus) ? 'warning' : 'success'}
          message={`${createdClient.name} · ${createdClient.clientId}. ${clientInvitationNotice(createdClient.invitationStatus)}`}
          onDismiss={() => setCreatedClient(null)} />
      )}
      <form className="crm-contact-form crm-quote-form" onSubmit={saveQuote}>
        <div className={styles.formSection}><span>01</span> Client & dates</div>
        <label>Client<select name="clientId" required disabled={Boolean(editingQuote?.invoiceNumber)} value={form.clientId} onChange={setField}><option value="">Choose client</option>{clients.map((client) => <option value={client.id} key={client.id}>{client.name}{client.clientId ? ` · ${client.clientId}` : ''} — {client.email}</option>)}</select></label>
        <label>Quote title<input name="title" required minLength="2" maxLength="180" value={form.title} onChange={setField} placeholder="e.g. Website development proposal" /></label>
        <label>Created date<input name="createdDate" type="date" required value={form.createdDate} onChange={setField} /></label>
        <label>Valid until<input name="validUntil" type="date" min={form.createdDate} required value={form.validUntil} onChange={setField} /></label>
        <label className="crm-form-wide">Description<textarea name="description" rows="3" maxLength="10000" value={form.description} onChange={setField} placeholder="Introduce the proposal or describe the project scope." /></label>
        <div className="crm-quote-items-heading crm-form-wide"><div><h3 className={styles.formSection}><span>02</span> Line items</h3><p>Page 1 lists all items and prices. Item descriptions start on page 2.</p></div><button className="crm-secondary-button" type="button" disabled={form.items.length >= 100} onClick={addItem}><Plus size={14} /> Add item</button></div>
        {form.items.map((item, index) => <div className="crm-quote-item crm-form-wide" key={index}><div className="crm-quote-item-title"><strong>Item {index + 1}</strong><button type="button" onClick={() => removeItem(index)} disabled={form.items.length === 1} aria-label={`Remove item ${index + 1}`}><X size={15} /></button></div>
          {packages.length > 0 && <label className="crm-form-wide">{isEmployee ? 'Choose an Admin package' : 'Start from a package'}<select value={item.packageId || ''} onChange={(event) => choosePackage(index, event.target.value)}><option value="">Choose a package (optional)</option>{packages.map((plan) => <option key={plan._id} value={plan._id}>{plan.name} · {plan.price}</option>)}</select></label>}
          <div className="crm-quote-item-grid"><label>Item title<input required maxLength={160} value={item.title} onChange={(event) => updateItem(index, 'title', event.target.value)} placeholder="Service or deliverable" /></label><label>Qty<input type="number" min="0.01" max="1000000" step="0.01" required value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} /></label><label>Adjust (%)<input type="number" min="-100" max="1000" step="0.01" value={item.adjustmentPercent} onChange={(event) => updateItem(index, 'adjustmentPercent', event.target.value)} /></label><label>Rate (₹)<input type="number" min="0" max="1000000000" step="0.01" required value={item.rate} onChange={(event) => updateItem(index, 'rate', event.target.value)} /></label><strong className="crm-quote-line-total">{money(totals.items[index]?.amount || 0)}</strong></div>
          <label className="crm-form-wide">Description (optional)
            <textarea rows={item.packageId ? 4 : 2} maxLength={MAX_ITEM_DESCRIPTION} value={item.description} onChange={(event) => updateItem(index, 'description', event.target.value)} placeholder="Briefly describe this work" />
            <small>{(item.description || '').length.toLocaleString('en-IN')} / {MAX_ITEM_DESCRIPTION.toLocaleString('en-IN')} characters</small>
          </label>
        </div>)}
        <div className={styles.formSection}><span>03</span> Pricing & terms</div>
        <div className="crm-quote-tax-grid crm-form-wide"><label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={setField} readOnly={isEmployee} /><small>{isEmployee ? "Fixed by Admin; choosing a package loads its settings." : "You can adjust this for this quote."}</small></label><label>Discount<select name="discountType" value={form.discountType} onChange={setField}><option value="none">No discount</option><option value="percent">Percentage (%)</option><option value="fixed">Fixed amount (₹)</option></select></label><label>Discount value<input name="discountValue" type="number" min="0" max={form.discountType === 'percent' ? 100 : 1000000000} step="0.01" value={form.discountValue} onChange={setField} disabled={form.discountType === 'none'} /></label><label className="crm-quote-check"><input name="pricesIncludeTax" type="checkbox" checked={form.pricesIncludeTax} onChange={setField} /> Prices include tax</label></div>
        <div className="crm-quote-totals crm-form-wide"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div><div><span>Discount</span><strong>− {money(totals.discountTotal)}</strong></div><div><span>Tax</span><strong>{money(totals.taxTotal)}</strong></div><div className="grand-total"><span>Total due</span><strong>{money(totals.total)}</strong></div></div>
        <label className="crm-form-wide">Terms & Conditions<textarea name="terms" rows="4" maxLength="5000" value={form.terms} onChange={setField} readOnly={isEmployee} placeholder="Payment terms, delivery notes, and other conditions" /><small>{isEmployee ? "Fixed by Admin; choosing a package loads its settings." : "You can adjust these for this quote."}</small></label>
        {editingQuote && (isEmployee && !editableStatuses.includes(form.status) ? <label>Status (set by Admin)<input value={form.status} readOnly /></label> : <label>Status<select name="status" value={form.status} onChange={setField}>{editableStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>)}
        <div className="crm-form-actions crm-form-wide">
          <button type="button" className="crm-secondary-button" disabled={saving} onClick={() => { setShowForm(false); setEditingQuote(null); }}>Cancel</button>
          {!editingQuote && <button className="crm-secondary-button" disabled={saving} type="submit" value="draft">Save draft</button>}
          <button className="crm-primary-button" disabled={saving} type="submit" value="send"><Check size={15} />{saving ? 'Saving…' : editingQuote ? 'Save changes' : 'Create and email quote'}</button>
        </div>
      </form></section></div>}
    {showClientForm && <ClientForm invitation canManage={canManageClients} onClose={() => setShowClientForm(false)} onSubmit={addClientToQuote} />}

    {viewingQuote && <div className="crm-modal-backdrop" role="presentation">
      <section className={`crm-modal crm-quote-view-modal ${styles.editor}`} role="dialog" aria-modal="true" aria-labelledby="quote-view-title">
        <div className="crm-modal-heading">
          <div>
            <div className="crm-eyebrow">
              {hasInvoice(viewingQuote) && `INVOICE ${viewingQuote.invoiceNumber} · `}QUOTE {viewingQuote.quoteNumber}
            </div>
            <h2 id="quote-view-title">{viewingQuote.title}</h2>
            <p>{[viewingQuote.clientName, viewingQuote.clientCompany, viewingQuote.clientPhone, viewingQuote.clientEmail].filter(Boolean).join(' · ')}</p>
            <p>Created by {viewingQuote.createdByName || senderName(viewingQuote)}
              {viewingQuote.createdByEmail && ` · ${viewingQuote.createdByEmail}`}
              {viewingQuote.sentByEmail && viewingQuote.sentByEmail !== viewingQuote.createdByEmail &&
                ` · Sent by ${senderName(viewingQuote)} · ${viewingQuote.sentByEmail}`}
            </p>
          </div>
          <button className="crm-icon-button" type="button" onClick={() => setViewingId(null)} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="crm-quote-view-dates">
          <span><CalendarDays size={14} />Created {dateLabel(viewingQuote.createdDate)}</span>
          <span>{hasInvoice(viewingQuote) ? `Issued ${dateLabel(viewingQuote.invoiceIssuedAt || viewingQuote.acceptedAt)}` : `Valid until ${dateLabel(viewingQuote.validUntil)}`}</span>
        </div>
        {viewingQuote.description && <div className="crm-quote-view-description">{viewingQuote.description}</div>}
        <QuoteItems items={viewingQuote.items} />
        <div className="crm-quote-view-total">
          <p>Subtotal <strong>{money(viewingQuote.subtotal)}</strong></p>
          <p>Discount <strong>− {money(viewingQuote.discountTotal)}</strong></p>
          <p>Tax ({viewingQuote.pricesIncludeTax || viewingQuote.taxTotal ? viewingQuote.taxRate : 0}%) <strong>{money(viewingQuote.taxTotal)}</strong></p>
          <p className="grand-total">Total due <strong>{money(viewingQuote.total)}</strong></p>
        </div>
        {viewingQuote.terms && <div className="crm-quote-view-terms"><strong>Terms & Conditions</strong><p>{viewingQuote.terms}</p></div>}
        <div className="crm-form-actions">
          <button className="crm-secondary-button" type="button" onClick={() => printQuote(viewingQuote, { quotation: true })}><FileText size={14} /> Quotation PDF</button>
          {hasInvoice(viewingQuote) && <button className="crm-secondary-button" type="button" onClick={() => printQuote(viewingQuote)}><Printer size={14} /> Invoice PDF</button>}
          {invoiceButton(viewingQuote)}
          {canChange(viewingQuote) && editableStatuses.includes(viewingQuote.status) && <button className="crm-primary-button" type="button" onClick={() => { setViewingId(null); openEdit(viewingQuote); }}><Pencil size={14} /> Edit quote</button>}
        </div>
      </section>
    </div>}
  </>;
}
