import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import { addDaysIso } from './utils/format.js';
import { todayIso } from './utils/season.js';

// The forms refuse a date that has gone, so these stay ahead of whatever day the tests run on.
const FIRST_DAY = addDaysIso(todayIso(), 40);
const LAST_DAY = addDaysIso(FIRST_DAY, 5);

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

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: FIRST_DAY } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: LAST_DAY } });
    fireEvent.click(within(dialog).getByText('Submit Travel Inquiry'));

    await waitFor(() => expect(createBookingRequestMock).toHaveBeenCalledTimes(1));
    const [fields, opts] = createBookingRequestMock.mock.calls[0];
    expect(fields.startDate).toBe(FIRST_DAY);
    expect(fields.endDate).toBe(LAST_DAY);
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

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: FIRST_DAY } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: LAST_DAY } });
    fireEvent.change(within(dialog).getByLabelText('Preferred contact method'), { target: { value: 'phone' } });
    fireEvent.click(within(dialog).getByText('Submit Travel Inquiry'));

    expect(createBookingRequestMock).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/phone number is required/i)).toBeTruthy();
  });

  it('takes the dates from the calendar, and refuses one that has passed', async () => {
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

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: '2020-01-01' } });
    fireEvent.click(within(dialog).getByText('Submit Travel Inquiry'));
    expect(within(dialog).getByText(/That date has passed/)).toBeTruthy();

    const calendar = within(dialog).getByRole('group', { name: 'Trip dates' });
    fireEvent.click(within(calendar).getByRole('button', { name: 'Next month' }));
    fireEvent.click(calendar.querySelector('tbody button'));
    const start = within(dialog).getByLabelText('Start date').value;
    const end = within(dialog).getByLabelText('End date').value;
    expect(start > todayIso()).toBe(true);
    expect(end > start).toBe(true); // the tour's own length fills in the last day
    expect(within(dialog).queryByText(/That date has passed/)).toBeNull();
    expect(createBookingRequestMock).not.toHaveBeenCalled();
  });
});
