import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';

vi.mock('../../services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const ADMIN_USER = {
  id: 'admin1', name: 'Admin Person', email: 'admin@example.com',
  createdAt: new Date().toISOString(), emailVerified: true, role: 'admin',
};

const sampleReview = (overrides = {}) => ({
  id: 'r1', rating: 4, title: 'Great trip', body: 'Loved every bit of it.', status: 'pending',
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

describe('Admin review detail page', () => {
  it('displays review content, author, and destination details', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getAdminReview: () => Promise.resolve(sampleReview()) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Great trip')).toBeTruthy());
    expect(screen.getByText('Loved every bit of it.')).toBeTruthy();
    expect(screen.getByText('Jane Traveler')).toBeTruthy();
    expect(screen.getByText('Hunza')).toBeTruthy();
    expect(screen.getByText('4 / 5')).toBeTruthy();
  });

  it('displays moderation metadata when present', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({
        status: 'rejected',
        moderation: { moderatedByAdminId: 'admin1', moderatedAt: '2026-06-02T00:00:00.000Z', reason: 'Not a genuine description.' },
      })),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Moderation on record')).toBeTruthy());
    expect(screen.getByText(/Not a genuine description\./)).toBeTruthy();
  });

  it('handles a missing review', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getAdminReview: () => Promise.reject(new Error('not found')) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText("Couldn't load this review")).toBeTruthy());
  });

  it('shows only the actions valid for the review\'s current status', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({ getAdminReview: () => Promise.resolve(sampleReview({ status: 'published' })) }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    expect(screen.queryByText('Approve / publish')).toBeNull();
  });

  it('publishes a pending review and reflects the new status', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const publishMock = vi.fn(() => Promise.resolve({}));
    let published = false;
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(published ? sampleReview({ status: 'published' }) : sampleReview({ status: 'pending' })),
      publishReview: (...args) => { published = true; return publishMock(...args); },
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Approve / publish')).toBeTruthy());
    fireEvent.click(screen.getByText('Approve / publish'));

    await waitFor(() => expect(publishMock).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(screen.getByText('Published')).toBeTruthy());
  });

  it('prevents a repeated publish click while the request is in progress', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    let resolvePublish;
    const publishMock = vi.fn(() => new Promise((resolve) => { resolvePublish = resolve; }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      publishReview: (...args) => publishMock(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Approve / publish')).toBeTruthy());
    fireEvent.click(screen.getByText('Approve / publish'));
    await waitFor(() => expect(screen.getByText('Publishing…')).toBeTruthy());
    fireEvent.click(screen.getByText('Publishing…'));
    expect(publishMock).toHaveBeenCalledTimes(1);
    resolvePublish({});
  });

  it('does not show a false published state when the publish request fails', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      publishReview: () => Promise.reject(new Error('Could not publish.')),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Approve / publish')).toBeTruthy());
    fireEvent.click(screen.getByText('Approve / publish'));

    await waitFor(() => expect(screen.getByText('Approve / publish')).toBeTruthy());
    expect(screen.queryByText('Published')).toBeNull();
  });

  it('rejects empty and whitespace-only reasons', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const rejectMock = vi.fn();
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      rejectReview: (...args) => rejectMock(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    fireEvent.click(screen.getByText('Reject…'));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject review' }));
    expect(await within(dialog).findByText('A rejection reason is required.')).toBeTruthy();
    expect(rejectMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Rejection reason'), { target: { value: '    ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject review' }));
    expect(await within(dialog).findByText('A rejection reason is required.')).toBeTruthy();
    expect(rejectMock).not.toHaveBeenCalled();
  });

  it('enforces the 500-character maximum', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      rejectReview: vi.fn(),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    fireEvent.click(screen.getByText('Reject…'));
    const dialog = await screen.findByRole('dialog');
    const textarea = within(dialog).getByLabelText('Rejection reason');
    expect(textarea.maxLength).toBe(500);
  });

  it('submits a trimmed reason, shows it in the detail view, and updates status', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const rejectMock = vi.fn(() => Promise.resolve({}));
    let rejected = false;
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(rejected
        ? sampleReview({ status: 'rejected', moderation: { moderatedByAdminId: 'admin1', moderatedAt: '2026-06-02T00:00:00.000Z', reason: 'Not relevant.' } })
        : sampleReview({ status: 'pending' })),
      rejectReview: (...args) => { rejected = true; return rejectMock(...args); },
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    fireEvent.click(screen.getByText('Reject…'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Rejection reason'), { target: { value: '  Not relevant.  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject review' }));

    await waitFor(() => expect(rejectMock).toHaveBeenCalledWith('r1', 'Not relevant.'));
    await waitFor(() => expect(screen.getByText(/Not relevant\./)).toBeTruthy());
    expect(screen.getByText('Rejected')).toBeTruthy();
  });

  it('preserves the entered reason when the API call fails', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      rejectReview: () => Promise.reject(new Error('Server error.')),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    fireEvent.click(screen.getByText('Reject…'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Rejection reason'), { target: { value: 'My reason here.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject review' }));

    await within(dialog).findByText('Server error.');
    expect(within(dialog).getByLabelText('Rejection reason').value).toBe('My reason here.');
  });

  it('cancelling the reject dialog changes nothing', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const rejectMock = vi.fn();
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview({ status: 'pending' })),
      rejectReview: (...args) => rejectMock(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Reject…')).toBeTruthy());
    fireEvent.click(screen.getByText('Reject…'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Cancel'));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(rejectMock).not.toHaveBeenCalled();
    expect(screen.getByText('Pending')).toBeTruthy();
  });

  it('requires delete confirmation, and cancelling deletes nothing', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const deleteMock = vi.fn();
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview()),
      deleteAdminReview: (...args) => deleteMock(...args),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Delete permanently')).toBeTruthy());
    fireEvent.click(screen.getByText('Delete permanently'));
    const dialog = await screen.findByText('Delete this review permanently?');
    expect(dialog).toBeTruthy();

    fireEvent.click(screen.getByText('Cancel'));
    expect(deleteMock).not.toHaveBeenCalled();
    expect(screen.getByText('Great trip')).toBeTruthy();
  });

  it('confirming delete calls the API and navigates back to the queue', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    const deleteMock = vi.fn(() => Promise.resolve({}));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview()),
      deleteAdminReview: (...args) => deleteMock(...args),
      listAdminReviews: () => Promise.resolve({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Delete permanently')).toBeTruthy());
    fireEvent.click(screen.getByText('Delete permanently'));
    await screen.findByText('Delete this review permanently?');
    fireEvent.click(screen.getByText('Delete'));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(screen.getByText('No reviews are awaiting approval.')).toBeTruthy());
  });

  it('a failed delete preserves the displayed review', async () => {
    vi.doMock('../../services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(ADMIN_USER) }));
    vi.doMock('../../services/api/admin.js', () => ({
      getAdminReview: () => Promise.resolve(sampleReview()),
      deleteAdminReview: () => Promise.reject(new Error('Could not delete.')),
    }));
    vi.resetModules();
    const { App } = await import('../../main.jsx');
    window.history.pushState({}, '', '/admin/reviews/r1');
    // Flush the actual lazy admin entry before starting business-state assertions.
    await act(async () => {
      render(<App />);
      await import('../AdminApp.jsx');
    });

    await waitFor(() => expect(screen.getByText('Delete permanently')).toBeTruthy());
    fireEvent.click(screen.getByText('Delete permanently'));
    await screen.findByText('Delete this review permanently?');
    fireEvent.click(screen.getByText('Delete'));

    await screen.findByText('Could not delete.');
    expect(screen.getByText('Great trip')).toBeTruthy();
  });
});
