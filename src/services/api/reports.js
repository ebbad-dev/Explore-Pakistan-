// Admin CSV report client. apiFetch only handles the JSON envelope, so this
// file download has its own fetch; errors still surface as ApiError.

import { API_BASE_URL, ApiError } from './client.js';

export async function fetchEnquiryReport({ type, status, from, to }, { signal } = {}) {
  const query = new URLSearchParams(
    Object.entries({ type, status, from, to }).filter(([, value]) => value),
  );

  let res;
  try {
    res = await fetch(`${API_BASE_URL}/admin/reports/enquiries.csv?${query}`, {
      signal, credentials: 'include', cache: 'no-store',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const errors = body?.errors || [];
    throw new ApiError(errors[0]?.message || body?.message || 'Could not create the report.', res.status, errors);
  }
  if (!res.headers.get('Content-Type')?.startsWith('text/csv')) {
    throw new ApiError('The server returned an unexpected response.', res.status);
  }

  const count = res.headers.get('X-Report-Row-Count');
  return {
    blob: await res.blob(),
    rowCount: count === null ? null : Number(count),
    filename: `explore-pakistan-enquiries_${from}_to_${to}_PKT.csv`,
  };
}
