import { describe, it, expect } from 'vitest';
import { MEMBERSHIP_PLANS } from './membership.js';
import { STORIES, STORY_CATEGORIES } from './stories.js';
import { QUIZ_QUESTIONS } from './quiz.js';
import { PACKING_RULES, FAQ_ITEMS, SEASON_GUIDE, CURATED_ROUTES, HERO_MEDIA } from './content.js';
import { DESTINATIONS } from './destinations.js';
import { SEASONS, CITIES, COMPANIONS } from './taxonomy.js';
import MEDIA from './destination-media.json';

const destinationIds = new Set(DESTINATIONS.map((d) => d.id));

describe('MEMBERSHIP_PLANS', () => {
  it('has the 3 membership tiers with unique ids', () => {
    expect(MEMBERSHIP_PLANS).toHaveLength(3);
    const ids = MEMBERSHIP_PLANS.map((p) => p.id);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('STORIES', () => {
  it('has 9 stories, each referencing a real destination', () => {
    expect(STORIES).toHaveLength(9);
    STORIES.forEach((s) => {
      expect(Array.isArray(s.destinationIds)).toBe(true);
      s.destinationIds.forEach((id) => expect(destinationIds.has(id)).toBe(true));
      expect(Array.isArray(s.sections)).toBe(true);
      expect(s.sections.length).toBeGreaterThan(0);
    });
  });

  it('every story.category is a known story category', () => {
    const catIds = new Set(STORY_CATEGORIES.map((c) => c.id));
    STORIES.forEach((s) => expect(catIds.has(s.category)).toBe(true));
  });
});

describe('STORY_CATEGORIES', () => {
  it('has 8 categories with unique ids', () => {
    expect(STORY_CATEGORIES).toHaveLength(8);
    const ids = STORY_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(8);
  });
});

describe('QUIZ_QUESTIONS', () => {
  it('has 8 questions, each with at least one option', () => {
    expect(QUIZ_QUESTIONS).toHaveLength(8);
    QUIZ_QUESTIONS.forEach((q) => {
      expect(Array.isArray(q.options)).toBe(true);
      expect(q.options.length).toBeGreaterThan(0);
    });
  });

  it('the season question options line up with the real SEASONS enum plus "any"', () => {
    const q = QUIZ_QUESTIONS.find((x) => x.id === 'season');
    expect(q.options.length).toBe(SEASONS.length + 1);
  });

  it('the starting-city question options line up with the real CITIES enum plus "other"', () => {
    const q = QUIZ_QUESTIONS.find((x) => x.id === 'from');
    expect(q.options.length).toBe(CITIES.length + 1);
  });

  it('the companions question options match the real COMPANIONS enum exactly', () => {
    const q = QUIZ_QUESTIONS.find((x) => x.id === 'group');
    expect(q.options.map((o) => o.id)).toEqual(COMPANIONS.map((c) => c.id));
  });
});

describe('PACKING_RULES', () => {
  it('has a non-empty base list and season/activity rule maps', () => {
    expect(PACKING_RULES.base.length).toBeGreaterThan(0);
    expect(typeof PACKING_RULES.seasons).toBe('object');
    expect(typeof PACKING_RULES.activities).toBe('object');
  });
});

describe('FAQ_ITEMS', () => {
  it('has 11 FAQ entries with unique ids', () => {
    expect(FAQ_ITEMS).toHaveLength(11);
    const ids = FAQ_ITEMS.map((f) => f.id);
    expect(new Set(ids).size).toBe(11);
  });
});

describe('SEASON_GUIDE', () => {
  it('has an entry for every season with destination picks that exist', () => {
    SEASONS.forEach((s) => {
      expect(SEASON_GUIDE[s.id]).toBeTruthy();
      SEASON_GUIDE[s.id].picks.forEach((id) => expect(destinationIds.has(id)).toBe(true));
    });
  });
});

describe('CURATED_ROUTES', () => {
  it('has 5 routes, each stopping only at real destinations', () => {
    expect(CURATED_ROUTES).toHaveLength(5);
    CURATED_ROUTES.forEach((r) => {
      r.stops.forEach((id) => expect(destinationIds.has(id)).toBe(true));
    });
  });
});

describe('HERO_MEDIA', () => {
  it('has approved poster provenance, no background video and no recorded soundtrack (the journey sound is synthesised)', () => {
    expect(HERO_MEDIA.video).toBeUndefined();
    expect(HERO_MEDIA.audio).toBeUndefined();
    const poster = MEDIA.extras['home-hero'];
    expect(poster.approved).toBe(true);
    expect(poster.caption.trim()).not.toBe('');
    expect(HERO_MEDIA.poster).toBe(poster.path);
    expect(HERO_MEDIA.posterAlt).toBe(poster.alt);
    expect(HERO_MEDIA.posterCaption).toBe(poster.caption);
    expect(HERO_MEDIA.posterWidth).toBe(poster.width);
    expect(HERO_MEDIA.posterHeight).toBe(poster.height);
    expect(HERO_MEDIA.posterThumb).toBe(poster.thumb);
    expect(HERO_MEDIA).not.toHaveProperty('coords');
  });
});
