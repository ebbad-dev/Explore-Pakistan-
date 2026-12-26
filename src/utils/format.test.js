import { describe, it, expect } from 'vitest';
import {
  formatPkr, formatDate, addDaysIso, cx, uid, toNumber, labelOf, regionName, formatCoords, durationLabel,
} from './format.js';

// Characterization tests: pin down current behavior before/during Phase 1 extraction and later refactors

describe('formatPkr', () => {
  it('formats a whole number with PKR prefix and thousands separators', () => {
    expect(formatPkr(28500)).toBe('PKR 28,500');
  });
  it('rounds non-integer values', () => {
    expect(formatPkr(1999.6)).toBe('PKR 2,000');
  });
  it('returns an em dash for non-finite input', () => {
    expect(formatPkr(NaN)).toBe('—');
    expect(formatPkr(Infinity)).toBe('—');
    expect(formatPkr(undefined)).toBe('—');
  });
});

describe('addDaysIso', () => {
  it('keeps the start date for day one and counts on from there, across months and years', () => {
    expect(addDaysIso('2027-04-10', 0)).toBe('2027-04-10');
    expect(addDaysIso('2027-04-30', 1)).toBe('2027-05-01');
    expect(addDaysIso('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('returns an empty string for a date it cannot read', () => {
    expect(addDaysIso('', 0)).toBe('');
  });
});

describe('formatDate', () => {
  it('formats an ISO date string as "D Mon YYYY"', () => {
    expect(formatDate('2026-10-27')).toBe('27 Oct 2026');
  });
  it('returns the original string when it cannot be parsed', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});

describe('cx', () => {
  it('joins truthy class name parts with a space', () => {
    expect(cx('a', null, 'b', undefined, false, 'c')).toBe('a b c');
  });
  it('returns an empty string when nothing is truthy', () => {
    expect(cx(null, undefined, false)).toBe('');
  });
});

describe('uid', () => {
  it('prefixes the generated id', () => {
    expect(uid('trip')).toMatch(/^trip-/);
  });
  it('defaults to the "id" prefix', () => {
    expect(uid()).toMatch(/^id-/);
  });
  it('generates distinct values across calls', () => {
    const a = uid('x');
    const b = uid('x');
    expect(a).not.toBe(b);
  });
});

describe('toNumber', () => {
  it('passes through a finite number unchanged', () => {
    expect(toNumber(42)).toBe(42);
  });
  it('parses a numeric string, stripping thousands separators', () => {
    expect(toNumber('28,500')).toBe(28500);
  });
  it('falls back when the value cannot be parsed', () => {
    expect(toNumber('not a number', -1)).toBe(-1);
    expect(toNumber(undefined)).toBe(0);
  });
});

describe('labelOf', () => {
  const list = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];
  it('returns the label for a known id', () => {
    expect(labelOf(list, 'b')).toBe('Beta');
  });
  it('falls back to the id itself when not found', () => {
    expect(labelOf(list, 'z')).toBe('z');
  });
});

describe('regionName', () => {
  it('resolves a known region id to its display name', () => {
    expect(regionName('gilgit-baltistan')).toBe('Gilgit-Baltistan');
    expect(regionName('punjab')).toBe('Punjab');
  });
  it('falls back to the id itself when not found', () => {
    expect(regionName('nowhere')).toBe('nowhere');
  });
});

describe('formatCoords', () => {
  it('formats northern/eastern coordinates', () => {
    expect(formatCoords({ lat: 36.3236, lng: 74.6633 })).toBe('36.32° N · 74.66° E');
  });
  it('formats southern/western coordinates', () => {
    expect(formatCoords({ lat: -10.5, lng: -20.25 })).toBe('10.50° S · 20.25° W');
  });
});

describe('durationLabel', () => {
  it('shows a single day label when min equals max and is 1', () => {
    expect(durationLabel([1, 1])).toBe('1 day');
  });
  it('pluralizes a single repeated day value above 1', () => {
    expect(durationLabel([3, 3])).toBe('3 days');
  });
  it('shows a range when min and max differ', () => {
    expect(durationLabel([5, 7])).toBe('5–7 days');
  });
});
