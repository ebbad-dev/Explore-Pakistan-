import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const SIGNED_IN_USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
};

function listPage(items = [], overrides = {}) {
  const unreadCount = items.filter((n) => !n.readAt).length;
  return { items, unreadCount, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 }, ...overrides };
}

function bookingNotification(overrides = {}) {
  return {
    _id: 'n-booking-1', type: 'booking.received', title: 'Inquiry received',
    message: 'We have received your inquiry for "Hunza Valley Trek".',
    resourceType: 'BookingRequest', resourceId: 'b1', readAt: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  };
}

function publishedNotification(overrides = {}) {
  return {
    _id: 'n-review-1', type: 'review.published', title: 'Your review was published',
    message: 'Your review for Hunza is now publicly visible.',
    resourceType: 'Review', resourceId: 'r1', readAt: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  };
}

function rejectedNotification(overrides = {}) {
  return {
    _id: 'n-review-2', type: 'review.rejected', title: 'Your review was not approved',
    message: 'Your review for Hunza was not approved. Open My Reviews to see the reason.',
    resourceType: 'Review', resourceId: 'r2', readAt: null,
    createdAt: '2026-06-02T00:00:00.000Z',
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Account notifications panel', () => {
  it('renders a review.published notification correctly', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([publishedNotification()])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Your review was published')).toBeTruthy());
    expect(screen.getByText('Your review for Hunza is now publicly visible.')).toBeTruthy();
    expect(screen.getByText('View in My Reviews')).toBeTruthy();
  });

  it('renders a review.rejected notification correctly, without exposing the private reason', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([rejectedNotification()])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Your review was not approved')).toBeTruthy());
    expect(screen.getByText(/Open My Reviews to see the reason\./)).toBeTruthy();
    expect(screen.queryByText(/rejection reason:/i)).toBeNull();
  });

  it('the "View in My Reviews" link navigates to /account#my-reviews (not just an in-page hash change)', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([publishedNotification()])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('View in My Reviews')).toBeTruthy());
    expect(screen.getByText('View in My Reviews').getAttribute('href')).toBe('/account#my-reviews');
  });

  it('clicking the link performs a real navigation to /account#my-reviews, not just an in-page hash change', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([rejectedNotification()])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Your review was not approved')).toBeTruthy());
    const link = screen.getByText('View in My Reviews');
    expect(link.getAttribute('href')).toBe('/account#my-reviews');

    fireEvent.click(link);

    await waitFor(() => expect(window.location.pathname).toBe('/account'));
    await waitFor(() => expect(window.location.hash).toBe('#my-reviews'));
  });

  it('marks a single notification read and updates the unread count', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const markReadMock = vi.fn(() => Promise.resolve({ ...publishedNotification(), readAt: '2026-06-03T00:00:00.000Z' }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([publishedNotification()])),
      markNotificationRead: (...args) => markReadMock(...args),
      markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('1 unread')).toBeTruthy());
    fireEvent.click(screen.getByText('Mark read'));

    await waitFor(() => expect(markReadMock).toHaveBeenCalledWith('n-review-1'));
    await waitFor(() => expect(screen.queryByText('1 unread')).toBeNull());
    expect(screen.queryByText('Mark read')).toBeNull();
  });

  it('marks all notifications read', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const markAllMock = vi.fn(() => Promise.resolve({}));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([publishedNotification(), bookingNotification({ _id: 'n-booking-2' })])),
      markNotificationRead: vi.fn(),
      markAllNotificationsRead: (...args) => markAllMock(...args),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('2 unread')).toBeTruthy());
    fireEvent.click(screen.getByText('Mark all read'));

    await waitFor(() => expect(markAllMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText(/unread/)).toBeNull());
  });

  it('existing booking notifications still render correctly alongside review notifications', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([bookingNotification(), publishedNotification()])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Inquiry received')).toBeTruthy());
    expect(screen.getByText('Your review was published')).toBeTruthy();
    // The booking notification has no destination link; only the Review one does.
    expect(screen.getAllByText('View in My Reviews')).toHaveLength(1);
  });

  it('shows a friendly empty state when there are no notifications', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => Promise.resolve(listPage([])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('You don’t have any notifications yet.')).toBeTruthy());
  });

  it('shows an error state with retry on a failed load', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    let attempt = 0;
    vi.doMock('./services/api/notifications.js', () => ({
      listNotifications: () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new Error('network down')) : Promise.resolve(listPage([publishedNotification()]));
      },
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await screen.findByText('Couldn’t load notifications');
    const panel = screen.getByRole('heading', { name: 'Notifications' }).closest('.panel');
    expect(panel).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('Your review was published')).toBeTruthy());
    expect(attempt).toBe(2);
  });
});
