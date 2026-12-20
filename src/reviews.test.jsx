import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const SIGNED_IN_USER = {
  id: 'u1', name: 'Real Traveler', email: 'traveler@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler',
};

const publicPage = (overrides = {}) => ({
  items: [], pagination: { page: 1, limit: 10, totalItems: 0, totalPages: 1 }, summary: { average: null, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
  ...overrides,
});

const myReviewsPage = (overrides = {}) => ({
  items: [], pagination: { page: 1, limit: 50, totalItems: 0, totalPages: 1 }, ...overrides,
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe('Destination review section', () => {
  it('R3 does not mount a review form before the own-review lookup resolves', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    let resolveOwn;
    const deferred = new Promise(resolve => { resolveOwn = resolve; });
    const ownLookup = vi.fn(() => deferred);
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: ownLookup,
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');

    let prematureMounts = 0;
    const inspect = (records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches?.('.review-form') || node.querySelector?.('.review-form'))) prematureMounts++;
      }
    };
    const observer = new MutationObserver(inspect);
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      render(<App />);
      await waitFor(() => expect(ownLookup).toHaveBeenCalled());
      await screen.findByText('Checking for your review…');
      expect(screen.queryByText('Submit review')).toBeNull();
      inspect(observer.takeRecords());
      expect(prematureMounts).toBe(0);
    } finally {
      observer.disconnect();
      await act(async () => { resolveOwn(null); await deferred; });
    }
    expect(await screen.findByRole('button', { name: 'Submit review' })).toBeTruthy();
  });

  it('R3 blocks review creation after lookup failure and allows retry', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const ownLookup = vi.fn().mockRejectedValueOnce(new Error('network down')).mockResolvedValue(null);
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: ownLookup,
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);
    await screen.findByText('Couldn’t check your review');
    expect(screen.queryByText('Submit review')).toBeNull();
    expect(screen.getByText('No reviews yet')).toBeTruthy();
    fireEvent.click(within(document.getElementById('reviews')).getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Submit review' });
    expect(ownLookup).toHaveBeenCalledTimes(2);
  });

  it('R3 ignores a stale own-review lookup when the destination changes', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    let resolveOld;
    const oldLookup = new Promise(resolve => { resolveOld = resolve; });
    const ownLookup = vi.fn((slug) => slug === 'hunza' ? oldLookup : Promise.resolve({
      id: 'skardu-review', rating: 4, title: 'Skardu only', body: '', status: 'pending', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z',
    }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: ownLookup,
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);
    await screen.findByText('Checking for your review…');
    expect(ownLookup.mock.calls[0][0]).toBe('hunza');
    window.history.pushState({}, '', '/destinations/skardu');
    fireEvent.popState(window);
    await screen.findByText('Skardu only');
    await act(async () => { resolveOld({ id: 'old-review', rating: 5, title: 'Hunza only', status: 'pending' }); await oldLookup; });
    expect(screen.queryByText('Hunza only')).toBeNull();
    expect(screen.getByText('Skardu only')).toBeTruthy();
    expect(screen.queryByText('Submit review')).toBeNull();
  });

  it('shows a correct empty state and the sign-in prompt for a signed-out visitor', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('No reviews yet')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Sign in to write a review' })).toBeTruthy();
    expect(screen.queryByText('Submit review')).toBeNull();
  });

  it('displays the real average, count, and distribution, and renders published reviews without private fields', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage({
        items: [{ id: 'r1', authorName: 'Jane Traveler', rating: 5, title: 'Wonderful', body: 'Loved every bit of it.', createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' }],
        pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
        summary: { average: 4.6, count: 28, distribution: { 1: 1, 2: 1, 3: 2, 4: 5, 5: 19 } },
      })),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('4.6')).toBeTruthy());
    expect(screen.getByText(/Based on 28 published reviews/)).toBeTruthy();
    expect(screen.getByText('Jane Traveler')).toBeTruthy();
    expect(screen.getByText('Wonderful')).toBeTruthy();
    expect(screen.getByText('Loved every bit of it.')).toBeTruthy();
    expect(screen.queryByText(/@example\.com/)).toBeNull();
  });

  it('never shows a rejection reason or moderation data on the public section', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage({
        items: [{ id: 'r1', authorName: 'Jane', rating: 2, title: '', body: 'Not great.', createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' }],
        pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
        summary: { average: 2, count: 1, distribution: { 1: 0, 2: 1, 3: 0, 4: 0, 5: 0 } },
      })),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Not great.')).toBeTruthy());
    expect(screen.queryByText(/rejected/i)).toBeNull();
    expect(screen.queryByText(/moderat/i)).toBeNull();
  });

  it('shows the submission form for a signed-in user with no existing review, and submits a rating-only review', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const createReviewMock = vi.fn(() => Promise.resolve({ id: 'r1', rating: 4, title: '', body: '', status: 'pending', rejectionReason: null }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: (...args) => createReviewMock(...args),
      updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Submit review')).toBeTruthy());
    fireEvent.click(screen.getByText('Submit review'));
    // Rating is required — no API call yet.
    expect(createReviewMock).not.toHaveBeenCalled();
    expect(await screen.findByText('Choose a star rating.')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Rate 4 out of 5'));
    fireEvent.click(screen.getByText('Submit review'));

    await waitFor(() => expect(createReviewMock).toHaveBeenCalledWith({ destinationSlug: 'hunza', rating: 4, title: '', body: '' }));
  });

  it('enforces title and body length limits before submitting', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const createReviewMock = vi.fn();
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: (...args) => createReviewMock(...args),
      updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByLabelText('Title (optional)')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Rate 3 out of 5'));
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: 'x'.repeat(130) } });
    fireEvent.click(screen.getByText('Submit review'));

    // Client-side validation blocks it before any request is made.
    expect(await screen.findByText('Keep the title to 120 characters or fewer.')).toBeTruthy();
    expect(createReviewMock).not.toHaveBeenCalled();
  });

  it('shows a duplicate-review error from the server without losing the entered rating', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/reviews.js', async () => {
      const { ApiError } = await import('./services/api/client.js');
      return {
        fetchDestinationReviews: () => Promise.resolve(publicPage()),
        listMyReviews: () => Promise.resolve(myReviewsPage()),
        findMyReviewForDestination: () => Promise.resolve(null),
        createReview: () => Promise.reject(new ApiError('You have already reviewed this destination.', 409)),
        updateReview: vi.fn(), deleteReview: vi.fn(),
      };
    });
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Submit review')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Rate 5 out of 5'));
    fireEvent.click(screen.getByText('Submit review'));

    await screen.findByText('You have already reviewed this destination.');
    // The rating the user picked is preserved, not cleared, after a failure.
    expect(screen.getByLabelText('Rate 5 out of 5').getAttribute('aria-checked')).toBe('true');
  });

  it('detects the signed-in user\'s existing review via /reviews/my and shows edit/delete instead of the form', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: vi.fn(),
      findMyReviewForDestination: () => Promise.resolve({ id: 'r1', rating: 4, title: 'Great trip', body: 'Loved it.', status: 'pending', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' }),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Great trip')).toBeTruthy());
    expect(screen.getByText('Awaiting approval')).toBeTruthy();
    expect(screen.queryByText('Submit review')).toBeNull();
    expect(screen.getByText('Edit')).toBeTruthy();
    expect(screen.getByText('Delete')).toBeTruthy();
  });

  it('editing an existing review returns it to pending and sends only rating/title/body', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const updateReviewMock = vi.fn(() => Promise.resolve({ id: 'r1', rating: 2, title: 'Great trip', body: 'Loved it.', status: 'pending', rejectionReason: null }));
    let callCount = 0;
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: vi.fn(),
      findMyReviewForDestination: () => {
        callCount += 1;
        // Second call (after the edit) reflects the now-pending, edited review.
        return Promise.resolve(callCount === 1
          ? { id: 'r1', rating: 5, title: 'Great trip', body: 'Loved it.', status: 'published', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' }
          : { id: 'r1', rating: 2, title: 'Great trip', body: 'Loved it.', status: 'pending', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' });
      },
      createReview: vi.fn(), updateReview: (...args) => updateReviewMock(...args), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Published')).toBeTruthy());
    fireEvent.click(screen.getByText('Edit'));
    await waitFor(() => expect(screen.getByText('Save changes')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Rate 2 out of 5'));
    fireEvent.click(screen.getByText('Save changes'));

    await waitFor(() => expect(updateReviewMock).toHaveBeenCalledWith('r1', { rating: 2, title: 'Great trip', body: 'Loved it.' }));
    await waitFor(() => expect(screen.getByText('Awaiting approval')).toBeTruthy());
  });

  it('deleting an own review restores the submission form', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    const deleteReviewMock = vi.fn(() => Promise.resolve({}));
    let deleted = false;
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: vi.fn(),
      findMyReviewForDestination: () => Promise.resolve(deleted ? null : { id: 'r1', rating: 4, title: '', body: '', status: 'pending', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' }),
      createReview: vi.fn(),
      updateReview: vi.fn(),
      deleteReview: (...args) => { deleted = true; return deleteReviewMock(...args); },
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Delete')).toBeTruthy());
    fireEvent.click(screen.getByText('Delete'));
    await screen.findByText('Delete this review?');
    const confirmButtons = screen.getAllByText('Delete review');
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => expect(deleteReviewMock).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(screen.getByText('Submit review')).toBeTruthy());
  });

  it('resets review state when navigating to a different destination', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: (slug) => Promise.resolve(publicPage({
        items: slug === 'hunza' ? [{ id: 'h1', authorName: 'A', rating: 5, title: '', body: 'Hunza review text.', createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' }] : [{ id: 's1', authorName: 'B', rating: 3, title: '', body: 'Skardu review text.', createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' }],
        pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
        summary: { average: slug === 'hunza' ? 5 : 3, count: 1, distribution: { 1: 0, 2: 0, 3: slug === 'hunza' ? 0 : 1, 4: 0, 5: slug === 'hunza' ? 1 : 0 } },
      })),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Hunza review text.')).toBeTruthy());

    window.history.pushState({}, '', '/destinations/skardu');
    fireEvent.popState(window);

    await waitFor(() => expect(screen.getByText('Skardu review text.')).toBeTruthy());
    expect(screen.queryByText('Hunza review text.')).toBeNull();
  });

  it('shows an error state with retry when the review list fails to load', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
    let attempt = 0;
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new Error('network down')) : Promise.resolve(publicPage());
      },
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/destinations/hunza');
    render(<App />);

    await screen.findByText('Couldn’t load reviews');
    fireEvent.click(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getByText('No reviews yet')).toBeTruthy());
  });
});

