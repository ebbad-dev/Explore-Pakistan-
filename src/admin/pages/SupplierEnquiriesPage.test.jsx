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

const sampleEnquiry = (overrides = {}) => ({
  _id: 'eq1', enquiryNumber: 'EQ-20260101-ABCDEF',
  supplierSnapshot: { canonicalName: 'Adventure Hunza Tours', businessType: 'tour_operator', location: { destinationSlug: 'hunza' } },
  customerName: 'Real Traveler', customerEmail: 'traveler@example.com',
  startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
  preferredContactMethod: 'email', serviceRequirements: 'A 3-day guided trek.',
  status: 'pending',
  statusHistory: [{ fromStatus: null, toStatus: 'pending', message: 'Enquiry received.', actorRole: 'customer', createdAt: new Date().toISOString() }],
  adminNotes: [], supplierNotifications: [],
  createdAt: new Date().toISOString(),
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin supplier-enquiry listing', () => {
  it('a traveler cannot use the admin supplier-enquiry interface', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/supplier-enquiries');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Administrators only')).toBeTruthy());
    expect(screen.queryByText('EQ-20260101-ABCDEF')).toBeNull();
  });

  it('an administrator sees the enquiry list and its statuses — never a "confirmed" one', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleEnquiry()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSupplierEnquiries: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/supplier-enquiries');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EQ-20260101-ABCDEF')).toBeTruthy());
    expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy();
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0);
    expect(screen.queryByText('Confirmed')).toBeNull();
    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 20 }), expect.anything());
  });

  it('shows the empty state for no matches', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminSupplierEnquiries: () => Promise.resolve(page([])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/supplier-enquiries');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No supplier enquiries match these filters.')).toBeTruthy());
  });
});

describe('Admin supplier-enquiry detail', () => {
  it('shows the status-change options and never offers a "confirmed" transition', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getAdminSupplierEnquiry: () => Promise.resolve(sampleEnquiry()) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/supplier-enquiries/eq1');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EQ-20260101-ABCDEF')).toBeTruthy());
    expect(screen.getByText('Choose a status…').closest('select')).toBeTruthy();
    const select = screen.getByText('Choose a status…').closest('select');
    const optionLabels = Array.from(select.options).map((o) => o.textContent);
    expect(optionLabels).toContain('Acknowledged');
    expect(optionLabels).not.toContain('Confirmed');
  });

  it('lets an admin notify the supplier as an explicit, separate action', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplierEnquiry: () => Promise.resolve(sampleEnquiry()),
      notifySupplierForEnquiry: vi.fn(() => Promise.resolve(sampleEnquiry({
        supplierNotifications: [{ sentTo: 'contact@hunza.example.com', sentAt: new Date().toISOString() }],
      }))),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/supplier-enquiries/eq1');
    render(<App />);

    await waitFor(() => expect(screen.getByText('EQ-20260101-ABCDEF')).toBeTruthy());
    fireEvent.click(screen.getByText('Email the supplier'));
    await waitFor(() => expect(screen.getByText(/Sent to contact@hunza.example.com/)).toBeTruthy());
  });
});
