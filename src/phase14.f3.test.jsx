import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { App, RouteMeta, routeMeta, isDiscoveryEntrance, PUBLIC_DESCRIPTIONS } from './main.jsx';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));
vi.mock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));

const ORIGIN = 'https://explore-pakistans.netlify.app';
const read = (file) => readFileSync(resolve(process.cwd(), file), 'utf8');
const all = (selector) => document.head.querySelectorAll(selector);
const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content');
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');
const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href');
const go = (path) => act(() => { window.history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });
const wrapper = () => document.querySelector('#main > div');

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Unexpected network'))));
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('F3 route metadata', () => {
  it('gives every public static route a distinct description and a clean canonical', () => {
    const paths = Object.keys(PUBLIC_DESCRIPTIONS);
    expect(new Set(paths.map((path) => routeMeta(path).description)).size).toBe(paths.length);
    for (const path of paths) {
      expect(routeMeta(path).canonical).toBe(`${ORIGIN}${path}`);
      expect(routeMeta(path).noindex).toBe(false);
    }
  });
  it('describes known details, stays neutral while loading and rejects unknown ids', () => {
    expect(routeMeta('/destinations/hunza').canonical).toBe(`${ORIGIN}/destinations/hunza`);
    expect(routeMeta('/destinations/hunza').description).not.toBe(PUBLIC_DESCRIPTIONS['/']);
    expect(routeMeta('/destinations/hunza', false)).toMatchObject({ canonical: null, noindex: false });
    expect(routeMeta('/destinations/not-a-real-place')).toMatchObject({ canonical: null, noindex: true });
    expect(routeMeta('/stories/not-a-real-story')).toMatchObject({ canonical: null, noindex: true });
  });
  it('keeps private and unknown routes out of the index without echoing identifiers', () => {
    const paths = ['/account', '/account/inquiries/secret-123', '/account/enquiries/secret-123', '/plan', '/plan/secret-123', '/saved', '/verify-email', '/reset-password', '/admin', '/admin/secret-123', '/secret-123'];
    for (const path of paths) {
      const meta = routeMeta(path);
      expect(meta).toMatchObject({ canonical: null, noindex: true });
      expect(meta.description).not.toContain('secret-123');
    }
  });
  it('replaces tags across transitions without duplicates or stale values', () => {
    const view = render(<RouteMeta pathname="/faq" />);
    expect(canonical()).toBe(`${ORIGIN}/faq`);
    view.rerender(<RouteMeta pathname="/saved" />);
    expect(robots()).toBe('noindex');
    expect(canonical()).toBeUndefined();
    expect(description()).not.toBe(PUBLIC_DESCRIPTIONS['/faq']);
    view.rerender(<RouteMeta pathname="/about" />);
    expect(robots()).toBeUndefined();
    expect(description()).toBe(PUBLIC_DESCRIPTIONS['/about']);
    expect(all('meta[name="description"]').length).toBe(1);
    expect(all('link[rel="canonical"]').length).toBe(1);
  });
});

describe('F3 page entrance and app transitions', () => {
  it('enters on every public route, leaving only home and admin alone', () => {
    for (const path of ['/explore', '/packages', '/map', '/stories', '/stories/a', '/destinations/hunza', '/account', '/plan', '/saved', '/contact', '/reset-password']) expect(isDiscoveryEntrance(path)).toBe(true);
    for (const path of ['/', '/admin', '/admin/secret-123']) expect(isDiscoveryEntrance(path)).toBe(false);
  });
  it('skips first paint, enters on navigation and keeps titles and metadata current', async () => {
    window.history.pushState({}, '', '/explore?region=gilgit-baltistan&token=abc');
    render(<App />);
    await waitFor(() => expect(document.title).toBe('Explore destinations · Explore Pakistan'));
    expect(wrapper().classList.contains('route-enter')).toBe(false);
    expect(canonical()).toBe(`${ORIGIN}/explore`);
    go('/about');
    await waitFor(() => expect(document.title).toBe('About and responsible travel · Explore Pakistan'));
    expect(wrapper().classList.contains('route-enter')).toBe(true);
    go('/stories');
    await waitFor(() => expect(wrapper().classList.contains('route-enter')).toBe(true));
    await waitFor(() => expect(document.title).toBe('Stories · Explore Pakistan'));
    go('/account/inquiries/secret-123');
    await waitFor(() => expect(robots()).toBe('noindex'));
    expect(canonical()).toBeUndefined();
    expect(description()).not.toContain('secret-123');
    expect(wrapper().classList.contains('route-enter')).toBe(true);
  });
  it('only animates the entrance when motion is allowed', () => {
    expect(read('src/style.css')).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.route-enter \{ animation: route-enter 200ms/);
  });
});

describe('F3 static SEO files and report-only policy', () => {
  it('lists exactly the public static routes in the sitemap and links it from robots', () => {
    const locations = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
    const approved = ["/","/explore","/packages","/stories","/partners","/toolkit","/membership","/about","/faq","/contact","/credits","/map"];
    expect(locations.sort()).toEqual(approved.map((path) => `${ORIGIN}${path}`).sort());
    expect(approved.every((path) => Object.hasOwn(PUBLIC_DESCRIPTIONS, path))).toBe(true);
    expect(read('public/robots.txt')).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });
  it('adds a non-enforcing policy without eval or a collector', () => {
    const config = read('netlify.toml');
    expect(config).toContain('Content-Security-Policy-Report-Only');
    expect(config).not.toMatch(/unsafe-eval|report-uri|report-to|Content-Security-Policy\s*=/);
  });
});
