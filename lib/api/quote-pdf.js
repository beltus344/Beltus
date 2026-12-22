import { apiRequest } from './client';

export const hasInvoice = (quote) => ['Accepted', 'Invoiced'].includes(quote.status);

export async function openQuotePdf(quote, { clientPortal = false, download = false, quotation = false, invoicePreview = false } = {}) {
  const preview = download ? null : window.open('about:blank', '_blank');
  if (preview) preview.opener = null;

  try {
    const base = clientPortal ? '/quotes/portal' : '/quotes';
    const path = `${base}/${encodeURIComponent(quote._id)}/pdf`;
    const params = new URLSearchParams();
    if (invoicePreview) params.set('document', 'invoice-preview');
    else if (quotation) params.set('document', 'quotation');
    if (!preview) params.set('download', 'true');
    const { data: blob, headers } = await apiRequest(params.size ? `${path}?${params}` : path, {
      cache: 'no-store',
      responseType: 'blob',
      includeHeaders: true,
    });
    if (blob.type?.split(';')[0] !== 'application/pdf') throw new Error('Could not load the billing PDF.');

    const url = URL.createObjectURL(blob);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (preview) {
      preview.location.replace(url);
    } else {
      const filename = /filename="(Beltus-[a-zA-Z0-9_-]+\.pdf)"/i.exec(headers['content-disposition'])?.[1];
      const number = (!quotation && hasInvoice(quote) && quote.invoiceNumber) || quote.quoteNumber;
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || `Beltus-${number}.pdf`;
      link.click();
    }
  } catch (error) {
    preview?.close();
    throw error;
  }
}
