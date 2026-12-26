'use client';

import { RefreshForm } from './PortalRefresh';
import PortalAlert from './PortalAlert';
import DirectoryPhoto from './DirectoryPhoto';
import styles from './AccountDirectory.module.css';

import { useEffect, useRef, useState } from 'react';
import { Building2, X } from 'lucide-react';
import PasswordInput from '@/components/ui/PasswordInput';

export function clientFormPayload(form) {
  return Object.fromEntries(['name', 'company', 'email', 'phone', 'billingAddress', 'service', 'notes'].map((key) => [key, String(form.get(key) || '').trim()]));
}

export function clientRequestBody(form, invitation) {
  const profile = clientFormPayload(form);
  if (invitation) profile.sendInvitation = true;
  else if (form.get('password')) profile.password = String(form.get('password'));
  if (form.has('removeProfileImage')) profile.removeProfileImage = true;
  const photo = form.get('profileImage');
  if (!photo?.name) return profile;
  const body = new FormData();
  body.append('profile', JSON.stringify(profile));
  body.append('profileImage', photo);
  return body;
}

export function clientInvitationNotice(status) {
  if (status === 'Sent') return 'Sign-in details sent to the registered email.';
  if (status === 'Failed') return 'Sign-in email failed. An admin can retry it on the Clients page.';
  if (status === 'Cancelled') return 'Sign-in email cancelled. Check the client details before trying again.';
  if (status === 'Needs review') return 'Sign-in email delivery is unconfirmed. Check with the email provider.';
  return 'Sign-in email pending.';
}

export default function ClientForm({ client, invitation = false, canManage = false, onClose, onSubmit }) {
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

  return <dialog ref={dialog} className={'crm-modal crm-client-layer ' + styles.clientEditor}
    aria-labelledby="client-account-title" onCancel={(event) => {
      event.preventDefault();
      if (!saving) onClose();
    }}>
      <div className="crm-modal-heading">
        <div>
          <div className="crm-eyebrow">CLIENT ACCESS</div>
          <h2 id="client-account-title">{client ? `Edit ${client.clientId}` : 'Create client account'}</h2>
          <p>{client ? 'Update the client profile or set a new password.' : 'A client ID is assigned automatically.'}</p>
        </div>
        <button className="crm-icon-button" type="button" onClick={onClose} disabled={saving} aria-label="Close"><X size={18} /></button>
      </div>
      <PortalAlert title="Client could not be saved" message={error} onDismiss={() => setError('')} />
      <RefreshForm draftKey="client" className="crm-contact-form" onSubmit={submit} aria-busy={saving}>
        {canManage && <DirectoryPhoto kind="Client" account={client} disabled={saving} />}
        <label>Contact name<input name="name" required minLength="2" maxLength="160" defaultValue={client?.name || ''} placeholder="Client contact name" /></label>
        <label>Company (optional)<input name="company" maxLength="160" defaultValue={client?.company || ''} placeholder="Company name" /></label>
        <label>Email address<input name="email" type="email" required maxLength="254" defaultValue={client?.email || ''} placeholder="client@company.com" /></label>
        <label>Phone number<input name="phone" type="tel" maxLength="40" defaultValue={client?.phone || ''} placeholder="+91 …" /></label>
        <label className="crm-form-wide">Service or project<input name="service" maxLength="160" defaultValue={client?.service || ''} placeholder="Project or service" /></label>
        <label className="crm-form-wide">Billing address<textarea name="billingAddress" rows="2" maxLength="360" defaultValue={client?.billingAddress ?? client?.address ?? ''} placeholder="Street, city, state and PIN code for invoices" /></label>
        {invitation && <div className={styles.invitation}>
          <strong>Client password</strong>
          <p className="mt-1 text-sm leading-relaxed text-mist-500">The client will receive their ID, an automatically generated password and the beltus.in login link at their registered email address.</p>
        </div>}
        {!invitation && <label className="crm-form-wide">{client ? 'Change password (optional)' : 'Initial password'}<PasswordInput name="password" required={!client} minLength="12" maxLength="128" autoComplete="new-password" placeholder={client ? 'Leave blank to keep current password' : 'At least 12 characters'} className="crm-password-input" /></label>}
        <label className="crm-form-wide">Account notes<textarea name="notes" rows="3" maxLength="1000" defaultValue={client?.notes || ''} placeholder="These notes are visible in the client portal" /></label>
        <div className="crm-form-actions">
          <button type="button" className="crm-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="crm-primary-button" disabled={saving}><Building2 size={15} /> {saving ? 'Saving…' : client ? 'Save client' : 'Create client'}</button>
        </div>
      </RefreshForm>
  </dialog>;
}
