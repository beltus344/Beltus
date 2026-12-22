'use client';

import PortalAlert from './PortalAlert';

import { useEffect, useRef, useState } from 'react';
import { Building2, X } from 'lucide-react';
import PasswordInput from '@/components/ui/PasswordInput';

export function clientFormPayload(form) {
  return Object.fromEntries(['name', 'company', 'email', 'phone', 'billingAddress', 'service', 'notes'].map((key) => [key, String(form.get(key) || '').trim()]));
}

export function clientInvitationNotice(status) {
  if (status === 'Sent') return 'Sign-in details sent to the registered email.';
  if (status === 'Failed') return 'Sign-in email failed. An admin can retry it on the Clients page.';
  if (status === 'Needs review') return 'Sign-in email delivery is unconfirmed. Check with the email provider.';
  return 'Sign-in email pending.';
}

export default function ClientForm({ client, invitation = false, onClose, onSubmit }) {
  const dialog = useRef(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const layer = dialog.current;
    if (!layer) return;
    layer.showModal();
    return () => layer.close();
  }, []);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await onSubmit(new FormData(event.currentTarget));
    } catch (error) {
      const details = error.fields?.map(({ field, message }) => `${field}: ${message}`).join(' ');
      setError(details || error.message || 'Could not save client account.');
    } finally {
      setSaving(false);
    }
  };

  const content = <>

      <div className="crm-modal-heading">
        <div>
          <div className="crm-eyebrow">CLIENT ACCESS</div>
          <h2 id="client-account-title">{client ? `Edit ${client.clientId}` : 'Create client account'}</h2>
          <p>{client ? 'Update the client profile or set a new password.' : 'A client ID is assigned automatically.'}</p>
        </div>
        <button className="crm-icon-button" type="button" onClick={onClose} disabled={saving} aria-label="Close"><X size={18} /></button>
      </div>
      <PortalAlert title="Client could not be saved" message={error} onDismiss={() => setError('')} />
      <form className="crm-contact-form" onSubmit={submit} aria-busy={saving}>
        <label>Contact name<input name="name" required minLength="2" maxLength="160" defaultValue={client?.name || ''} placeholder="Client contact name" /></label>
        <label>Company<input name="company" required maxLength="160" defaultValue={client?.company || ''} placeholder="Company name" /></label>
        <label>Email address<input name="email" type="email" required maxLength="254" defaultValue={client?.email || ''} placeholder="client@company.com" /></label>
        <label>Phone number<input name="phone" type="tel" maxLength="40" defaultValue={client?.phone || ''} placeholder="+91 …" /></label>
        <label>Service or project<input name="service" maxLength="160" defaultValue={client?.service || ''} placeholder="Project or service" /></label>
        <label className="crm-form-wide">Billing address<textarea name="billingAddress" rows="2" maxLength="360" defaultValue={client?.billingAddress ?? client?.address ?? ''} placeholder="Street, city, state and PIN code for invoices" /></label>
        {invitation && <div className="crm-form-wide">
          <strong>Client password</strong>
          <p className="mt-1 text-sm leading-relaxed text-mist-500">The client will receive their ID, an automatically generated password and the beltus.in login link at their registered email address.</p>
        </div>}
        {!invitation && <label>{client ? 'Change password (optional)' : 'Initial password'}<PasswordInput name="password" required={!client} minLength="12" maxLength="128" autoComplete="new-password" placeholder={client ? 'Leave blank to keep current password' : 'At least 12 characters'} className="crm-password-input" /></label>}
        <label className="crm-form-wide">Account notes<textarea name="notes" rows="3" maxLength="1000" defaultValue={client?.notes || ''} placeholder="Optional notes for your team" /></label>
        <div className="crm-form-actions">
          <button type="button" className="crm-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="crm-primary-button" disabled={saving}><Building2 size={15} /> {saving ? 'Saving…' : client ? 'Save client' : 'Create client'}</button>
        </div>
      </form>
  </>;

  if (invitation) return <dialog ref={dialog} className="crm-modal crm-client-layer" aria-labelledby="client-account-title" onCancel={(event) => {
    event.preventDefault();
    if (!saving) onClose();
  }}>{content}</dialog>;

  return <div className="crm-modal-backdrop" role="presentation">
    <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="client-account-title">{content}</section>
  </div>;
}
