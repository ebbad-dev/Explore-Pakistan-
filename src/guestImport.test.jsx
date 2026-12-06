import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { App } from './main.jsx';

// Phase 6 milestone G — the one-time guest-data import prompt. Mocks the
// backend-facing modules so this exercises AppProvider's own import logic
// (what gets offered, what gets cleared from localStorage, what stays)
// without a real server.
vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

vi.mock('./services/api/auth.js', () => ({
  getCurrentUser: () => Promise.resolve({
    id: 'u1', name: 'Traveler', email: 'traveler@example.com',
    createdAt: new Date().toISOString(), emailVerified: true, role: 'user',
  }),
}));

const importedServerTrip = {
  id: 'server-1', name: 'My local trip', startCity: '', startDate: '', season: '',
  groupSize: 2, budgetTarget: 0, style: '', interests: [], notes: '',
  days: [], costs: {}, packages: [], createdAt: new Date().toISOString(),
};

const importTripsMock = vi.fn(() => Promise.resolve({
  imported: [{ sourceLocalId: 'local-1', tripId: 'server-1', trip: importedServerTrip }],
  skipped: [],
  failed: [],
}));
const addFavoriteMock = vi.fn(() => Promise.resolve());

vi.mock('./services/api/trips.js', () => ({
  listTrips: () => Promise.resolve([]),
  importTrips: (...args) => importTripsMock(...args),
}));

vi.mock('./services/api/favorites.js', () => ({
  listFavoriteSlugs: () => Promise.resolve([]),
  addFavorite: (...args) => addFavoriteMock(...args),
  removeFavorite: () => Promise.resolve(),
}));

const PREFIX = 'explorePakistan:v1:';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  importTripsMock.mockClear();
  addFavoriteMock.mockClear();
});

function seedGuestData() {
  window.localStorage.setItem(`${PREFIX}trips`, JSON.stringify([{ id: 'local-1', name: 'My local trip', days: [] }]));
  window.localStorage.setItem(`${PREFIX}favorites`, JSON.stringify(['hunza']));
}

describe('guest data migration prompt', () => {
  it('offers to import local trips/favourites once a signed-in session loads, and clears them on import', async () => {
    seedGuestData();
    window.history.pushState({}, '', '/plan');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Bring your saved trips along?')).toBeTruthy());
    expect(screen.getByText(/1 trip/)).toBeTruthy();
    expect(screen.getByText(/1 saved place/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Import to my account/i }));

    await waitFor(() => expect(screen.getByText('Import complete')).toBeTruthy());
    expect(importTripsMock).toHaveBeenCalledTimes(1);
    expect(addFavoriteMock).toHaveBeenCalledWith('hunza');

    expect(JSON.parse(window.localStorage.getItem(`${PREFIX}trips`))).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(`${PREFIX}favorites`))).toEqual([]);
  });

  it('leaves local data untouched and never prompts again once skipped', async () => {
    seedGuestData();
    window.history.pushState({}, '', '/plan');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Bring your saved trips along?')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Not now/i }));

    await waitFor(() => expect(screen.queryByText('Bring your saved trips along?')).toBeNull());
    expect(importTripsMock).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(`${PREFIX}trips`))).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(`${PREFIX}guestImportHandled`))).toBe(true);
  });

  it('does not prompt when there is no local data to migrate', async () => {
    window.history.pushState({}, '', '/plan');
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole('banner').length).toBeGreaterThan(0));
    expect(screen.queryByText('Bring your saved trips along?')).toBeNull();
  });

  it('offers a manual retry after a partial failure, preserves the unimported record, and never re-shows the automatic prompt', async () => {
    window.localStorage.setItem(
      `${PREFIX}trips`,
      JSON.stringify([
        { id: 'local-1', name: 'Imports fine', days: [] },
        { id: 'local-2', name: 'Fails first time', days: [] },
      ]),
    );
    importTripsMock.mockImplementationOnce(() => Promise.resolve({
      imported: [{ sourceLocalId: 'local-1', tripId: 'server-1', trip: importedServerTrip }],
      skipped: [],
      failed: [{ sourceLocalId: 'local-2', reason: 'destination no longer exists' }],
    }));

    window.history.pushState({}, '', '/account');
    render(<App />);

    await waitFor(() => expect(screen.getByText('Bring your saved trips along?')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Import to my account/i }));
    await waitFor(() => expect(screen.getByText('Import complete')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    // The failed trip's local record must survive the partial failure —
    // only the one that actually succeeded was cleared.
    await waitFor(() => {
      const remaining = JSON.parse(window.localStorage.getItem(`${PREFIX}trips`));
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe('local-2');
    });
    expect(JSON.parse(window.localStorage.getItem(`${PREFIX}guestImportHasFailedItems`))).toBe(true);

    // The automatic dialog must not reappear on its own — only a manual
    // retry action is offered now.
    expect(screen.queryByText('Bring your saved trips along?')).toBeNull();
    const retryButton = await screen.findByRole('button', { name: /Retry import/i });

    importTripsMock.mockImplementationOnce(() => Promise.resolve({
      imported: [{ sourceLocalId: 'local-2', tripId: 'server-2', trip: { ...importedServerTrip, id: 'server-2' } }],
      skipped: [],
      failed: [],
    }));
    fireEvent.click(retryButton);

    await waitFor(() => expect(importTripsMock).toHaveBeenCalledTimes(2));
    // Duplicate prevention: the retry only ever resent the still-local
    // trip, never the one the server already has a record of.
    expect(importTripsMock.mock.calls[1][0]).toEqual([{ id: 'local-2', name: 'Fails first time', days: [] }]);

    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem(`${PREFIX}trips`))).toEqual([]);
      expect(JSON.parse(window.localStorage.getItem(`${PREFIX}guestImportHasFailedItems`))).toBe(false);
    });
  });
});
