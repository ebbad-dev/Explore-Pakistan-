// Thin fetch wrapper around the backend's {success, message, data|errors}
// envelope (server/src/utils/apiResponse.js) — the one place that knows that
// shape, so callers just get data back or a thrown ApiError.

export function resolveApiBaseUrl(configured, production) {
  const selected = typeof configured === 'string' && configured.trim()
    ? configured.trim()
    : production ? '/api/v1' : 'http://localhost:4000/api/v1';
  return selected.replace(/\/+$/, '');
}

// A production build must never silently send public visitors to their own localhost.
// The deployment's same-origin proxy forwards /api/v1 to the selected HTTPS backend.
export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD);

export class ApiError extends Error {
  constructor(message, status, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function apiFetch(path, { signal, method = 'GET', body: requestBody, headers } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      signal,
      method,
      // Auth (Phase 5) is a server-managed session cookie, never a token in
      // localStorage — every request must carry it, including same-origin
      // destinations/packages reads, so a signed-in user's requests are
      // identifiable where relevant (e.g. future per-user features).
      credentials: 'include',
      headers: requestBody !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: requestBody !== undefined ? JSON.stringify(requestBody) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  let responseBody;
  try {
    responseBody = await res.json();
  } catch {
    throw new ApiError('The server returned an unexpected response.', res.status);
  }

  if (!res.ok || !responseBody?.success) {
    throw new ApiError(responseBody?.message || 'Something went wrong.', res.status, responseBody?.errors || []);
  }
  return responseBody.data;
}

// Walks every page of a paginated list endpoint and returns the combined
// `items`. The datasets involved (destinations, packages) are small and
// fixed-size, so one or two pages covers them — this just avoids silently
// truncating to the API's default/limit if either dataset grows.
export async function fetchAllPages(path, { signal, limit = 50 } = {}) {
  const items = [];
  let page = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const sep = path.includes('?') ? '&' : '?';
    const data = await apiFetch(`${path}${sep}page=${page}&limit=${limit}`, { signal });
    items.push(...data.items);
    if (!data.pagination || page >= data.pagination.totalPages) break;
    page += 1;
  }
  return items;
}
