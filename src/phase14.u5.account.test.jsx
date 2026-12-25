import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
};

const INQUIRY = {
  _id: 'req-secret-id', requestNumber: 'EP-20260601-ABCDEF', status: 'pending',
  packageSnapshot: { title: 'Hunza Valley Trek', operatorName: 'Real Operator', priceAmount: 75000, priceBasis: 'per-person' },
  startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
  createdAt: '2026-06-01T00:00:00.000Z',
  statusHistory: [{ toStatus: 'pending', message: 'SENTINEL_HISTORY_MESSAGE', actor: 'SENTINEL_ACTOR', createdAt: '2026-06-01T00:00:00.000Z' }],
  adminNotes: 'SENTINEL_ADMIN_NOTE', idempotencyKey: 'SENTINEL_IDEMPOTENCY',
  contactEmail: 'sentinel-contact@example.invalid', internalExplanation: 'SENTINEL_INTERNAL',
};

const ENQUIRY = {
  _id: 'enq-secret-id', enquiryNumber: 'EQ-20260601-ABCDEF', status: 'acknowledged',
  supplierSnapshot: { canonicalName: 'Adventure Hunza Tours', businessType: 'tour_operator' },
  startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
  serviceRequirements: 'A 3-day guided trek for 2 people.',
  createdAt: '2026-06-01T00:00:00.000Z',
  statusHistory: [{ toStatus: 'acknowledged', message: 'SENTINEL_HISTORY_MESSAGE', createdAt: '2026-06-02T00:00:00.000Z' }],
  adminNotes: 'SENTINEL_ADMIN_NOTE', supplierNotifications: ['SENTINEL_PROVIDER_RECORD'],
};

function page(items = []) {
  return { items, unreadCount: items.filter((n) => !n.readAt).length, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } };
}

function note(overrides = {}) {
  return {
    _id: 'n1', type: 'review.published', title: 'Your review was published', message: 'Visible now.',
    resourceType: 'Review', resourceId: 'r1', readAt: null, createdAt: '2026-06-01T00:00:00.000Z', ...overrides,
  };
}

const notFound = () => Promise.reject(Object.assign(new Error('Not found'), { status: 404 }));

