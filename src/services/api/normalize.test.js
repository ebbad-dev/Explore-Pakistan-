import { describe, it, expect } from 'vitest';
import { normalizeDestination, normalizePackage } from './normalize.js';

describe('normalizeDestination', () => {
  it('maps every backend field back to the frontend DESTINATIONS shape', () => {
    const doc = {
      slug: 'hunza',
      name: 'Hunza Valley',
      region: 'gilgit-baltistan',
      area: 'Karimabad, Gojal & the Karakoram Highway',
      coordinates: { lat: 36.3236, lng: 74.6633 },
      categories: ['mountains', 'valleys'],
      bestSeasons: ['spring', 'summer'],
      bestMonthsNote: 'April to October',
      estimatedDuration: { minDays: 5, maxDays: 7 },
      budgetTier: 'mid',
      styles: ['scenic'],
      companions: ['solo', 'couple'],
      difficulty: 'easy',
      hiddenGem: false,
      tagline: 'Forts and orchards.',
      description: ['Paragraph one.', 'Paragraph two.'],
      highlights: ['Baltit fort'],
      culture: 'Burushaski is spoken here.',
      food: 'Try chapshuro.',
      practicalInformation: ['Carry your CNIC.'],
      relatedDestinationSlugs: ['skardu'],
    };

    expect(normalizeDestination(doc)).toEqual({
      id: 'hunza',
      name: 'Hunza Valley',
      region: 'gilgit-baltistan',
      area: 'Karimabad, Gojal & the Karakoram Highway',
      coords: { lat: 36.3236, lng: 74.6633 },
      categories: ['mountains', 'valleys'],
      seasons: ['spring', 'summer'],
      bestMonths: 'April to October',
      durationDays: [5, 7],
      budget: 'mid',
      styles: ['scenic'],
      companions: ['solo', 'couple'],
      difficulty: 'easy',
      hiddenGem: false,
      tagline: 'Forts and orchards.',
      overview: ['Paragraph one.', 'Paragraph two.'],
      highlights: ['Baltit fort'],
      culture: 'Burushaski is spoken here.',
      food: 'Try chapshuro.',
      prep: ['Carry your CNIC.'],
      relatedIds: ['skardu'],
    });
  });

  it('defaults missing optional array/string fields instead of throwing', () => {
    const doc = {
      slug: 'x', name: 'X', region: 'sindh',
      coordinates: { lat: 1, lng: 2 },
      estimatedDuration: { minDays: 1, maxDays: 2 },
      budgetTier: 'mid', difficulty: 'easy',
    };
    const result = normalizeDestination(doc);
    expect(result.categories).toEqual([]);
    expect(result.area).toBe('');
    expect(result.relatedIds).toEqual([]);
  });
});

describe('normalizePackage', () => {
  it('maps every backend field back to the frontend TOUR_PACKAGES shape', () => {
    const doc = {
      slug: 'tt-hunza',
      title: 'Hunza Valley tour',
      destinationSlugs: ['hunza'],
      operator: { name: 'Travelon Today', sourceUrl: 'https://travelontoday.com/hunza/' },
      priceVerifiedAt: '2026-10-27T00:00:00.000Z',
      priceAmount: 28500,
      priceBasis: 'per-person',
      priceQualifier: 'starting-from',
      durationLabel: '5–7 days',
      duration: { minDays: 5, maxDays: 7 },
      departureContext: 'Lahore or Islamabad',
      inclusions: ['Hotel'],
      exclusions: ['Lunch'],
      caveats: ['Rates may change.'],
      membershipEligibility: ['plus'],
      availabilityStatus: 'not-verified',
    };

    expect(normalizePackage(doc)).toEqual({
      id: 'tt-hunza',
      title: 'Hunza Valley tour',
      destinationIds: ['hunza'],
      operatorName: 'Travelon Today',
      sourceUrl: 'https://travelontoday.com/hunza/',
      sourceCheckedAt: '2026-10-27',
      pricePkr: 28500,
      priceBasis: 'per-person',
      priceQualifier: 'starting-from',
      durationLabel: '5–7 days',
      durationDays: [5, 7],
      departureContext: 'Lahore or Islamabad',
      inclusions: ['Hotel'],
      exclusions: ['Lunch'],
      caveats: ['Rates may change.'],
      membershipEligibility: ['plus'],
      availabilityStatus: 'not-verified',
    });
  });
});
