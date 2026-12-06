import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const createBookingRequestMock = vi.fn(() => Promise.resolve({
  requestNumber: 'EP-20260601-ABCDEF', status: 'pending',
}));

vi.mock('./services/api/bookingRequests.js', () => ({
  createBookingRequest: (...args) => createBookingRequestMock(...args),
  newIdempotencyKey: () => 'test-idempotency-key',
}));

afterEach(() => {
  cleanup();
  createBookingRequestMock.mockClear();
});

describe('Booking inquiry form (package detail)', () => {
  it('directs a signed-out visitor to sign in instead of showing the form', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/packages');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getAllByText('Price details').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Price details')[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Sign in to continue/i)).toBeTruthy();
    expect(within(dialog).queryByText('Submit Travel Inquiry')).toBeNull();
  });

  it('lets a signed-in user submit an inquiry and shows the request reference on success', async () => {
    vi.doMock('./services/api/auth.js', () => ({
      getCurrentUser: () => Promise.resolve({
        id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
        createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
      }),
    }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/packages');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getAllByText('Price details').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Price details')[0]);
    const dialog = await screen.findByRole('dialog');

    await waitFor(() => expect(within(dialog).getByText('Submit a travel inquiry')).toBeTruthy());

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: '2026-07-01' } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2026-07-06' } });
    fireEvent.click(within(dialog).getByText('Submit Travel Inquiry'));

    await waitFor(() => expect(createBookingRequestMock).toHaveBeenCalledTimes(1));
    const [fields, opts] = createBookingRequestMock.mock.calls[0];
    expect(fields.startDate).toBe('2026-07-01');
    expect(fields.endDate).toBe('2026-07-06');
    expect(fields.travelerCount).toBe(2);
    expect(fields.preferredContactMethod).toBe('email');
    expect(opts.idempotencyKey).toBe('test-idempotency-key');

    await waitFor(() => expect(within(dialog).getByText(/Inquiry sent — reference EP-20260601-ABCDEF/i)).toBeTruthy());
  });

  it('requires a phone number before submitting when the contact method is not email', async () => {
    vi.doMock('./services/api/auth.js', () => ({
      getCurrentUser: () => Promise.resolve({
        id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
        createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
      }),
    }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/packages');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getAllByText('Price details').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Price details')[0]);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('Submit a travel inquiry')).toBeTruthy());

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: '2026-07-01' } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2026-07-06' } });
    fireEvent.change(within(dialog).getByLabelText('Preferred contact method'), { target: { value: 'phone' } });
    fireEvent.click(within(dialog).getByText('Submit Travel Inquiry'));

    expect(createBookingRequestMock).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/phone number is required/i)).toBeTruthy();
  });
});
