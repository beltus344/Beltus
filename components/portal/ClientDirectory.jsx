'use client';

import { FilePlus2, Mail, Pencil, Trash2, UserRound, UserRoundCheck, UserX } from 'lucide-react';
import AccountDirectory from './AccountDirectory';

export const clientDirectoryPath = '/portal/clients';
export const clientProfilePath = (client) => clientDirectoryPath + '/' + encodeURIComponent(client.id);

export function matchesClient(client, { query = '', company, status }) {
  if (status && client.status !== status) return false;
  if (company && client.company !== company) return false;
  return [client.name, client.clientId, client.company, client.service, client.email, client.phone]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

const config = {
  kind: 'Client', title: 'Clients', region: 'Client accounts', viewKey: 'beltus.clientDirectory.view',
  idKey: 'clientId', groupKey: 'company', groupLabel: 'Company', groupPlural: 'companies', column: 'Service',
  placeholder: 'Search by name, ID, email or company',
  summary: (total, groups) => total + (total === 1 ? ' client' : ' clients') + ' · ' +
    groups + (groups === 1 ? ' company' : ' companies'),
  subtitle: (client) => client.company || 'No company added',
  detail: (client) => client.service || 'No service added',
  matches: matchesClient,
  compare: (a, b) => a.clientId.localeCompare(b.clientId, 'en', { numeric: true }),
  profilePath: clientProfilePath,
  menu(client, actions) {
    const active = client.status === 'Active';
    const retry = ['Failed', 'Pending'].includes(client.invitationStatus) ||
      (client.legacyInvitation && client.invitationStatus === 'Sent');
    return [
      ['View Profile', UserRound, actions.view],
      actions.edit && ['Edit Details', Pencil, actions.edit],
      active && ['Create quote', FilePlus2, actions.quote],
      active && actions.resend && retry && [
        client.legacyInvitation && client.invitationStatus !== 'Pending' ? 'Send new sign-in details' : 'Retry sign-in email',
        Mail, actions.resend,
      ],
      actions.status && [active ? 'Deactivate Client' : 'Activate Client', active ? UserX : UserRoundCheck, actions.status, 'statusAction'],
      actions.remove && ['Delete Client', Trash2, actions.remove, 'remove'],
    ];
  },
};

// Employees receive only active contacts from the quote client picker.
const contactConfig = {
  ...config, column: 'Company', subtitle: () => 'Client', detail: (client) => client.company || 'No company added',
};

export default function ClientDirectory({ clients, ...props }) {
  return <AccountDirectory config={props.actions.edit || props.fullDirectory ? config : contactConfig} accounts={clients} {...props} />;
}
