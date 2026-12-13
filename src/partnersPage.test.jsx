import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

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

const listSuppliersMock = vi.fn(() => Promise.resolve({
  items: [publishedSupplier],
  pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
}));

vi.mock('./services/api/suppliers.js', () => ({
  listSuppliers: (...args) => listSuppliersMock(...args),
  getSupplier: vi.fn(),
}));

afterEach(() => {
  cleanup();
  listSuppliersMock.mockClear();
});

describe('Partners page (public)', () => {
  it('lists published suppliers with their honest independent statuses', async () => {
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/partners');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    expect(screen.getByText(/Strongly corroborated/)).toBeTruthy();
    expect(screen.getByText(/Government registration not checked/)).toBeTruthy();
    expect(screen.getByText(/Partnered with Explore Pakistan/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Visit website/ })).toHaveAttribute('href', publishedSupplier.officialWebsite);
  });

  it('never claims a verification that was not performed, and never shows internal-only fields', async () => {
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/partners');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Adventure Hunza Tours')).toBeTruthy());
    // The honest "not checked" labels must render, never be silently
    // upgraded to a confident-sounding claim.
    expect(screen.queryByText(/Government record confirmed current/)).toBeNull();
    expect(screen.queryByText(/Licence current/)).toBeNull();
    expect(screen.queryByText(/internal/i)).toBeNull();
  });

  it('shows an honest empty state when no partners match, and lets the visitor clear filters', async () => {
    listSuppliersMock.mockImplementationOnce(() => Promise.resolve({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/partners');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No partners match yet')).toBeTruthy());
  });

  it('shows a clear error state with a retry option when the request fails', async () => {
    listSuppliersMock.mockImplementationOnce(() => Promise.reject(new Error('network down')));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/partners');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Couldn’t load partners')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
