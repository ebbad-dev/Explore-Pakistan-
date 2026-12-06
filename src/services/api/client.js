// Thin fetch wrapper around the backend's {success, message, data|errors}
// envelope (server/src/utils/apiResponse.js) — the one place that knows that
// shape, so callers just get data back or a thrown ApiError.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function apiFetch(path, { signal } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  let body;
  try {
    body = await res.json();
  } catch {
    throw new ApiError('The server returned an unexpected response.', res.status);
  }

  if (!res.ok || !body?.success) {
    throw new ApiError(body?.message || 'Something went wrong.', res.status, body?.errors || []);
  }
  return body.data;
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
