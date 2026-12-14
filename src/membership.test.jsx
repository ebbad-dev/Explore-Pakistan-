import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const TRAVELER_USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
};

const getMyMembershipMock = vi.fn(() => Promise.resolve({ plan: { id: 'explorer', pricePkr: 0, discountRate: 0, limits: { trips: 3, collections: 2 } }, membership: null }));
const checkoutMock = vi.fn(() => Promise.resolve({ paymentId: 'pay1', checkoutUrl: 'https://mock-payments.invalid/checkout/abc', method: 'GET', formFields: null }));

vi.mock('./services/api/memberships.js', () => ({
  getMyMembership: (...args) => getMyMembershipMock(...args),
  checkout: (...args) => checkoutMock(...args),
  getPayment: vi.fn(),
  verifyPayment: vi.fn(),
  newIdempotencyKey: () => 'test-idempotency-key',
}));

afterEach(() => {
  cleanup();
  getMyMembershipMock.mockClear();
  checkoutMock.mockClear();
});

describe('Membership page — real server-authoritative checkout', () => {
  it('a guest sees Explorer as the current plan and is asked to sign in before choosing a paid plan', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.resetModules();
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/membership');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Choose how you travel with us')).toBeTruthy());
    expect(screen.getAllByText('Current plan').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Choose Explorer Plus/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Create a free profile/)).toBeTruthy();
    expect(getMyMembershipMock).not.toHaveBeenCalled();
  });

  it('a signed-in Explorer user can start a real checkout, and nothing claims a charge happened before the redirect', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/membership');
    render(<App />);

    await waitFor(() => expect(getMyMembershipMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /Choose Explorer Plus/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('Upgrade to Explorer Plus')).toBeTruthy());
    expect(within(dialog).getByText(/not a recurring charge/)).toBeTruthy();
    expect(within(dialog).getByText(/never collects or stores your card or wallet details/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: /Pay/ }));

    await waitFor(() => expect(checkoutMock).toHaveBeenCalledWith('plus', expect.objectContaining({ idempotencyKey: expect.any(String) })));
  });

  it('shows the real error from a failed checkout attempt rather than silently doing nothing', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { ApiError } = await import('./services/api/client.js');
    checkoutMock.mockRejectedValueOnce(new ApiError('Online payment is not available yet.', 503));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/membership');
    render(<App />);

    await waitFor(() => expect(getMyMembershipMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /Choose Trailblazer/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Pay/ }));

    await waitFor(() => expect(within(dialog).getByText('Online payment is not available yet.')).toBeTruthy());
  });

  it('a signed-in user already on a paid plan sees it reflected as their current plan, never a client-local guess', async () => {
    getMyMembershipMock.mockResolvedValueOnce({
      plan: { id: 'trailblazer', pricePkr: 3999, discountRate: 0.1, limits: { trips: Infinity, collections: Infinity } },
      membership: { status: 'active', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1e10).toISOString() },
    });
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/membership');
    render(<App />);

    await waitFor(() => expect(getMyMembershipMock).toHaveBeenCalled());
    const trailblazerCard = screen.getByRole('heading', { name: 'Trailblazer' }).closest('article');
    expect(within(trailblazerCard).getByText('Your plan')).toBeTruthy();
  });
});
