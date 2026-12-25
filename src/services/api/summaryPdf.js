// Enquiry summary PDF client. apiFetch only handles the JSON envelope, so this
// file download has its own fetch; errors still surface as ApiError.

import { API_BASE_URL, ApiError } from './client.js';

const KINDS = {
  inquiry: { path: 'booking-requests', name: 'booking-inquiry' },
  enquiry: { path: 'supplier-enquiries', name: 'supplier-enquiry' },
};

// Built here (not read from Content-Disposition, which cross-origin responses
// hide) with the same allowlist as the server.
export function summaryPdfFilename(kind, reference) {
  const safe = /^[A-Z0-9-]{1,40}$/.test(reference) ? reference : 'summary';
  return `explore-pakistan-${KINDS[kind].name}-${safe}.pdf`;
}

export async function fetchSummaryPdf(kind, id, { admin = false, signal } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${admin ? '/admin' : ''}/${KINDS[kind].path}/${encodeURIComponent(id)}/summary.pdf`, {
      signal, credentials: 'include', cache: 'no-store',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.message || 'Could not create the PDF.', res.status, body?.errors || []);
  }
  if (!res.headers.get('Content-Type')?.startsWith('application/pdf')) {
    throw new ApiError('The server returned an unexpected response.', res.status);
  }
  return res.blob();
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
