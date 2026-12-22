import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import { DataTable } from './components/DataTable.jsx';

vi.mock('../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN_USER = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: '2026-01-01T00:00:00.000Z', emailVerified: true, role: 'admin',
};

function dashboardData(overrides = {}) {
  return {
    users: { total: 5, active: 4, suspended: 1 },
    destinations: { total: 10, published: 8, unpublished: 2 },
    packages: { total: 6, published: 5, unpublished: 1 },
    stories: { total: 3, published: 3, unpublished: 0 },
    bookingRequests: { total: 9, pending: 4, confirmed: 1, recent: [] },
    supplierEnquiries: { total: 7, pending: 2, supplierContacted: 1, recent: [] },
    reviews: { total: 12, pending: 5, published: 6, rejected: 1 },
    recentActivity: [],
    ...overrides,
  };
}

async function renderAdmin(api, path = '/admin') {
  vi.doMock('../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
  vi.doMock('../services/api/admin.js', () => api);
  vi.resetModules();
  const { App } = await import('../main.jsx');
  window.history.pushState({}, '', path);
  render(<App />);
}

const queue = () => screen.getByRole('region', { name: 'Needs attention' });

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('U6 dashboard queues', () => {
  it('lists pending work in priority order, ahead of totals, with real routes', async () => {
    await renderAdmin({ getDashboard: () => Promise.resolve(dashboardData()) });
    await screen.findByText('Needs attention');

    const headings = within(queue()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Pending booking inquiries', 'Pending supplier enquiries', 'Reviews awaiting moderation']);
    const hrefs = within(queue()).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/admin/booking-requests', '/admin/supplier-enquiries', '/admin/reviews?status=pending']);
    const grid = document.querySelector('.admin-stat-grid');
    expect(queue().compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('omits absent blocks and does not turn a missing count into zero', async () => {
    const data = dashboardData({ bookingRequests: { total: 9, confirmed: 1, recent: [] } });
    delete data.supplierEnquiries;
    delete data.reviews;
    await renderAdmin({ getDashboard: () => Promise.resolve(data) });
    await screen.findByText('Needs attention');

    expect(within(queue()).getAllByRole('listitem')).toHaveLength(1);
    expect(within(queue()).getByText('—')).toBeTruthy();
    expect(within(queue()).queryByText('0')).toBeNull();
  });

  it('describes empty recent lists without contradicting nonzero dashboard totals', async () => {
    await renderAdmin({ getDashboard: () => Promise.resolve(dashboardData()) });
    await screen.findByText('No recent booking inquiries to display.');
    expect(screen.getByText('No recent supplier enquiries to display.')).toBeTruthy();
    expect(screen.queryByText('No inquiries have been submitted yet.')).toBeNull();
    expect(screen.queryByText('No supplier enquiries have been submitted yet.')).toBeNull();
  });

  it('reserves never-submitted copy for verified zero totals', async () => {
    const data = dashboardData({
      bookingRequests: { total: 0, pending: 0, confirmed: 0, recent: [] },
      supplierEnquiries: { total: 0, pending: 0, supplierContacted: 0, recent: [] },
    });
    await renderAdmin({ getDashboard: () => Promise.resolve(data) });
    await screen.findByText('No inquiries have been submitted yet.');
    expect(screen.getByText('No supplier enquiries have been submitted yet.')).toBeTruthy();
    expect(screen.queryByText('No recent booking inquiries to display.')).toBeNull();
    expect(screen.queryByText('No recent supplier enquiries to display.')).toBeNull();
  });

  it('retries a failed dashboard request', async () => {
    const getDashboard = vi.fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(dashboardData());
    await renderAdmin({ getDashboard });

    await screen.findByText("Couldn't load the dashboard");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Needs attention');
    expect(getDashboard).toHaveBeenCalledTimes(2);
  });
});

describe('U6 navigation menu', () => {
  it('exposes all twelve routes and closes on Escape with focus returned', async () => {
    await renderAdmin({ getDashboard: () => Promise.resolve(dashboardData()) });
    await screen.findByText('Needs attention');

    const nav = screen.getByRole('navigation', { name: 'Admin sections' });
    expect(within(nav).getAllByRole('link')).toHaveLength(12);
    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('admin-sidebar');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(within(nav).getByRole('link', { name: 'Dashboard' }));
    expect(document.querySelector('main.admin-content').hasAttribute('inert')).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    expect(document.querySelector('main.admin-content').hasAttribute('inert')).toBe(false);
  });

  it('moves focus to the page content after choosing a menu link', async () => {
    await renderAdmin({ getDashboard: () => Promise.resolve(dashboardData()) });
    await screen.findByText('Needs attention');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const nav = screen.getByRole('navigation', { name: 'Admin sections' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Dashboard' }));

    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('main.admin-content')));
  });
  it('hands focus to the new admin content when a different pathname remounts the route boundary', async () => {
    await renderAdmin({
      getDashboard: () => Promise.resolve(dashboardData()),
      listAuditLogs: () => Promise.resolve({ items: [], pagination: { page: 1, totalPages: 1 } }),
    });
    await screen.findByText('Needs attention');
    const previousMain = document.querySelector('main.admin-content');
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('link', { name: 'Audit logs' }));
    await screen.findByText('No administrative activity matches these filters.');
    expect(window.location.pathname).toBe('/admin/audit-logs');
    expect(document.querySelector('main.admin-content')).not.toBe(previousMain);
    expect(screen.getByRole('button', { name: 'Open navigation' }).getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('main.admin-content')));
  });
});

describe('U6 tables and audit filters', () => {
  it('gives the table a focusable, named scroll region with column scope', () => {
    render(
      <DataTable
        label="Sample table"
        rows={[{ _id: '1', name: 'Sample' }]}
        columns={[{ key: 'name', header: 'Name' }, { key: 'actions', header: '', render: () => <button type="button">Open</button> }]}
      />,
    );
    const region = screen.getByRole('region', { name: 'Sample table' });
    expect(region.getAttribute('tabindex')).toBe('0');
    const headers = within(region).getAllByRole('columnheader');
    expect(headers.map((h) => h.getAttribute('scope'))).toEqual(['col', 'col']);
    expect(headers[1].getAttribute('aria-label')).toBe('Actions');
    expect(within(region).getByRole('button', { name: 'Open' })).toBeTruthy();
  });

  it('names the audit filters and retries with the same query', async () => {
    const listAuditLogs = vi.fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue({ items: [], pagination: { page: 1, totalPages: 1 } });
    await renderAdmin({ listAuditLogs }, '/admin/audit-logs');

    await screen.findByText("Couldn't load audit logs");
    expect(screen.getByLabelText('Filter audit logs by resource type')).toBeTruthy();
    expect(screen.getByLabelText('Filter audit logs by action')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByText('No administrative activity matches these filters.');
    expect(listAuditLogs).toHaveBeenCalledTimes(2);
    expect(listAuditLogs.mock.calls[1][0]).toEqual(listAuditLogs.mock.calls[0][0]);
  });
});
