import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: '2026-01-01T00:00:00.000Z', emailVerified: true, role: 'traveler',
};
const INQUIRY = {
  _id: 'req-1', requestNumber: 'EP-20260601-ABCDEF', status: 'cancelled',
  packageSnapshot: { title: 'Hunza Valley Trek' }, createdAt: '2026-06-01T00:00:00.000Z',
};
const ENQUIRY = {
  _id: 'enq-1', enquiryNumber: 'EQ-20260601-ABCDEF', status: 'acknowledged',
  supplierSnapshot: { canonicalName: 'Adventure Hunza Tours' }, createdAt: '2026-06-01T00:00:00.000Z',
};

const page = (items, totalPages = 1) => Promise.resolve({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages } });

async function mount(path, { user = USER, inquiries = vi.fn(() => page([INQUIRY])), enquiries = vi.fn(() => page([ENQUIRY])) } = {}) {
  vi.resetModules();
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(user) }));
  vi.doMock('./services/api/notifications.js', () => ({
    listNotifications: () => Promise.resolve({ items: [], unreadCount: 0, pagination: {} }),
    markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
  }));
  vi.doMock('./services/api/bookingRequests.js', () => ({ listMyBookingRequests: inquiries, newIdempotencyKey: () => 'k' }));
  vi.doMock('./services/api/supplierEnquiries.js', () => ({ listMySupplierEnquiries: enquiries, newIdempotencyKey: () => 'k' }));
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', path);
  render(<App />);
  return { inquiries, enquiries };
}

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Document centre route', () => {
  it('asks guests to sign in and calls no owner endpoint', async () => {
    const { inquiries, enquiries } = await mount('/account/documents', { user: null });
    await screen.findByText('Sign in to view your documents');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/account?next=account%2Fdocuments');
    expect(inquiries).not.toHaveBeenCalled();
    expect(enquiries).not.toHaveBeenCalled();
  });

  it('lists the owner records with clear status and links to the existing summary routes', async () => {
    const { inquiries } = await mount('/account/documents');
    await screen.findByText('Hunza Valley Trek');
    await screen.findByText('Adventure Hunza Tours');

    expect(screen.getByText('Status: Cancelled')).toBeTruthy();
    expect(screen.getByText('Status: Acknowledged')).toBeTruthy();
    expect(screen.getByRole('link', { name: /for EP-20260601-ABCDEF/ }).getAttribute('href')).toBe('/account/inquiries/req-1');
    expect(screen.getByRole('link', { name: /for EQ-20260601-ABCDEF/ }).getAttribute('href')).toBe('/account/enquiries/enq-1');
    expect(screen.getByRole('button', { name: /Download PDF for EP-20260601-ABCDEF/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download PDF for EQ-20260601-ABCDEF/ })).toBeTruthy();
    expect(inquiries).toHaveBeenCalledWith({ page: 1, limit: 20 }, expect.anything());
  });

  it('shows an empty state for each list', async () => {
    await mount('/account/documents', { inquiries: vi.fn(() => page([])), enquiries: vi.fn(() => page([])) });
    await screen.findByText('You have no travel inquiries to show.');
    expect(await screen.findByText('You have no supplier enquiries to show.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Open printable summary/ })).toBeNull();
  });

  it('keeps one list usable when the other fails, and retries the failed one', async () => {
    const inquiries = vi.fn().mockRejectedValueOnce(new Error('down')).mockImplementation(() => page([INQUIRY]));
    await mount('/account/documents', { inquiries });
    await screen.findByText('We couldn’t load your travel inquiries.');
    expect(await screen.findByText('Adventure Hunza Tours')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Hunza Valley Trek')).toBeTruthy();
    expect(inquiries).toHaveBeenCalledTimes(2);
  });

  it('pages through a list longer than one page', async () => {
    const inquiries = vi.fn(() => page([INQUIRY], 3));
    await mount('/account/documents', { inquiries });
    await screen.findByText('Page 1 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Page 2 of 3');
    expect(inquiries).toHaveBeenLastCalledWith({ page: 2, limit: 20 }, expect.anything());
  });

  it('is linked from the account page', async () => {
    await mount('/account');
    const link = await screen.findByRole('link', { name: 'Open your document centre' });
    expect(link.getAttribute('href')).toBe('/account/documents');
  });

  it('drops the previous owner\'s records as soon as the account changes', async () => {
    vi.resetModules();
    const inquiries = vi.fn().mockImplementationOnce(() => page([INQUIRY])).mockImplementation(() => new Promise(() => {}));
    vi.doMock('./services/api/bookingRequests.js', () => ({ listMyBookingRequests: inquiries }));
    vi.doMock('./services/api/supplierEnquiries.js', () => ({ listMySupplierEnquiries: () => page([]) }));
    const { DocumentCentre } = await import('./account/DocumentCentre.jsx');
    const view = (ownerKey) => <MemoryRouter><DocumentCentre profile={{ signedIn: true, ownerKey }} authStatus="ready" /></MemoryRouter>;

    const ui = render(view('owner-a'));
    await screen.findByText('Hunza Valley Trek');
    ui.rerender(view('owner-b'));
    expect(screen.queryByText('Hunza Valley Trek')).toBeNull();
  });
});
