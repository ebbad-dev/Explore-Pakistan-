import { describe, it, expect } from 'vitest';
import { bestMonthsOf, sharedBestMonths, monthWeeks, isIso, daysBetween, todayIso } from './season.js';
import { DESTINATIONS } from '../data/destinations.js';

const place = (bestMonths, seasons = []) => ({ bestMonths, seasons });

describe('best months', () => {
  it('reads a range from the place’s own words', () => {
    expect(bestMonthsOf(place('April to October; blossom in early spring'))).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(bestMonthsOf(place('Roughly July to September, when the road is open'))).toEqual([6, 7, 8]);
    expect(bestMonthsOf(place('Mid-May to September; upper roads close with snow'))).toEqual([4, 5, 6, 7, 8]);
  });
  it('carries a range over the new year', () => {
    expect(bestMonthsOf(place('November to February; the rally is usually in February'))).toEqual([0, 1, 10, 11]);
  });
  it('falls back to the seasons, and marks nothing when every month is good', () => {
    expect(bestMonthsOf(place('', ['winter', 'spring']))).toEqual([0, 1, 2, 3, 4, 11]);
    expect(bestMonthsOf(place('All year; winter for snow', ['spring', 'winter']))).toEqual([]);
    expect(bestMonthsOf(place('May for the festival', ['spring', 'summer', 'autumn', 'winter']))).toEqual([]);
    expect(bestMonthsOf(undefined)).toEqual([]);
  });
  it('finds the months that suit every place on a trip', () => {
    expect(sharedBestMonths([place('April to October'), place('July to September'), place('All year')])).toEqual([6, 7, 8]);
    expect(sharedBestMonths([place('July to August'), place('November to February')])).toEqual([]);
    expect(sharedBestMonths([])).toEqual([]);
  });
  it('reads every destination in the catalogue', () => {
    DESTINATIONS.forEach((d) => expect(bestMonthsOf(d).every((m) => m >= 0 && m < 12), d.id).toBe(true));
    expect(bestMonthsOf(DESTINATIONS.find((d) => d.id === 'fairy-meadows'))).toEqual([3, 4, 5, 6, 7, 8]);
  });
});

describe('calendar days', () => {
  it('lays a month out in whole weeks from Monday', () => {
    const weeks = monthWeeks(2027, 1); // February 2027 starts on a Monday and has 28 days
    expect(weeks).toHaveLength(4);
    expect(weeks[0][0]).toBe('2027-02-01');
    expect(weeks[3][6]).toBe('2027-02-28');
    expect(monthWeeks(2028, 1).flat().filter(Boolean)).toHaveLength(29);
    expect(monthWeeks(2027, 0)[0].slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
  });
  it('knows a real date from a wrong one, and counts days', () => {
    expect(isIso('2027-02-29')).toBe(false);
    expect(isIso('2028-02-29')).toBe(true);
    expect(isIso('')).toBe(false);
    expect(daysBetween('2027-03-30', '2027-04-02')).toBe(3);
    expect(todayIso(new Date(2027, 0, 5, 1))).toBe('2027-01-05');
  });
});
