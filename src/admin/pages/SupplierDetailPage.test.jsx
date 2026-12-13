import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

function statusCard() {
  return within(screen.getByText('Current status at a glance').closest('.admin-card'));
}

vi.mock('../../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN_USER = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'admin',
};

const sampleSupplier = (overrides = {}) => ({
  _id: 's1', canonicalName: 'Adventure Hunza Tours', businessType: 'tour_operator',
  location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad' },
  officialWebsite: '', publicContactMethods: {},
  identityStatus: 'not_independently_verified',
  governmentRegistrationStatus: 'not_checked',
  licenceStatus: 'not_checked',
  partnershipStatus: 'no_agreement',
  publicationEligibility: 'not_eligible',
  moderationState: 'draft',
  isPublished: false,
  internalNotes: '',
  licenceIdentifiers: [],
  evidenceRefs: [],
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin supplier detail — verification and publishing safeguards', () => {
  it('shows every independent status without any of them reading as verified by default', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getAdminSupplier: () => Promise.resolve(sampleSupplier()) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    expect(statusCard().getAllByText('Not checked').length).toBeGreaterThan(0);
    expect(statusCard().queryByText('Government record confirmed current')).toBeNull();
  });

  it('cannot publish while moderation state is "draft" — the publish button is disabled', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier({ moderationState: 'draft' })),
      setSupplierPublished: vi.fn(),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
    expect(screen.getByText(/cannot be published until moderation state is "Approved"/)).toBeTruthy();
  });

  it('can publish once moderation state is "approved"', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const setSupplierPublished = vi.fn(() => Promise.resolve(sampleSupplier({ moderationState: 'approved', isPublished: true })));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier({ moderationState: 'approved' })),
      setSupplierPublished: (...args) => setSupplierPublished(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    const publishBtn = screen.getByRole('button', { name: 'Publish' });
    expect(publishBtn).not.toBeDisabled();
    fireEvent.click(publishBtn);

    await waitFor(() => expect(setSupplierPublished).toHaveBeenCalledWith('s1', true));
  });

  it('a 409 from the server (race: moderation changed server-side) surfaces as an error toast, not a false success', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier({ moderationState: 'approved' })),
      setSupplierPublished: () => Promise.reject(Object.assign(new Error('This supplier cannot be published until moderationState is "approved".'), { status: 409 })),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(screen.getByText(/cannot be published until moderationState is "approved"/)).toBeTruthy());
  });

  it('attaching evidence created from a recognized_association source does not, by itself, change the government registration status shown', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const attachSupplierEvidence = vi.fn(() => Promise.resolve({
      supplier: sampleSupplier({ evidenceRefs: [{ _id: 'e1', sourceName: 'PATO listing', sourceType: 'recognized_association', sourceUrl: 'https://www.pato.org.pk/members-directory/', accessibilityStatus: 'accessible', observationDate: '2026-12-13' }] }),
      evidence: { _id: 'e1' },
    }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier()),
      attachSupplierEvidence: (...args) => attachSupplierEvidence(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Create new' }));
    fireEvent.change(screen.getByLabelText('Source name'), { target: { value: 'PATO listing' } });
    fireEvent.change(screen.getByLabelText('Source URL'), { target: { value: 'https://www.pato.org.pk/members-directory/' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create and attach' }));

    await waitFor(() => expect(attachSupplierEvidence).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('PATO listing')).toBeTruthy());
    // Government registration status badge still reads "Not checked" — attaching
    // a PATO-style source never auto-promotes it.
    expect(statusCard().getAllByText('Not checked').length).toBeGreaterThan(0);
    expect(statusCard().queryByText('Government record confirmed current')).toBeNull();
  });

  it('detaching evidence removes it from the list and shows the confirmation dialog first', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const detachSupplierEvidence = vi.fn(() => Promise.resolve(sampleSupplier({ evidenceRefs: [] })));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier({
        evidenceRefs: [{ _id: 'e1', sourceName: 'Company homepage', sourceType: 'official_business_website', sourceUrl: 'https://example.com', accessibilityStatus: 'accessible', observationDate: '2026-12-13' }],
      })),
      detachSupplierEvidence: (...args) => detachSupplierEvidence(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Company homepage')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Detach Company homepage' }));
    await waitFor(() => expect(screen.getByText(/Detach "Company homepage"/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Detach' }));

    await waitFor(() => expect(detachSupplierEvidence).toHaveBeenCalledWith('s1', 'e1'));
  });

  it('saving the core form sends the edited verification statuses, never silently promoting one not chosen by the admin', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const updateSupplier = vi.fn(() => Promise.resolve(sampleSupplier({ identityStatus: 'single_source_only' })));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminSupplier: () => Promise.resolve(sampleSupplier()),
      updateSupplier: (...args) => updateSupplier(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/suppliers/s1');
    render(<App />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adventure Hunza Tours' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Identity status'), { target: { value: 'single_source_only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateSupplier).toHaveBeenCalledWith('s1', expect.objectContaining({
      identityStatus: 'single_source_only',
      governmentRegistrationStatus: 'not_checked',
    })));
  });
});
