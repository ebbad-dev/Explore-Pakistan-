import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';

function statGrid() {
  return within(document.querySelector('.admin-stat-grid'));
}

vi.mock('../../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN_USER = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'admin',
};

function dashboardData(overrides = {}) {
  return {
    users: { total: 5, active: 4, suspended: 1 },
    destinations: { total: 10, published: 8, unpublished: 2 },
    packages: { total: 6, published: 5, unpublished: 1 },
    stories: { total: 3, published: 3, unpublished: 0 },
    bookingRequests: { total: 2, pending: 1, confirmed: 1, recent: [] },
    reviews: { total: 12, pending: 5, published: 6, rejected: 1 },
    recentActivity: [],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin dashboard review statistics', () => {
  it('shows a loading state before the API resolves', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    let resolveDashboard;
    const dashboardPromise = new Promise((resolve) => { resolveDashboard = resolve; });
    const getDashboard = vi.fn(() => dashboardPromise);
    vi.doMock('../../services/api/admin.js', () => ({ getDashboard }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(getDashboard).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Loading dashboard…')).toBeTruthy();
    await act(async () => { resolveDashboard(dashboardData()); await dashboardPromise; });
    await waitFor(() => expect(statGrid().getByText('Reviews')).toBeTruthy());
  });

  it('displays total, pending, published, and rejected review counts from the real API response', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getDashboard: () => Promise.resolve(dashboardData()) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(statGrid().getByText('Reviews')).toBeTruthy());
    expect(statGrid().getByText('12')).toBeTruthy();
    expect(statGrid().getByText('5 pending · 6 published · 1 rejected')).toBeTruthy();
  });

  it('never hardcodes the review counts — a different API response changes what is shown', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getDashboard: () => Promise.resolve(dashboardData({ reviews: { total: 0, pending: 0, published: 0, rejected: 0 } })),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(statGrid().getByText('Reviews')).toBeTruthy());
    expect(statGrid().getByText('0 pending · 0 published · 0 rejected')).toBeTruthy();
  });

  it('the Reviews stat card navigates to the pending-filtered review queue', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getDashboard: () => Promise.resolve(dashboardData()),
      listAdminReviews: () => Promise.resolve({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(statGrid().getByText('Reviews')).toBeTruthy());
    fireEvent.click(statGrid().getByText('Reviews'));

    await waitFor(() => expect(screen.getByLabelText('Filter reviews by status').value).toBe('pending'));
  });

  it('does not break the rest of the dashboard when the reviews block is missing from the response', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const { reviews, ...withoutReviews } = dashboardData();
    vi.doMock('../../services/api/admin.js', () => ({ getDashboard: () => Promise.resolve(withoutReviews) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(statGrid().getByText('Destinations')).toBeTruthy());
    expect(statGrid().queryByText('Reviews')).toBeNull();
    expect(statGrid().getByText('Users')).toBeTruthy();
    expect(statGrid().getByText('Tour packages')).toBeTruthy();
  });

  it('shows the existing error state, not a fake zero, when the dashboard request fails', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getDashboard: () => Promise.reject(new Error('network down')) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy());
    expect(document.querySelector('.admin-stat-grid')).toBeNull();
  });

  it('other existing dashboard cards and sections remain intact alongside the new Reviews card', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getDashboard: () => Promise.resolve(dashboardData({
        bookingRequests: { total: 1, pending: 1, confirmed: 0, recent: [{ id: 'b1', requestNumber: 'EP-1', packageTitle: 'Trek', status: 'pending', createdAt: '2026-06-01T00:00:00.000Z' }] },
      })),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => expect(statGrid().getByText('Reviews')).toBeTruthy());
    expect(statGrid().getByText('Users')).toBeTruthy();
    expect(statGrid().getByText('Destinations')).toBeTruthy();
    expect(statGrid().getByText('Tour packages')).toBeTruthy();
    expect(statGrid().getByText('Stories')).toBeTruthy();
    expect(statGrid().getByText('Booking inquiries')).toBeTruthy();
    expect(screen.getByText('Recent booking inquiries')).toBeTruthy();
    expect(screen.getByText(/EP-1 — Trek/)).toBeTruthy();
  });
});
