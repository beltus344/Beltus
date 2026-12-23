'use client';

import { useEffect, useState } from 'react';
import { Building2, FilePlus2, FileText, MapPin, NotebookText, ReceiptText, RefreshCw, UserRound } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { hasInvoice, openQuotePdf } from '@/lib/api/quote-pdf';
import AccountProfile, { Panel } from './AccountProfile';
import styles from './AccountProfile.module.css';

const sections = [
  ['overview', 'Overview', UserRound],
  ['quotes', 'Quotes', FileText],
  ['invoices', 'Invoices', ReceiptText],
];
const dates = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dateLabel = (value) => value ? dates.format(new Date(value)) : 'Not provided';
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });

function Documents({ clientId, invoices = false, recent = false }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/quotes?clientId=' + encodeURIComponent(clientId), { signal: controller.signal, cache: 'no-store' })
      .then(({ quotes }) => {
        if (!controller.signal.aborted) setRows(quotes.filter((entry) => entry.clientId === clientId));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load the billing history.');
      });
    return () => controller.abort();
  }, [clientId, version]);

  async function preview(quote) {
    setError('');
    setBusy(quote._id);
    try { await openQuotePdf(quote, { quotation: !invoices }); }
    catch (problem) { setError(problem.message || 'Could not open the PDF.'); }
    finally { setBusy(''); }
  }

  const documents = invoices ? rows?.filter(hasInvoice).sort((a, b) => new Date(b.invoiceIssuedAt) - new Date(a.invoiceIssuedAt))
    : recent ? rows?.slice(0, 3) : rows;
  const title = invoices ? 'Invoices' : recent ? 'Recent quotes' : 'Quotes';
  return <Panel title={title} icon={invoices ? ReceiptText : FileText} tone={invoices ? 'teal' : 'blue'}>
    {error && <p className={styles.loadError} role="alert">{error}
      {!rows && <button type="button" onClick={() => { setError(''); setVersion((n) => n + 1); }}><RefreshCw size={14} />Retry</button>}
    </p>}
    {!rows && !error && <p role="status">Loading billing history…</p>}
    {documents?.length === 0 && <p>No {invoices ? 'invoices' : 'quotes'} available for this client.</p>}
    {documents?.length > 0 && <ul className={styles.documents}>
      {documents.map((quote) => {
        const number = invoices ? quote.invoiceNumber : quote.quoteNumber;
        return <li key={quote._id}>
          <div><strong>{quote.title}</strong><p>{number} · {dateLabel(invoices ? quote.invoiceIssuedAt : quote.createdDate)}</p></div>
          <div><strong>{currency.format(quote.total)}</strong><p>{invoices ? 'Issued' : quote.status}</p></div>
          <button type="button" disabled={Boolean(busy)} aria-label={'View PDF for ' + number} onClick={() => preview(quote)}>
            <FileText size={15} />{busy === quote._id ? 'Opening…' : 'View PDF'}
          </button>
        </li>;
      })}
    </ul>}
  </Panel>;
}

function Overview({ client, canManage }) {
  return <>
    <Panel title="Account details" icon={Building2} tone="blue" fields={[
      ['Contact name', client.name], ['Company', client.company],
      ...(canManage ? [['Service or project', client.service], ['Registered on', dateLabel(client.registeredAt)]]
        : [['Email address', client.email], ['Client ID', client.clientId]]),
    ]} />
    {canManage ? <>
      <Panel title="Billing address" icon={MapPin} tone="violet">
        <p className={styles.description}>{client.billingAddress || client.address || 'No billing address added.'}</p>
      </Panel>
      <Panel title="Account notes" icon={NotebookText} tone="teal">
        <p className={styles.description}>{client.notes || 'No account notes added.'}</p>
      </Panel>
    </> : <Documents clientId={client.id} recent />}
  </>;
}

export default function ClientProfilePage({ client, onEdit, onQuote, fullDirectory, ...props }) {
  return <AccountProfile {...props} kind="Client" account={client} identifier={client?.clientId}
    subtitle={client?.company || 'Client'} sections={sections} showPhone={Boolean(fullDirectory || onEdit)} onEdit={onEdit}
    action={client?.status === 'Active' &&
      <button type="button" className={onEdit ? undefined : styles.primary} onClick={() => onQuote(client)}>
        <FilePlus2 size={16} />Create quote
      </button>}>
    {(section) => section === 'overview' ? <Overview client={client} canManage={Boolean(fullDirectory || onEdit)} />
      : <Documents clientId={client.id} invoices={section === 'invoices'} />}
  </AccountProfile>;
}
