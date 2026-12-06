import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

vi.mock('./services/api/auth.js', () => ({
  getCurrentUser: () => Promise.resolve({
    id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
    createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
  }),
}));

const summary = {
  _id: 'req-1', requestNumber: 'EP-20260601-ABCDEF', status: 'pending',
  packageSnapshot: { title: 'Hunza Valley Trek', operatorName: 'Real Operator', priceAmount: 75000, priceBasis: 'per-person' },
  startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
  createdAt: '2026-06-01T00:00:00.000Z',
  statusHistory: [{ fromStatus: null, toStatus: 'pending', message: 'Inquiry received.', createdAt: '2026-06-01T00:00:00.000Z' }],
};

const cancelMock = vi.fn(() => Promise.resolve({ ...summary, status: 'cancelled', statusHistory: [...summary.statusHistory, { fromStatus: 'pending', toStatus: 'cancelled', message: '', createdAt: '2026-06-02T00:00:00.000Z' }] }));

vi.mock('./services/api/bookingRequests.js', () => ({
  listMyBookingRequests: () => Promise.resolve({ items: [summary], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
  getMyBookingRequest: () => Promise.resolve(summary),
  cancelMyBookingRequest: (...args) => cancelMock(...args),
  newIdempotencyKey: () => 'key',
}));

afterEach(() => {
  cleanup();
  cancelMock.mockClear();
});

describe('My Travel Inquiries (account page)', () => {
  it('lists the signed-in user\'s inquiries and shows the detail on View', async () => {
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Hunza Valley Trek')).toBeTruthy());
    expect(screen.getByText(/EP-20260601-ABCDEF/)).toBeTruthy();
    expect(screen.getByText(/Pending/)).toBeTruthy();

    fireEvent.click(screen.getByText('View'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('Status history')).toBeTruthy());
    expect(within(dialog).getByText(/Inquiry received\./)).toBeTruthy();
  });

  it('cancels an eligible inquiry from the detail view', async () => {
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Hunza Valley Trek')).toBeTruthy());
    fireEvent.click(screen.getByText('View'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('Cancel inquiry')).toBeTruthy());

    fireEvent.click(within(dialog).getByText('Cancel inquiry'));
    await screen.findByText('Cancel this inquiry?');
    const confirmButtons = screen.getAllByText('Cancel inquiry');
    // The confirm dialog's own action button (not the one that opened it).
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith('req-1', ''));
  });
});
