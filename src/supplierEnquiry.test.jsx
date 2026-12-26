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

const publishedSupplier = {
  _id: 'sup-1', canonicalName: 'Adventure Hunza Tours', businessType: 'tour_operator',
  location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad' },
  publicContactMethods: { phone: ['0345-1234567'], whatsapp: [], email: [] },
  officialWebsite: 'https://adventurehunza.example.invalid/',
  publicSocialProfiles: [],
  identityStatus: 'strongly_corroborated',
  governmentRegistrationStatus: 'not_checked',
  licenceStatus: 'not_checked',
  licenceIdentifiers: [],
  partnershipStatus: 'partnered',
};

vi.mock('./services/api/suppliers.js', () => ({
  listSuppliers: () => Promise.resolve({ items: [publishedSupplier], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
  getSupplier: vi.fn(),
}));

const createSupplierEnquiryMock = vi.fn(() => Promise.resolve({
  enquiryNumber: 'EQ-20260601-ABCDEF', status: 'pending',
}));

vi.mock('./services/api/supplierEnquiries.js', () => ({
  createSupplierEnquiry: (...args) => createSupplierEnquiryMock(...args),
  listMySupplierEnquiries: () => Promise.resolve({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }),
  getMySupplierEnquiry: vi.fn(),
  cancelMySupplierEnquiry: vi.fn(),
  newIdempotencyKey: () => 'test-idempotency-key',
}));

afterEach(() => {
  cleanup();
  createSupplierEnquiryMock.mockClear();
});

describe('Supplier enquiry form (from /partners)', () => {
  it('directs a signed-out visitor to sign in instead of showing the form', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/partners');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Send enquiry/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Sign in to continue/i)).toBeTruthy();
    expect(within(dialog).queryByText('Send enquiry')).toBeNull();
  });

  it('lets a signed-in user submit an enquiry and never claims it is a confirmed booking', async () => {
    vi.doMock('./services/api/auth.js', () => ({
      getCurrentUser: () => Promise.resolve({
        id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
        createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
      }),
    }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/partners');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Send enquiry/i }));
    const dialog = await screen.findByRole('dialog');

    await waitFor(() => expect(within(dialog).getByText(/Send an enquiry to Adventure Hunza Tours/)).toBeTruthy());
    // The pre-submit form itself never claims a booking.
    expect(within(dialog).getByText(/not an instant booking/i)).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: FIRST_DAY } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: LAST_DAY } });
    fireEvent.change(within(dialog).getByLabelText(/What do you need from this supplier/), { target: { value: 'A 3-day guided trek for 2 people.' } });
    fireEvent.click(within(dialog).getByText('Send enquiry'));

    await waitFor(() => expect(createSupplierEnquiryMock).toHaveBeenCalledTimes(1));
    expect(createSupplierEnquiryMock.mock.calls[0][0]).toMatchObject({ supplierId: 'sup-1', serviceRequirements: 'A 3-day guided trek for 2 people.' });

    await waitFor(() => expect(within(dialog).getByText(/reference EQ-20260601-ABCDEF/)).toBeTruthy());
    expect(within(dialog).getByText(/not a confirmed booking/i)).toBeTruthy();
  });

  it('requires a description of what the traveller needs before submitting', async () => {
    vi.doMock('./services/api/auth.js', () => ({
      getCurrentUser: () => Promise.resolve({
        id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
        createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
      }),
    }));
    vi.resetModules();
    const { App: FreshApp } = await import('./main.jsx');

    window.history.pushState({}, '', '/partners');
    render(<FreshApp />);
    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Send enquiry/i }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText(/Send an enquiry to Adventure Hunza Tours/)).toBeTruthy());

    fireEvent.change(within(dialog).getByLabelText('Start date'), { target: { value: FIRST_DAY } });
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: LAST_DAY } });
    fireEvent.click(within(dialog).getByText('Send enquiry'));

    expect(createSupplierEnquiryMock).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/Describe what you need/i)).toBeTruthy();
  });
});
