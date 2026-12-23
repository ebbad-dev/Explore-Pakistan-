import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: '2026-01-01T00:00:00.000Z', emailVerified: true, role: 'admin',
};

async function mount({ user = ADMIN, fetchEnquiryReport = vi.fn() } = {}) {
  vi.resetModules();
  vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(user) }));
  vi.doMock('../../services/api/reports.js', () => ({ fetchEnquiryReport }));
  const { App } = await import('../../main.jsx');
  window.history.pushState({}, '', '/admin/reports');
  render(<App />);
  return fetchEnquiryReport;
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));

function stubDownload() {
  URL.createObjectURL = vi.fn(() => 'blob:report');
  URL.revokeObjectURL = vi.fn();
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
  vi.resetModules();
});

describe('Admin CSV report route', () => {
  it('is not offered to a traveller', async () => {
    await mount({ user: { ...ADMIN, role: 'traveler' } });
    await screen.findByText('Administrators only');
    expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull();
  });

  it('downloads the report for the chosen filters and states the timezone', async () => {
    const click = stubDownload();
    const fetchReport = await mount({
      fetchEnquiryReport: vi.fn(() => Promise.resolve({ blob: new Blob(['x']), rowCount: 3, filename: 'report.csv' })),
    });
    await screen.findByText(/Asia\/Karachi, UTC\+05:00/);
    fireEvent.change(screen.getByLabelText('Records'), { target: { value: 'supplier' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'closed' } });
    fireEvent.change(screen.getByLabelText('Submitted from'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Submitted to'), { target: { value: '2026-03-31' } });
    submit();

    await screen.findByText('Report downloaded. Records: 3.');
    expect(fetchReport).toHaveBeenCalledWith(
      { type: 'supplier', status: 'closed', from: '2026-03-01', to: '2026-03-31' }, expect.anything(),
    );
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('downloads nothing when no record matches', async () => {
    const click = stubDownload();
    await mount({ fetchEnquiryReport: vi.fn(() => Promise.resolve({ blob: new Blob([]), rowCount: 0, filename: 'r.csv' })) });
    await screen.findByRole('button', { name: 'Download CSV' });
    submit();
    await screen.findByText('No records match these filters. Nothing was downloaded.');
    expect(click).not.toHaveBeenCalled();
  });

  it('shows the server error', async () => {
    await mount({ fetchEnquiryReport: vi.fn(() => Promise.reject(new Error('Narrow the date range or filters.'))) });
    await screen.findByRole('button', { name: 'Download CSV' });
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Narrow the date range or filters.');
  });

  it('does not request a reversed date range', async () => {
    const fetchReport = await mount();
    await screen.findByRole('button', { name: 'Download CSV' });
    fireEvent.change(screen.getByLabelText('Submitted from'), { target: { value: '2026-03-31' } });
    fireEvent.change(screen.getByLabelText('Submitted to'), { target: { value: '2026-03-01' } });
    submit();
    await screen.findByRole('alert');
    expect(fetchReport).not.toHaveBeenCalled();
  });
});

describe('fetchEnquiryReport', () => {
  async function load(response) {
    vi.doUnmock('../../services/api/reports.js');
    vi.resetModules();
    const fetchMock = vi.fn(() => Promise.resolve(response));
    vi.stubGlobal('fetch', fetchMock);
    const { fetchEnquiryReport } = await import('../../services/api/reports.js');
    return { fetchEnquiryReport, fetchMock };
  }

  it('sends the session cookie, omits an empty status and reads the row count', async () => {
    const headers = new Headers({ 'Content-Type': 'text/csv; charset=utf-8', 'X-Report-Row-Count': '2' });
    const { fetchEnquiryReport, fetchMock } = await load({ ok: true, headers, blob: () => Promise.resolve(new Blob(['x'])) });
    const report = await fetchEnquiryReport({ type: 'all', status: '', from: '2026-03-01', to: '2026-03-31' });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/admin\/reports\/enquiries\.csv\?type=all&from=2026-03-01&to=2026-03-31$/);
    expect(options).toMatchObject({ credentials: 'include', cache: 'no-store' });
    await waitFor(() => expect(report.rowCount).toBe(2));
  });

  it('turns an error envelope into an ApiError with its status', async () => {
    const { fetchEnquiryReport } = await load({
      ok: false, status: 403, headers: new Headers(),
      json: () => Promise.resolve({ success: false, message: 'You do not have permission to do that.' }),
    });
    await expect(fetchEnquiryReport({ type: 'all', from: '2026-03-01', to: '2026-03-31' }))
      .rejects.toMatchObject({ status: 403, message: 'You do not have permission to do that.' });
  });
});
