import { describe, it, expect } from 'vitest';
import { validateItineraryResult } from '../src/modules/concierge/tools/itinerarySchema.js';
import { stopInputSchema, dayInputSchema } from '../src/modules/trips/trip.validation.js';

function validCandidate(overrides = {}) {
  return {
    title: 'Hunza Valley — 2 days',
    origin: '',
    durationDays: 2,
    travelerCount: 2,
    destinationSlugs: ['hunza-valley'],
    days: [
      { id: 'day_1', dayNumber: 1, notes: 'Arrive and explore.', stops: [{ id: 'stop_1', destinationSlug: 'hunza-valley', note: 'Attabad Lake' }] },
      { id: 'day_2', dayNumber: 2, notes: 'Continue exploring.', stops: [{ id: 'stop_2', destinationSlug: 'hunza-valley', note: 'Baltit Fort' }] },
    ],
    budget: null,
    travelNotice: null,
    ...overrides,
  };
}

describe('itineraryResultSchema (Phase 10E canonical shape)', () => {
  it('accepts a well-formed candidate', () => {
    expect(() => validateItineraryResult(validCandidate())).not.toThrow();
  });

  it('rejects an unknown/extra top-level property (strict)', () => {
    expect(() => validateItineraryResult({ ...validCandidate(), activities: [] })).toThrow();
  });

  it('rejects a day with an unknown/extra property (strict)', () => {
    const candidate = validCandidate();
    candidate.days[0].type = 'sightseeing';
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects days.length not matching durationDays', () => {
    const candidate = validCandidate({ durationDays: 3 });
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects duplicate dayNumber values', () => {
    const candidate = validCandidate();
    candidate.days[1].dayNumber = 1;
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects a non-contiguous dayNumber sequence', () => {
    const candidate = validCandidate();
    candidate.days[1].dayNumber = 3;
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects a stop referencing a destinationSlug not in the itinerary\'s own destinationSlugs', () => {
    const candidate = validCandidate();
    candidate.days[0].stops[0].destinationSlug = 'some-other-place';
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects NaN/Infinity anywhere a finite number is required', () => {
    const candidate = validCandidate({ budget: { amount: Infinity, currency: 'PKR', isEstimate: true, assumptions: [] } });
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('rejects a budget currency other than the literal PKR', () => {
    const candidate = validCandidate({ budget: { amount: 1000, currency: 'USD', isEstimate: true, assumptions: [] } });
    expect(() => validateItineraryResult(candidate)).toThrow();
  });

  it('allows budget and travelNotice to be null', () => {
    expect(() => validateItineraryResult(validCandidate({ budget: null, travelNotice: null }))).not.toThrow();
  });

  it('rejects a model-style arbitrary id format being required — any string id is fine as long as it is present', () => {
    // ids are server-generated (see itineraryTool.js); the schema itself
    // only requires a string, which is the correct boundary — id
    // *provenance* is a construction-time guarantee, not a schema one.
    expect(() => validateItineraryResult(validCandidate())).not.toThrow();
  });

  it('each produced day/stop shape is accepted by the real Trip planner\'s own dayInputSchema/stopInputSchema (planner compatibility)', () => {
    const candidate = validCandidate();
    for (const day of candidate.days) {
      for (const stop of day.stops) {
        const stopResult = stopInputSchema.safeParse({ id: stop.id, destinationSlug: stop.destinationSlug, note: stop.note });
        expect(stopResult.success).toBe(true);
      }
      const dayResult = dayInputSchema.safeParse({ id: day.id, notes: day.notes, stops: day.stops.map((s) => ({ id: s.id, destinationSlug: s.destinationSlug, note: s.note })) });
      expect(dayResult.success).toBe(true);
    }
  });
});
