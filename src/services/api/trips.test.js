import { describe, it, expect, vi, afterEach } from 'vitest';
import * as trips from './trips.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const serverTrip = {
  _id: 'trip-id-1',
  title: 'Hunza in April',
  startCity: 'Islamabad',
  startDate: '',
  season: '',
  groupSize: 2,
  budgetTarget: 0,
  style: '',
  interests: [],
  notes: '',
  days: [{ id: 'day_1', notes: 'day one', stops: [{ id: 'stop_1', destinationSlug: 'hunza', destinationId: 'dest-id', destinationName: 'Hunza Valley', note: 'arrive early' }] }],
  costs: { roomRate: 0, rooms: 1, foodPerPersonPerDay: 0, transport: 0, activities: 0, other: 0, contingencyPct: 10 },
  packages: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('tripFromServer', () => {
  it('maps server field names back onto the local trip shape', () => {
    const local = trips.tripFromServer(serverTrip);
    expect(local.id).toBe('trip-id-1');
    expect(local.name).toBe('Hunza in April'); // title -> name
    expect(local.days[0].id).toBe('day_1');
    expect(local.days[0].stops[0].id).toBe('stop_1');
    expect(local.days[0].stops[0].destinationId).toBe('hunza'); // destinationSlug -> destinationId (the local convention)
    expect(local.days[0].stops[0].note).toBe('arrive early');
  });
});

describe('patchToServer', () => {
  it('translates name to title and leaves other fields untouched', () => {
    expect(trips.patchToServer({ name: 'New name', notes: 'hi' })).toEqual({ title: 'New name', notes: 'hi' });
  });

  it('only includes days when days is part of the patch', () => {
    expect(trips.patchToServer({ notes: 'hi' })).not.toHaveProperty('days');
  });

  it('translates days[].stops[].destinationId (a slug) to destinationSlug', () => {
    const patch = trips.patchToServer({ days: [{ id: 'day_1', notes: '', stops: [{ id: 'stop_1', destinationId: 'skardu', note: '' }] }] });
    expect(patch.days[0].stops[0]).toEqual({ id: 'stop_1', destinationSlug: 'skardu', note: '' });
    expect(patch.days[0].stops[0].destinationId).toBeUndefined();
  });
});

describe('createTrip / updateTrip / duplicateTrip', () => {
  it('createTrip fetches a CSRF token, POSTs the translated patch, and returns the local shape', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: serverTrip }, 201));
    });

    const trip = await trips.createTrip({ name: 'Hunza in April', startCity: 'Islamabad' });
    expect(calls[1].url).toContain('/trips');
    expect(calls[1].opts.method).toBe('POST');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ title: 'Hunza in April', startCity: 'Islamabad' });
    expect(trip.name).toBe('Hunza in April');
  });

  it('updateTrip PATCHes /trips/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: serverTrip }));
    });

    await trips.updateTrip('trip-id-1', { notes: 'updated' });
    expect(calls[1].url).toContain('/trips/trip-id-1');
    expect(calls[1].opts.method).toBe('PATCH');
  });

  it('deleteTrip DELETEs /trips/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });

    await trips.deleteTrip('trip-id-1');
    expect(calls[1].url).toContain('/trips/trip-id-1');
    expect(calls[1].opts.method).toBe('DELETE');
  });

  it('duplicateTrip POSTs /trips/:id/duplicate', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { ...serverTrip, _id: 'trip-id-2', title: 'Hunza in April (copy)' } }, 201));
    });

    const copy = await trips.duplicateTrip('trip-id-1');
    expect(calls[1].url).toContain('/trips/trip-id-1/duplicate');
    expect(copy.id).toBe('trip-id-2');
  });
});

describe('importTrips', () => {
  it('POSTs /trips/import with each local trip translated and its id preserved, mapping imported trips back to the local shape', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({
        success: true,
        data: { imported: [{ sourceLocalId: 'local-1', tripId: 'trip-id-1', trip: serverTrip }], skipped: [], failed: [] },
      }));
    });

    const localTrip = { id: 'local-1', name: 'Hunza in April', days: [] };
    const result = await trips.importTrips([localTrip]);

    expect(calls[1].url).toContain('/trips/import');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ trips: [{ title: 'Hunza in April', days: [], id: 'local-1' }] });
    expect(result.imported[0].sourceLocalId).toBe('local-1');
    expect(result.imported[0].trip.name).toBe('Hunza in April');
  });
});

describe('listTrips', () => {
  it('walks pagination and returns local-shaped trips', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: { items: [serverTrip], pagination: { page: 1, totalPages: 1 } },
    }));
    const result = await trips.listTrips();
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Hunza in April');
  });
});
