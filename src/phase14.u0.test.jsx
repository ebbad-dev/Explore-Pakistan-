// U0 candidate regression suite. Execution and browser visual acceptance remain pending.
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { App, ScrollToTop } from './main.jsx';
import { FAQ_ITEMS, HERO_MEDIA } from './data/content.js';
import MEDIA from './data/destination-media.json';
import { readFileSync } from 'node:fs';
import { URL as NodeURL, fileURLToPath } from 'node:url';

// Vitest stubs CSS imports by default; read the actual file so contrast checks cannot silently use a stub.
const css = readFileSync(fileURLToPath(new NodeURL('./style.css', import.meta.url)), 'utf8');

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));
vi.mock('./services/api/auth.js', () => ({
  getCurrentUser: () => Promise.resolve(null),
}));

const originalUrl = window.location.href;
const originalState = window.history.state;
let scroll;
let network;

beforeEach(() => {
  scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  network = vi.fn(() => Promise.reject(new Error('Unexpected network request in U0')));
  vi.stubGlobal('fetch', network);
  vi.stubGlobal('matchMedia', vi.fn((media) => ({
    matches: media === '(max-width: 767.98px), (max-height: 500px)', media, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })));
});

afterEach(() => {
  cleanup();
  window.history.replaceState(originalState, '', originalUrl);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderAt(path) {
  window.history.pushState({}, '', path);
  const view = render(<App />);
  await screen.findByRole('contentinfo');
  expect(screen.queryByText('Something went wrong on this page')).toBeNull();
  return view;
}

function expectInitiallyVisible(node) {
  expect(node).toBeTruthy();
  expect(node.hidden).toBe(false);
  expect(node.getAttribute('aria-hidden')).not.toBe('true');
  expect(node.style.visibility).not.toBe('hidden');
  expect(node.style.display).not.toBe('none');
  expect(Number(node.style.opacity || 1)).toBeGreaterThan(0);
  expect(node.style.transform || 'none').toBe('none');
}

describe('U0 rendered public pages', () => {
  it('renders direct contact details without currency prefixes and retains actionable destinations', async () => {
    const { container } = await renderAt('/');
    const footer = screen.getByRole('contentinfo');
    const home = container.querySelector('.home-contact-methods');
    const tip = container.querySelector('.whatsapp-float__tip');
    expect(home).toBeTruthy();
    expect(tip.textContent).toMatch(/^WhatsApp: 0313 7813498$/);
    const email = footer.querySelector('a[href^="mailto:"]').getAttribute('href').slice(7).split('?')[0];
    expect(email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    for (const area of [footer, home, tip]) {
      expect(area.textContent).not.toMatch(/\$(0313|\S+@)/);
    }
    for (const area of [footer.querySelector('.site-footer__contact-links'), footer.querySelector('.site-footer__base-links'), home]) {
      const phone = area.querySelector('a[href^="https://wa.me/"]');
      const mail = area.querySelector('a[href^="mailto:"]');
      expect(phone.textContent).toContain('0313 7813498');
      expect(phone.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/923137813498\?text=.+/);
      expect(mail.textContent).toContain(email);
      expect(mail.getAttribute('href')).toContain(`mailto:${email}?subject=`);
    }
    expect(network).not.toHaveBeenCalled();
  });

  it('focuses the real destination page heading after a footer navigation and preserves query focus', async () => {
    await renderAt('/');
    const first = screen.getByRole('heading', { level: 1, name: /Pakistan, beyond the expected/i });
    expect(document.activeElement).not.toBe(first);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'All destinations' });
    link.focus();
    scroll.mockClear();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    fireEvent.click(link);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/explore');
      const heading = document.querySelector('#main h1');
      expect(heading).toBeTruthy();
      expect(heading).not.toBe(first);
      expect(document.activeElement).toBe(heading);
      expect(heading.getAttribute('tabindex')).toBe('-1');
    });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
    const input = document.querySelector('.explore-search input');
    expect(input).toBeTruthy();
    input.focus();
    scroll.mockClear();
    fireEvent.change(input, { target: { value: 'Hunza' } });
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('q')).toBe('Hunza'));
    expect(document.activeElement).toBe(input);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('renders a visible first route and heading with the approved responsive photograph', async () => {
    const { container } = await renderAt('/');
    const record = MEDIA.extras['home-hero'];
    expect(record.approved).toBe(true);
    expect(record.id).toBe('home-hero');
    const heading = screen.getByRole('heading', { level: 1, name: /Pakistan, beyond the expected/i });
    expectInitiallyVisible(heading);
    expectInitiallyVisible(container.querySelector('#main > div'));
    const poster = container.querySelector('.hero__poster');
    expect(poster.getAttribute('src')).toBe(record.path);
    expect(poster.getAttribute('alt')).toBe(record.alt);
    expect(poster.getAttribute('srcset')).toBe(`${record.thumb} 640w, ${record.path} 1600w`);
    expect(poster.getAttribute('sizes')).toBe('100vw');
    expect(poster.closest('picture').querySelector('source').getAttribute('srcset')).toBe(record.mobileVariant.path);
    expect(record.mobileVariant.bytes).toBeLessThanOrEqual(250000);
    expect(container.querySelector('.layout-tools .concierge-launcher')).toBeTruthy();
    expect(container.querySelector('.layout-tools .whatsapp-float')).toBeTruthy();
    expect(poster.getAttribute('width')).toBe('1600');
    expect(poster.getAttribute('height')).toBe('1029');
    expect(HERO_MEDIA.posterThumbHeight).toBe(412);
    expect(HERO_MEDIA.posterThumbWidth).toBe(640);
    expect(container.querySelector('.hero__coords').textContent.trim()).toBe(record.caption);
    expect(container.querySelector('.hero__video')).toBeNull();
    expect(container.querySelector('.hero').textContent).not.toMatch(/36\.32°|74\.66°/);
    const map = screen.getByRole('group', { name: 'Illustrative connections' });
    expect(map.textContent).toMatch(/Illustrative connections.*do not show actual routes/i);
    expect(map.querySelectorAll('.schematic-map__dot').length).toBeGreaterThan(0);
    expect(map.querySelectorAll('.schematic-map__route-line').length).toBeGreaterThan(0);
  });

  it('does not attribute the video to the poster photographer or location and restores the caption on video failure', async () => {
    window.matchMedia.mockImplementation((media) => ({
      media, matches: false, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    const { container } = await renderAt('/');
    await waitFor(() => expect(container.querySelector('.hero__video')).toBeTruthy());
    expect(container.querySelector('.hero__coords')).toBeNull();
    expect(container.querySelector('.hero__poster').getAttribute('alt')).toBe('');
    fireEvent.error(container.querySelector('.hero__video'));
    await waitFor(() => expect(container.querySelector('.hero__coords').textContent.trim()).toBe(MEDIA.extras['home-hero'].caption));
    expect(container.querySelector('.hero__poster').getAttribute('alt')).toBe(MEDIA.extras['home-hero'].alt);
    expect(network).not.toHaveBeenCalled();
  });

  it('restores the responsive poster after a successful load and exposes the visible concierge label', async () => {
    const { container } = await renderAt('/');
    const poster = container.querySelector('.hero__poster');
    fireEvent.error(poster);
    expect(poster.style.display).toBe('none');
    fireEvent.load(poster);
    expect(poster.style.display).toBe('');
    expect(screen.getByRole('button', { name: /^Ask the concierge/ })).toBeTruthy();
    expect(network).not.toHaveBeenCalled();
  });

  it('distinguishes guest browser storage, account storage and local-only features', async () => {
    const answer = FAQ_ITEMS.find(({ id }) => id === 'saved').a;
    expect(answer).toMatch(/guest.*trips and saved places.*this browser/i);
    expect(answer).toMatch(/sign in.*trips and saved places.*your account/i);
    expect(answer).toMatch(/collections, passport stamps, comparisons and packing lists stay in this browser/i);
    expect(answer).toMatch(/fail to import.*this browser/i);
    const { container } = await renderAt('/');
    expect(container.querySelector('.value-line').textContent).toMatch(/browser for guests.*account when signed in/i);
    fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Trip planner' }));
    await screen.findByRole('heading', { level: 1, name: 'Your trips' });
    expect(container.querySelector('#main .page-lead').textContent).toMatch(/Guest trips are saved in this browser\. Signed-in trips are saved to your account\./);
    fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Account' }));
    await screen.findByRole('heading', { name: 'Sign in or create an account' });
    expect(container.querySelector('.account-form__inner').textContent).toMatch(/guest.*browser.*account.*Collections and passport stamps stay in this browser/i);
  });
});

function FocusFixture() {
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState(false);
  return (
    <MemoryRouter initialEntries={['/start']}>
      <ScrollToTop />
      <Link to="/next">Next</Link>
      <Link to="/next?q=mountains">Filter</Link>
      <Link to="/anchor#target">Anchor</Link>
      <Link to="/delayed">Delayed</Link>
      <Link to="/busy">Busy</Link>
      <button onClick={() => setReady(true)}>Resolve</button>
      <button onClick={() => setDialog(true)}>Open dialog</button>
      {dialog && <div role="dialog" aria-modal="true"><button>Inside dialog</button></div>}
      <main id="main">
        <Routes>
          <Route path="/start" element={<h1>Start page</h1>} />
          <Route path="/next" element={<h1>Next page</h1>} />
          <Route path="/anchor" element={<><h1>Anchor page</h1><p id="target">Target</p></>} />
          <Route path="/delayed" element={ready ? <h1>Delayed page</h1> : <div aria-busy="true"><h1>Loading</h1></div>} />
          <Route path="/busy" element={<div aria-busy={!ready}><h1>Busy page</h1></div>} />
        </Routes>
      </main>
    </MemoryRouter>
  );
}

describe('U0 route focus lifecycle', () => {
  it('leaves mount, search and fragment navigation alone', async () => {
    render(<FocusFixture />);
    expect(document.activeElement).not.toBe(screen.getByText('Start page'));
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Next page')));
    const filter = screen.getByText('Filter');
    filter.focus();
    scroll.mockClear();
    fireEvent.click(filter);
    expect(document.activeElement).toBe(filter);
    const anchor = screen.getByText('Anchor');
    anchor.focus();
    fireEvent.click(anchor);
    await screen.findByText('Anchor page');
    expect(document.activeElement).toBe(anchor);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('waits for a delayed heading without repeatedly scrolling', async () => {
    render(<FocusFixture />);
    fireEvent.click(screen.getByText('Delayed'));
    const loading = await screen.findByRole('heading', { name: 'Loading' });
    expect(document.activeElement).not.toBe(loading);
    fireEvent.click(screen.getByText('Resolve'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Delayed page')));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('waits for a busy region to become ready without replacing the heading', async () => {
    render(<FocusFixture />);
    fireEvent.click(screen.getByText('Busy'));
    const heading = await screen.findByRole('heading', { name: 'Busy page' });
    expect(document.activeElement).not.toBe(heading);
    fireEvent.click(screen.getByText('Resolve'));
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByRole('heading', { name: 'Busy page' })).toBe(heading);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('cancels pending focus when the user moves focus', async () => {
    render(<FocusFixture />);
    fireEvent.click(screen.getByText('Delayed'));
    await screen.findByText('Loading');
    const control = screen.getByText('Resolve');
    control.focus();
    fireEvent.click(control);
    await screen.findByText('Delayed page');
    expect(document.activeElement).toBe(control);
  });

  it('keeps focus inside an open dialog during navigation', async () => {
    render(<FocusFixture />);
    fireEvent.click(screen.getByText('Open dialog'));
    const control = screen.getByText('Inside dialog');
    control.focus();
    fireEvent.click(screen.getByText('Next'));
    await screen.findByText('Next page');
    expect(document.activeElement).toBe(control);
  });
});

// Read the actual stylesheet because jsdom does not reliably resolve inherited CSS variables.
function declarations(block) {
  return Object.fromEntries([...block.matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g)].map(([, key, value]) => [key, value.trim()]));
}
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), values: declarations(body) }));
const rootRule = rules.find(({ selector }) => selector === ':root');
if (!rootRule) throw new Error('Actual stylesheet is missing its root token declaration');
const root = rootRule.values;
function rule(selector) {
  const match = rules.find((entry) => entry.selector === selector);
  expect(match, `Missing CSS rule ${selector}`).toBeTruthy();
  return match.values;
}
function resolve(value, tokens = root, seen = []) {
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  if (!reference) return value;
  const name = reference[1];
  expect(seen).not.toContain(name);
  expect(tokens[name], `Undefined token ${name}`).toBeTruthy();
  return resolve(tokens[name], tokens, [...seen, name]);
}
function luminance(value) {
  const hex = value.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3');
  expect(hex).toMatch(/^#[\da-f]{6}$/i);
  const channels = hex.slice(1).match(/../g).map((pair) => {
    const n = parseInt(pair, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('U0 stylesheet contrast matrix', () => {
  it('resolves the semantic roles from the existing palette and removes undefined colour references', () => {
    expect(root['--text-link']).toBe('var(--teal-800)');
    expect(root['--border-control'].toUpperCase()).toBe('#7D8B88');
    for (const name of ['--teal-300', '--teal-600', '--saffron-400']) {
      expect(resolve(`var(${name})`)).toMatch(/^#[\da-f]{6}$/i);
    }
    expect(css).not.toContain('var(--saffron-600)');
    const declared = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
    const referenced = [...css.matchAll(/var\((--[\w-]+)\s*\)/g)].map((match) => match[1]);
    expect([...new Set(referenced.filter((name) => name !== '--pct' && !declared.has(name)))]).toEqual([]);
    expect(css).not.toMatch(/(?:^|[\s;{])color:\s*var\(--teal-700\)/m);
  });

  it('meets 4.5 to 1 for normal text on each light surface', () => {
    for (const selector of ['a', '.eyebrow', '.btn-link-plain', '.wordmark em', '.filter-panel__count', '.region-row__short', '.journey-line__day', '.plan-strip__price', '.pkg-card__operator', '.story-card__cat', '.plan-card__price', '.narration__note']) {
      const colour = rule(selector).color;
      expect(colour).toBe('var(--text-link)');
      for (const surface of ['--paper', '--stone-100', '--stone-200', '--ivory']) {
        expect(contrast(resolve(colour), resolve(root[surface])), `${selector} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('meets 3 to 1 for control boundaries on their actual surfaces', () => {
    for (const [selector, property] of [['.form-control, .form-select', 'border-color'], ['.form-check-input', 'border-color'], ['.toggle-chip', 'border'], ['.segmented', 'border'], ['.season-tab', 'border'], ['.quiz-option', 'border'], ['.suggestion-chip', 'border'], ['.btn-ghost', '--bs-btn-border-color']]) {
      const border = rule(selector)[property];
      expect(border).toContain('var(--border-control)');
      const role = border.match(/var\(--border-control\)/)[0];
      for (const surface of ['--paper', '--stone-100', '--ivory']) {
        expect(contrast(resolve(role), resolve(root[surface])), `${selector} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
      const stone = { ...root, ...rule('.section--stone, .prep-box, .map-panel') };
      expect(contrast(resolve(role, stone), resolve(root['--stone-200']))).toBeGreaterThanOrEqual(3);
    }
    const focusBorder = rule('.form-control:focus, .form-select:focus')['border-color'];
    expect(contrast(resolve(focusBorder), resolve(root['--paper']))).toBeGreaterThanOrEqual(3);
  });

  it('keeps light text on ink surfaces and sufficient contrast on coloured buttons', () => {
    const darkRule = rules.find(({ selector, values }) => selector.startsWith(':where(.section--ink,') && values['--text-link']);
    expect(darkRule).toBeTruthy();
    const darkTokens = { ...root, ...darkRule.values };
    for (const surface of ['--ink-950', '--ink-900']) {
      for (const colour of [resolve(rule('a').color, darkTokens), resolve(root['--teal-300']), resolve(root['--ivory']), resolve(rule('.plan-card--trailblazer .plan-card__price').color)]) {
        expect(contrast(colour, resolve(root[surface]))).toBeGreaterThanOrEqual(4.5);
      }
    }
    const primary = rule('.btn-primary');
    expect(contrast(resolve(primary['--bs-btn-color']), resolve(primary['--bs-btn-bg']))).toBeGreaterThanOrEqual(4.5);
    const email = rule('.site-footer__contact-pill--email:hover');
    expect(contrast(resolve(email.color), resolve(email.background))).toBeGreaterThanOrEqual(4.5);
    const whatsapp = rule('.site-footer .site-footer__contact-pill--whatsapp:hover');
    expect(contrast(resolve(whatsapp.color), resolve(whatsapp.background))).toBeGreaterThanOrEqual(4.5);
  });
});
