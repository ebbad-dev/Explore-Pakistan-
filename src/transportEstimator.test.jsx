import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { App } from './main.jsx';
import { STORAGE_PREFIX } from './utils/storage.js';

// Phase 11E — the transport estimator lives inside the trip editor's budget
// panel. These tests drive it through a real guest trip (localStorage-backed,
// no backend) rather than mocking the component in isolation, so the
// itinerary → points → estimate wiring is actually exercised.

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));
vi.mock('./services/api/auth.js', () => ({
  getCurrentUser: () => Promise.resolve(null),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function seedGuestTrip() {
  const trip = {
    id: 'trip-11e-test',
    name: 'Northern loop',
    startCity: 'Islamabad',
    startDate: '',
    season: '',
    groupSize: 2,
    budgetTarget: 0,
    style: '',
    interests: [],
    notes: '',
    days: [
      { id: 'day-1', notes: '', stops: [{ id: 'stop-1', destinationId: 'hunza', note: '' }] },
    ],
    costs: { roomRate: 0, rooms: 1, foodPerPersonPerDay: 0, transport: 0, activities: 0, other: 0, contingencyPct: 10 },
    packages: [],
    createdAt: new Date().toISOString(),
  };
  window.localStorage.setItem(`${STORAGE_PREFIX}trips`, JSON.stringify([trip]));
  return trip;
}

beforeEach(() => {
  window.localStorage.clear();
});

function renderAt(path) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

describe('TransportEstimator (Phase 11E)', () => {
  it('shows a per-leg estimated distance once a fuel price is entered, and never invents one on its own', async () => {
    const trip = seedGuestTrip();
    renderAt(`/plan/${trip.id}`);

    const toggle = await screen.findByText(/Estimate transport cost from your itinerary/i);
    fireEvent.click(toggle);

    // No fuel price entered yet — no fuel cost should be shown, only distance.
    await waitFor(() => expect(screen.getByText(/Islamabad.*Hunza/)).toBeTruthy());
    expect(screen.queryByText(/fuel$/)).toBeNull();
    expect(screen.queryByText(/Use.*as transport total/i)).toBeNull();

    const fuelInput = screen.getByLabelText(/Fuel price/i);
    fireEvent.change(fuelInput, { target: { value: '300' } });

    await waitFor(() => expect(screen.getByText(/Use.*as transport total/i)).toBeTruthy());
  });

  it('applies the computed estimate to the trip\'s transport total on click', async () => {
    const trip = seedGuestTrip();
    renderAt(`/plan/${trip.id}`);

    fireEvent.click(await screen.findByText(/Estimate transport cost from your itinerary/i));
    fireEvent.change(screen.getByLabelText(/Fuel price/i), { target: { value: '300' } });

    const applyBtn = await screen.findByRole('button', { name: /Use.*as transport total/i });
    fireEvent.click(applyBtn);

    const transportField = screen.getByLabelText(/Transport total \(estimate\)/i);
    await waitFor(() => expect(Number(transportField.value)).toBeGreaterThan(0));
  });

  it('switches to typical defaults for a different mode and never claims flight road-distance works', async () => {
    const trip = seedGuestTrip();
    renderAt(`/plan/${trip.id}`);

    fireEvent.click(await screen.findByText(/Estimate transport cost from your itinerary/i));
    const modeSelect = screen.getByLabelText(/Transport mode/i);
    fireEvent.change(modeSelect, { target: { value: 'flight' } });

    expect(await screen.findByText(/isn't available for flights/i)).toBeTruthy();
    expect(screen.queryByLabelText(/Consumption/i)).toBeNull();
  });

  it('shows a helpful message instead of a broken estimate when the trip has no stops yet', async () => {
    const trip = { ...seedGuestTrip(), days: [{ id: 'day-1', notes: '', stops: [] }] };
    window.localStorage.setItem(`${STORAGE_PREFIX}trips`, JSON.stringify([trip]));
    renderAt(`/plan/${trip.id}`);

    expect(await screen.findByText(/Add a starting city and at least one stop/i)).toBeTruthy();
  });
});