describe('My Reviews (account page)', () => {
  it('shows a friendly empty state with a link to explore destinations', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage()),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('You haven’t written any reviews yet')).toBeTruthy());
    expect(screen.getByText('Explore destinations')).toBeTruthy();
  });

  it('displays all three statuses, with the rejection reason only for the rejected one', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage({
        items: [
          { id: 'r1', destination: { name: 'Hunza', slug: 'hunza' }, rating: 4, title: '', body: '', status: 'pending', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' },
          { id: 'r2', destination: { name: 'Skardu', slug: 'skardu' }, rating: 5, title: '', body: '', status: 'published', rejectionReason: null, createdAt: '2026-06-02T00:00:00.000Z' },
          { id: 'r3', destination: { name: 'Naran', slug: 'naran' }, rating: 2, title: '', body: '', status: 'rejected', rejectionReason: 'Not relevant.', createdAt: '2026-06-03T00:00:00.000Z' },
        ],
        pagination: { page: 1, limit: 20, totalItems: 3, totalPages: 1 },
      })),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Hunza')).toBeTruthy());
    expect(screen.getByText('Awaiting approval')).toBeTruthy();
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.getByText('Not approved')).toBeTruthy();
    expect(screen.getByText('Not relevant.')).toBeTruthy();
  });

  it('links each review to its destination', async () => {
    vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(SIGNED_IN_USER) }));
    vi.doMock('./services/api/reviews.js', () => ({
      fetchDestinationReviews: () => Promise.resolve(publicPage()),
      listMyReviews: () => Promise.resolve(myReviewsPage({
        items: [{ id: 'r1', destination: { name: 'Hunza', slug: 'hunza' }, rating: 4, title: '', body: '', status: 'published', rejectionReason: null, createdAt: '2026-06-01T00:00:00.000Z' }],
        pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
      })),
      findMyReviewForDestination: () => Promise.resolve(null),
      createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
    }));
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Hunza')).toBeTruthy());
    expect(screen.getByText('Hunza').closest('a')).toHaveProperty('href', expect.stringContaining('/destinations/hunza'));
  });
});
