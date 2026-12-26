import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './main.jsx';

const session = vi.hoisted(() => ({ user: null }));
vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));
vi.mock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(session.user) }));

const renderAt = (path) => { window.history.pushState({}, '', path); return render(<App />); };
const hrefs = (root) => within(root).getAllByRole('link').map((link) => link.getAttribute('href'));
const openMenu = () => {
  const opener = screen.getByRole('button', { name: 'Open menu' });
  opener.focus();
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog', { name: 'Menu' }) };
};
const MENU_ROUTES = ['/', '/ride', '/explore', '/partners?type=accommodation', '/map', '/stories', '/quiz', '/plan', '/concierge', '/toolkit', '/compare', '/saved', '/account', '/membership', '/contact'];

beforeEach(() => {
  session.user = null;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Unexpected network'))));
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 14.1 mobile menu', () => {
  it('groups every menu route exactly once for a guest', async () => {
    renderAt('/about');
    const { dialog } = openMenu();
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Discover', 'Plan', 'You and support']);
    expect(hrefs(dialog).slice().sort()).toEqual(MENU_ROUTES.slice().sort());
    await waitFor(() => expect(within(dialog).getByRole('link', { name: 'Sign in' })).toBeTruthy());
    expect(within(dialog).queryByRole('link', { name: /^Notifications/ })).toBeNull();
    expect(within(dialog).getByRole('link', { name: 'Compare' })).toBeTruthy();
  });

  it('adds account and notification entries for a signed-in traveller', async () => {
    session.user = { id: 'user-1', name: 'Test Traveller', email: 'traveller@example.com', emailVerified: true };
    renderAt('/about');
    const { dialog } = openMenu();
    await waitFor(() => expect(within(dialog).getByRole('link', { name: 'Your account' })).toBeTruthy());
    expect(within(dialog).getByRole('link', { name: /^Notifications/ }).getAttribute('href')).toBe('/account#notifications');
    expect(within(dialog).queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('closes on Escape, releasing scroll and returning focus', async () => {
    renderAt('/about');
    const { opener } = openMenu();
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(opener.getAttribute('aria-expanded')).toBe('false'));
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('closes after following a grouped route', async () => {
    renderAt('/about');
    const { opener, dialog } = openMenu();
    fireEvent.click(within(dialog).getByRole('link', { name: 'Stories' }));
    await waitFor(() => expect(window.location.pathname).toBe('/stories'));
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(document.querySelector('.mobile-menu[role="dialog"]')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('#main h1')), { timeout: 5000 });
  });
});

describe('Phase 14.1 hero', () => {
  it('shows the search form and calls to action without a delayed wrapper', async () => {
    renderAt('/');
    const title = await screen.findByRole('heading', { level: 1, name: 'Explore Pakistan' });
    const hero = title.closest('.hero');
    const form = within(hero).getByRole('search');
    for (let node = form; node !== hero; node = node.parentElement) {
      expect(node.style.opacity).not.toBe('0');
      expect(node.style.transform).toBe('');
    }
    expect(within(hero).getByRole('link', { name: 'Explore destinations' }).getAttribute('href')).toBe('/explore');
    expect(within(hero).getByRole('button', { name: 'Plan with the concierge' })).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('Search destinations'), { target: { value: 'lakes' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Explore' }));
    await waitFor(() => expect(window.location.search).toBe('?q=lakes'));
  });
});

describe('Phase 14.1 footer', () => {
  it('keeps a single labelled support area with safe contact links', () => {
    renderAt('/about');
    const footer = document.querySelector('.site-footer');
    const whatsapp = footer.querySelectorAll('a[href^="https://wa.me/"]');
    const mail = footer.querySelectorAll('a[href^="mailto:"]');
    expect(whatsapp.length).toBe(1);
    expect(mail.length).toBe(1);
    expect(whatsapp[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(whatsapp[0].getAttribute('target')).toBe('_blank');
    expect(whatsapp[0].textContent).toContain('0313 7813498');
    expect(within(footer).getByText('Explore Pakistan Support:')).toBeTruthy();
    expect(within(footer).getByRole('link', { name: 'Contact form' }).getAttribute('href')).toBe('/contact');
  });

  it('keeps every destination, one planning action and the pricing disclaimer', () => {
    renderAt('/about');
    const footer = document.querySelector('.site-footer');
    const links = hrefs(footer);
    for (const path of ['/', '/explore', '/map', '/stories', '/partners', '/quiz', '/plan', '/concierge', '/toolkit', '/packages', '/saved', '/compare', '/membership', '/account', '/contact', '/about', '/faq']) {
      expect(links).toContain(path);
    }
    expect(within(footer).getByRole('heading', { level: 2 })).toBeTruthy();
    expect(within(footer).getByRole('link', { name: 'Start your itinerary' }).getAttribute('href')).toBe('/plan');
    expect(footer.textContent).toMatch(/published starting rates, checked/);
  });
});

describe('Phase 14.1 not found and motion', () => {
  it('offers recovery routes, stays out of the index and does not echo the address', async () => {
    renderAt('/secret-trail-123?token=abc');
    const title = await screen.findByRole('heading', { level: 1, name: 'This trail doesn’t lead anywhere' });
    const section = title.closest('section');
    // The way home, then the departures board: every row leads somewhere real.
    expect(hrefs(section)).toEqual(['/', '/', '/explore', '/map', '/plan', '/concierge']);
    expect(within(section).getByText('Cancelled')).toBeTruthy();
    expect(within(section).getByText('Error 404')).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Page not found · Explore Pakistan'));
    expect(document.head.querySelector('meta[name="robots"]').getAttribute('content')).toBe('noindex');
    expect(section.textContent).not.toMatch(/secret-trail|abc/);
  });

  it('gates the hero accent on motion preference and sizes the video control for touch', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.hero__title::after \{ animation:/);
    expect(css).toMatch(/\.hero \.hero__video-toggle \{ width: 44px; height: 44px; \}/);
  });
});