async function mount(path, { user = USER, notifications, booking = {}, supplier = {}, googleEnabled = false } = {}) {
  vi.resetModules();
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(user), googleStatus: () => Promise.resolve({enabled:googleEnabled}), googleSignInUrl: () => '/api/v1/auth/google/start' }));
  vi.doMock('./services/api/notifications.js', () => notifications || {
    listNotifications: vi.fn(() => Promise.resolve(page([]))), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
  });
  vi.doMock('./services/api/bookingRequests.js', () => ({
    listMyBookingRequests: () => Promise.resolve({ items: [], pagination: {} }),
    getMyBookingRequest: vi.fn(), cancelMyBookingRequest: vi.fn(), newIdempotencyKey: () => 'k', ...booking,
  }));
  vi.doMock('./services/api/supplierEnquiries.js', () => ({
    listMySupplierEnquiries: () => Promise.resolve({ items: [], pagination: {} }),
    getMySupplierEnquiry: vi.fn(), cancelMySupplierEnquiry: vi.fn(), createSupplierEnquiry: vi.fn(), newIdempotencyKey: () => 'k', ...supplier,
  }));
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', path);
  return render(<App />);
}

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Phase 14 inquiry and enquiry summary routes', () => {
  it('shows a sign-in gate to guests and never calls the owner endpoint', async () => {
    const getMock = vi.fn();
    await mount('/account/inquiries/req-secret-id', { user: null, booking: { getMyBookingRequest: getMock } });
    await screen.findByText('Sign in to view this summary');
    expect(getMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Hunza Valley Trek')).toBeNull();
  });

  it('renders the travel inquiry summary for the owner with status, as-of date and date-only dates', async () => {
    const getMock = vi.fn(() => Promise.resolve(INQUIRY));
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: getMock } });
    await screen.findByText('Travel inquiry summary');
    expect(getMock).toHaveBeenCalledWith('req-secret-id');
    expect(screen.getByRole('heading', { name: 'Hunza Valley Trek' })).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();
    expect(screen.getByText(/as of 1 June 2026/)).toBeTruthy();
    expect(screen.getByText(/1 July 2026 to 6 July 2026/)).toBeTruthy();
    expect(screen.getByText(/not a reservation, payment, ticket or voucher/i)).toBeTruthy();
    expect(screen.getByText('Real Operator')).toBeTruthy();
  });

  it('shows a safe not-found state when the inquiry fails to load or belongs to someone else', async () => {
    await mount('/account/inquiries/someone-elses', { booking: { getMyBookingRequest: vi.fn(notFound) } });
    await screen.findByText('We could not find that summary');
    expect(screen.queryByText('Hunza Valley Trek')).toBeNull();
    expect(screen.queryByText(/someone-elses/)).toBeNull();
  });

  it('renders a distinct supplier enquiry summary without claiming a booking', async () => {
    const getMock = vi.fn(() => Promise.resolve(ENQUIRY));
    await mount('/account/enquiries/enq-secret-id', { supplier: { getMySupplierEnquiry: getMock } });
    await screen.findByText('Supplier enquiry summary');
    expect(getMock).toHaveBeenCalledWith('enq-secret-id');
    expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy();
    expect(screen.getByText('Acknowledged')).toBeTruthy();
    expect(screen.getByText(/not a reservation, payment, ticket or voucher/i)).toBeTruthy();
    expect(screen.getByText('A 3-day guided trek for 2 people.')).toBeTruthy();
    expect(screen.queryByText('Travel inquiry summary')).toBeNull();
  });

  it('shows a safe not-found state for a supplier enquiry owned by another account', async () => {
    await mount('/account/enquiries/other', { supplier: { getMySupplierEnquiry: vi.fn(notFound) } });
    await screen.findByText('We could not find that summary');
    expect(screen.queryByText('Adventure Hunza Tours')).toBeNull();
  });

  it('never presents a cancelled inquiry as active or confirmed', async () => {
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: () => Promise.resolve({ ...INQUIRY, status: 'cancelled' }) } });
    await screen.findByText(/Nothing is active or held for you/);
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.queryByText(/confirmed/i)).toBeNull();
  });

  it('never presents a declined inquiry as active or confirmed', async () => {
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: () => Promise.resolve({ ...INQUIRY, status: 'declined' }) } });
    await screen.findByText(/The operator declined this inquiry/);
    expect(screen.getByText('Declined')).toBeTruthy();
    expect(screen.queryByText(/confirmed/i)).toBeNull();
  });

  it('treats a closed supplier enquiry as inactive', async () => {
    await mount('/account/enquiries/enq-secret-id', { supplier: { getMySupplierEnquiry: () => Promise.resolve({ ...ENQUIRY, status: 'closed' }) } });
    await screen.findByText(/This enquiry is closed/);
    expect(screen.queryByText(/confirmed/i)).toBeNull();
  });

  it('keeps raw ids, admin notes, actors, contacts, idempotency and provider records out of the page', async () => {
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: () => Promise.resolve(INQUIRY) } });
    await screen.findByText('Travel inquiry summary');
    const text = document.body.textContent;
    ['SENTINEL_ADMIN_NOTE', 'SENTINEL_ACTOR', 'SENTINEL_HISTORY_MESSAGE', 'SENTINEL_IDEMPOTENCY', 'SENTINEL_INTERNAL', 'sentinel-contact@example.invalid', 'req-secret-id'].forEach((s) => {
      expect(text.includes(s)).toBe(false);
    });
    cleanup();
    await mount('/account/enquiries/enq-secret-id', { supplier: { getMySupplierEnquiry: () => Promise.resolve(ENQUIRY) } });
    await screen.findByText('Supplier enquiry summary');
    const text2 = document.body.textContent;
    ['SENTINEL_ADMIN_NOTE', 'SENTINEL_PROVIDER_RECORD', 'SENTINEL_HISTORY_MESSAGE', 'enq-secret-id'].forEach((s) => {
      expect(text2.includes(s)).toBe(false);
    });
  });

  it('prints through window.print from the summary', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: () => Promise.resolve(INQUIRY) } });
    const button = await screen.findByRole('button', { name: /Print summary/ });
    fireEvent.click(button);
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });
});

