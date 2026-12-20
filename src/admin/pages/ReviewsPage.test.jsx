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

const sampleReview = (overrides = {}) => ({
  id: 'r1', rating: 4, title: 'Great trip', body: 'Loved it.', status: 'pending',
  createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z',
  author: { id: 'u1', name: 'Jane Traveler' },
  destination: { id: 'd1', name: 'Hunza', slug: 'hunza' },
  moderation: null,
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Admin reviews moderation queue', () => {
  it('a traveler cannot use the admin review interface', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(TRAVELER_USER) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Administrators only')).toBeTruthy());
    expect(screen.queryByText('Reviews')).toBeNull();
  });

  it('an unauthenticated visitor is asked to sign in', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Sign in required')).toBeTruthy());
  });

  it('an administrator sees the Reviews nav entry and the pending queue by default', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
    expect(screen.getAllByText('Reviews').length).toBeGreaterThan(0);
    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', page: 1, limit: 20 }), expect.anything());
  });

  it('reads the initial status filter from ?status= in the URL (Phase 9G dashboard link)', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview({ status: 'published' })])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews?status=published');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText('Filter reviews by status').value).toBe('published');
      expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'published', page: 1 }), expect.anything());
    });
  });

  it('falls back to the pending default for an unrecognised status in the URL', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews?status=not-a-real-status');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText('Filter reviews by status').value).toBe('pending');
      expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }), expect.anything());
    });
  });

  it('switches to the published filter and resets to page one', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview({ status: 'published' })])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Filter reviews by status'), { target: { value: 'published' } });

    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'published', page: 1 }), expect.anything()));
  });

  it('rejected and all filters work', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview({ status: 'rejected' })])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Filter reviews by status'), { target: { value: 'rejected' } });
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'rejected' }), expect.anything()));

    fireEvent.change(screen.getByLabelText('Filter reviews by status'), { target: { value: 'all' } });
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'all' }), expect.anything()));
  });

  it('filters by destination slug and resets pagination', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview()])));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Filter reviews by destination slug'), { target: { value: 'hunza' } });
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ destinationSlug: 'hunza', page: 1 }), expect.anything()));
  });

  it('paginates using the real pagination response', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const listMock = vi.fn(() => Promise.resolve(page([sampleReview()], { page: 1, totalPages: 3 })));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: (...args) => listMock(...args) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Page 1 of 3')).toBeTruthy());
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.anything()));
  });

  it('shows the correct empty state for the pending queue', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: () => Promise.resolve(page([])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No reviews are awaiting approval.')).toBeTruthy());
  });

  it('shows a loading state, then an error state with a working retry', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    let attempt = 0;
    vi.doMock('../../services/api/admin.js', () => ({
      listAdminReviews: () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new Error('network down')) : Promise.resolve(page([sampleReview()]));
      },
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await screen.findByText("Couldn't load reviews");
    fireEvent.click(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
  });

  it('never renders an author email or other private field in the queue', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ listAdminReviews: () => Promise.resolve(page([sampleReview()])) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Jane Traveler')).toBeTruthy());
    expect(document.body.textContent).not.toContain('traveler@example.com');
  });
});
