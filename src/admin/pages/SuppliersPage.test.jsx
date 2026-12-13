import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('../../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN_USER = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'admin',
};
const TRAVELER_USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
};

function page(items = [], overrides = {}) {
  return { items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, ...overrides } };
}

const sampleSupplier = (overrides = {}) => ({
  _id: 's1', canonicalName: 'Adventure Hunza Tours', businessType: 'tour_operator',
  identityStatus: 'not_independently_verified',
  governmentRegistrationStatus: 'not_checked',
  licenceStatus: 'not_checked',
  partnershipStatus: 'no_agreement',
  isPublished: false,
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin supplier listing', () => {
  it('a traveler cannot use the admin supplier interface', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Administrators only')).toBeTruthy());
    expect(screen.queryByText('Adventure Hunza Tours')).toBeNull();
  });

  it('an unauthenticated visitor is asked to sign in', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Sign in required')).toBeTruthy());
  });

  it('an administrator sees the supplier list with its never-a-listing disclaimer', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleSupplier()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    expect(screen.getAllByText('Suppliers').length).toBeGreaterThan(0);
    expect(screen.getByText(/never a published listing, a verified licence/)).toBeTruthy();
    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 20 }), expect.anything());
  });

  it('a supplier with a not_checked government registration status never shows as verified', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: () => Promise.resolve(page([sampleSupplier()])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    const row = within(screen.getByText('Adventure Hunza Tours').closest('tr'));
    expect(row.getByText('Not checked')).toBeTruthy();
    expect(row.queryByText('Government record confirmed current')).toBeNull();
  });

  it('filters by business type and resets to page one', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleSupplier({ businessType: 'accommodation' })])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Filter suppliers by business type'), { target: { value: 'accommodation' } });
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ businessType: 'accommodation', page: 1 }), expect.anything()));
  });

  it('searches by name', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleSupplier()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Search suppliers by name'), { target: { value: 'hunza' } });
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'hunza', page: 1 }), expect.anything()));
  });

  it('paginates using the real pagination response', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleSupplier()], { page: 1, totalPages: 2 })));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Page 1 of 2')).toBeTruthy());
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.anything()));
  });

  it('shows the empty state for no matches', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSuppliers: () => Promise.resolve(page([])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No suppliers match these filters.')).toBeTruthy());
  });
});