describe('Phase 14 notification badge and deep links', () => {
  it('shows the unread count in the header and makes a single notifications request on the account page', async () => {
    const list = vi.fn(() => Promise.resolve(page([note(), note({ _id: 'n2', title: 'Second' })])));
    await mount('/account', { notifications: { listNotifications: list, markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() } });
    await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    await screen.findByText('Your review was published');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('shows no notifications link and makes no request for guests', async () => {
    const list = vi.fn(() => Promise.resolve(page([note()])));
    await mount('/account', { user: null, notifications: { listNotifications: list, markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() } });
    await screen.findByText('Sign in or create an account');
    expect(screen.queryByRole('link', { name: /Notifications/ })).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('updates the header count when a single notification is marked read', async () => {
    const markRead = vi.fn(() => Promise.resolve(note({ readAt: '2026-06-03T00:00:00.000Z' })));
    await mount('/account', { notifications: {
      listNotifications: () => Promise.resolve(page([note(), note({ _id: 'n2', title: 'Second' })])),
      markNotificationRead: markRead, markAllNotificationsRead: vi.fn(),
    } });
    await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    fireEvent.click(screen.getAllByText('Mark read')[0]);
    await waitFor(() => expect(markRead).toHaveBeenCalledWith('n1'));
    await screen.findByRole('link', { name: 'Notifications, 1 unread' });
  });

  it('clears the header count after Mark all read', async () => {
    const markAll = vi.fn(() => Promise.resolve({}));
    await mount('/account', { notifications: {
      listNotifications: () => Promise.resolve(page([note(), note({ _id: 'n2', title: 'Second' })])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: markAll,
    } });
    await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    fireEvent.click(screen.getByText('Mark all read'));
    await waitFor(() => expect(markAll).toHaveBeenCalledTimes(1));
    await screen.findByRole('link', { name: 'Notifications' });
  });

  it('deep-links only booking notifications to the inquiry summary and keeps the review link', async () => {
    await mount('/account', { notifications: {
      listNotifications: () => Promise.resolve(page([
        note({ _id: 'n-b', title: 'Inquiry received', resourceType: 'BookingRequest', resourceId: 'b1' }),
        note({ _id: 'n-r', title: 'Review live' }),
        note({ _id: 'n-x', title: 'Something else', resourceType: 'Unknown', resourceId: 'x1' }),
      ])),
      markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
    } });
    const link = await screen.findByText('View inquiry summary');
    expect(link.getAttribute('href')).toBe('/account/inquiries/b1');
    expect(screen.getAllByText('View inquiry summary')).toHaveLength(1);
    expect(screen.getByText('View in My Reviews').getAttribute('href')).toBe('/account#my-reviews');
  });

  it('adds summary links beside the existing View buttons in the account lists', async () => {
    await mount('/account', {
      booking: { listMyBookingRequests: () => Promise.resolve({ items: [INQUIRY], pagination: {} }) },
    });
    const link = await screen.findByText('Open summary');
    expect(link.getAttribute('href')).toBe('/account/inquiries/req-secret-id');
    expect(screen.getByText('View')).toBeTruthy();
  });
});

describe('Phase 14 U5 review remediation', () => {
  it('clears owner summary immediately on account identity change, then shows the new owner result only', async () => {
    const request = vi.fn().mockResolvedValueOnce(INQUIRY).mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }));
    vi.resetModules();
    vi.doMock('./services/api/bookingRequests.js', () => ({ getMyBookingRequest: request }));
    const { Phase14SummaryPage, AppContext } = await import('./main.jsx');
    const view = (ownerKey) => <MemoryRouter initialEntries={['/account/inquiries/req-secret-id']}><AppContext.Provider value={{ profile: { signedIn: true, ownerKey }, authStatus: 'ready' }}><Routes><Route path='/account/inquiries/:id' element={<Phase14SummaryPage kind='inquiry' />} /></Routes></AppContext.Provider></MemoryRouter>;
    const ui = render(view('owner-a')); await screen.findByRole('heading', { name: 'Hunza Valley Trek' });
    ui.rerender(view('owner-b')); expect(screen.queryByRole('heading', { name: 'Hunza Valley Trek' })).toBeNull();
    await screen.findByText('We could not find that summary'); expect(request).toHaveBeenCalledTimes(2);
  });
  it('refreshes notifications on remount after marking read, preserving the new server state', async () => {
    let rows = [note()]; const list = vi.fn(() => Promise.resolve(page(rows)));
    const mark = vi.fn(() => { rows = [note({ readAt: '2026-06-03T00:00:00.000Z' })]; return Promise.resolve(rows[0]); });
    await mount('/account', { notifications: { listNotifications: list, markNotificationRead: mark, markAllNotificationsRead: vi.fn() } });
    await screen.findByText('Your review was published'); fireEvent.click(screen.getByText('Mark read'));
    await screen.findByRole('link', { name: 'Notifications' });
    await act(async () => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await act(async () => { window.history.pushState({}, '', '/account'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByText('Your review was published'); expect(screen.queryByText('Mark read')).toBeNull(); expect(list.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
  it('focuses the notifications heading when navigating to its hash', async () => {
    await mount('/account#notifications'); const heading = await screen.findByRole('heading', { name: 'Notifications' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
  it('renders normal apostrophes instead of HTML entity text in printable notices', async () => {
    await mount('/account/inquiries/req-secret-id', { booking: { getMyBookingRequest: () => Promise.resolve(INQUIRY) } });
    await screen.findByText(/operator’s confirmation/); expect(document.body.textContent).not.toContain('&rsquo;');
  });
});

describe('Phase 14 U5 pending notification mutation safety', () => {
  it('deduplicates a pending mark-read and prevents overlapping mark-all, then deduplicates mark-all itself', async () => {
    let resolveOne, resolveAll; const one = vi.fn(() => new Promise((resolve) => { resolveOne = resolve; })); const all = vi.fn(() => new Promise((resolve) => { resolveAll = resolve; }));
    await mount('/account', { notifications: { listNotifications: () => Promise.resolve(page([note(), note({ _id: 'n2', title: 'Another notice' })])), markNotificationRead: one, markAllNotificationsRead: all } });
    await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    const first = (await screen.findAllByRole('button', { name: 'Mark read' }))[0]; const allButton = screen.getByRole('button', { name: 'Mark all read' });
    act(() => { fireEvent.click(first); fireEvent.click(first); fireEvent.click(allButton); });
    expect(one).toHaveBeenCalledTimes(1); expect(all).not.toHaveBeenCalled(); expect(first.disabled).toBe(true); expect(allButton.disabled).toBe(true);
    await act(async () => resolveOne(note({ readAt: '2026-06-03T00:00:00.000Z' })));
    await screen.findByRole('link', { name: 'Notifications, 1 unread' });
    const remaining = screen.getByRole('button', { name: 'Mark read' });
    act(() => { fireEvent.click(allButton); fireEvent.click(allButton); fireEvent.click(remaining); });
    expect(all).toHaveBeenCalledTimes(1); expect(one).toHaveBeenCalledTimes(1); expect(remaining.disabled).toBe(true);
    await act(async () => resolveAll({})); await screen.findByRole('link', { name: 'Notifications' });
    expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull();
  });
  it('waits for a pending mutation after an owner panel remount and loads the fresh unread state', async () => {
    let rows = [note(), note({ _id: 'n2', title: 'Another notice' })], resolveOne;
    const one = vi.fn(() => new Promise((resolve) => { resolveOne = () => { rows = [note({ readAt: '2026-06-03T00:00:00.000Z' }), rows[1]]; resolve(rows[0]); }; }));
    const list = vi.fn(() => Promise.resolve(page(rows)));
    await mount('/account', { notifications: { listNotifications: list, markNotificationRead: one, markAllNotificationsRead: vi.fn() } });
    const first = (await screen.findAllByRole('button', { name: 'Mark read' }))[0]; fireEvent.click(first);
    await act(async () => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await act(async () => { window.history.pushState({}, '', '/account'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByRole('heading', { name: 'Notifications' }); expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull();
    await act(async () => resolveOne()); await screen.findByRole('link', { name: 'Notifications, 1 unread' });
    expect(await screen.findByText('Your review was published')).toBeTruthy(); expect(screen.getAllByRole('button', { name: 'Mark read' })).toHaveLength(1); expect(one).toHaveBeenCalledTimes(1); expect(list.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});


describe('Google sign-in availability',()=>{
  it('shows the real start link only when the server enables OAuth',async()=>{await mount('/account',{user:null,googleEnabled:true});const link=await screen.findByRole('link',{name:'Continue with Google'});expect(link.getAttribute('href')).toBe('/api/v1/auth/google/start');});
  it('keeps the button hidden if Google credentials are unavailable',async()=>{await mount('/account',{user:null});await screen.findByText('Sign in or create an account');expect(screen.queryByRole('link',{name:'Continue with Google'})).toBeNull();});
});
