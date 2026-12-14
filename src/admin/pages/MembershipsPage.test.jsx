import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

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

const sampleMembership = (overrides = {}) => ({
  _id: 'm1',
  userId: { _id: 'u1', name: 'Real Traveler', email: 'traveler@example.com' },
  planId: 'trailblazer', status: 'active',
  startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1e10).toISOString(),
  lastPaymentId: 'pay1',
  ...overrides,
});

const samplePayment = (overrides = {}) => ({
  _id: 'pay1', orderRef: 'EP-MEM-20261214-AB12CD',
  userId: { _id: 'u1', name: 'Real Traveler', email: 'traveler@example.com' },
  planId: 'trailblazer', provider: 'mock', status: 'completed',
  amount: 3999, currency: 'PKR',
  events: [{ source: 'webhook', receivedAt: new Date().toISOString() }],
  createdAt: new Date().toISOString(),
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin memberships listing', () => {
  it('a traveler cannot use the admin memberships interface', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/memberships');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Administrators only')).toBeTruthy());
  });

  it('an administrator sees real memberships, each tied to a real account', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleMembership()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminMemberships: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/memberships');
    render(<App />);

    await waitFor(() => expect(screen.getByText('traveler@example.com')).toBeTruthy());
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 20 }), expect.anything());
  });

  it('shows the empty state for no matches', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminMemberships: () => Promise.resolve(page([])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/memberships');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No memberships match these filters.')).toBeTruthy());
  });
});

describe('Admin payments listing and detail', () => {
  it('lists payments with status and amount, never a fabricated refund', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminPayments: () => Promise.resolve(page([samplePayment()])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/payments');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EP-MEM-20261214-AB12CD')).toBeTruthy());
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
    expect(screen.queryByText(/refunded/)).toBeNull();
  });

  it('a completed payment offers recording a refund, and is explicit that this never contacts the provider', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminPayment: () => Promise.resolve(samplePayment()),
      recordPaymentRefund: vi.fn((id, body) => Promise.resolve(samplePayment({ status: 'refunded', refundedAmount: body.amount, refundedAt: new Date().toISOString(), refundNote: body.note }))),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/payments/pay1');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EP-MEM-20261214-AB12CD')).toBeTruthy());
    expect(screen.getByText(/never contacts/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/How\/where this refund was actually issued/), { target: { value: 'Refunded via mock dashboard, ref #99.' } });
    fireEvent.click(screen.getByRole('button', { name: /Record refund/ }));

    await waitFor(() => expect(screen.getByText(/Refund recorded/)).toBeTruthy());
  });

  it('refuses to record a refund without an explanation of where it actually happened', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const refundMock = vi.fn();
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminPayment: () => Promise.resolve(samplePayment()),
      recordPaymentRefund: refundMock,
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/payments/pay1');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EP-MEM-20261214-AB12CD')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Record refund/ }));

    await waitFor(() => expect(screen.getByText(/required/)).toBeTruthy());
    expect(refundMock).not.toHaveBeenCalled();
  });
});
