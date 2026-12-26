import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { App, FeaturedAlbum, FeaturedAlbumBoundary } from './main.jsx';
import { hydrateAppData } from './services/api/hydrateAppData.js';
import { getCurrentUser } from './services/api/auth.js';
import { getDestination } from './utils/domain.js';

vi.mock('./services/api/hydrateAppData.js', () => ({ hydrateAppData: vi.fn() }));
vi.mock('./services/api/auth.js', () => ({ getCurrentUser: vi.fn() }));
const motionLib = vi.hoisted(() => ({ gsap: { registerPlugin: vi.fn(), context: vi.fn(), timeline: vi.fn() }, ScrollTrigger: {}, revert: vi.fn() }));
vi.mock('gsap', () => ({ gsap: motionLib.gsap }));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: motionLib.ScrollTrigger }));

if (!window.PointerEvent) {
  window.PointerEvent = class extends MouseEvent {
    constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? 'mouse'; this.isPrimary = init.isPrimary ?? true; }
  };
}

const defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const settle = async (d) => { await act(async () => { d.resolve(null); await d.promise; }); };
const mm = (fn) => vi.stubGlobal('matchMedia', vi.fn((media) => ({ matches: fn(media), media, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })));
const href = window.location.href;
const histState = window.history.state;
let auth, catalog;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Unexpected network'))));
  mm(() => false);
  motionLib.revert.mockReset();
  motionLib.gsap.registerPlugin.mockReset();
  motionLib.gsap.context.mockReset().mockImplementation((fn) => { fn(); return { revert: motionLib.revert }; });
  motionLib.gsap.timeline.mockReset().mockImplementation(() => { const t = { fromTo: vi.fn(() => t), to: vi.fn(() => t) }; return t; });
  auth = defer(); catalog = defer();
  vi.mocked(getCurrentUser).mockReset().mockImplementation(() => auth.promise);
  vi.mocked(hydrateAppData).mockReset().mockImplementation(() => catalog.promise);
});
afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.unstubAllEnvs();
  delete window.requestIdleCallback; delete window.cancelIdleCallback; delete document.readyState; delete document.hidden; delete navigator.connection;
  localStorage.clear(); window.history.replaceState(histState, '', href);
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

/* ---------- FeaturedAlbum: states, input, gestures, announcements ---------- */
const IDS = ['hunza', 'fairy-meadows', 'lahore', 'makli-thatta', 'deosai'];
const dests = () => IDS.map(getDestination).filter(Boolean);
const card = (d) => <div data-testid="card"><a href={`#${d.id}`}>{d.name}</a><button type="button">Save {d.name}</button></div>;
const mount = (items) => render(<MemoryRouter><FeaturedAlbum items={items} renderCard={card} /></MemoryRouter>);
const nextBtn = () => screen.getByRole('button', { name: /^Next destination/ });
const prevBtn = () => screen.getByRole('button', { name: /^Previous destination/ });
const shown = () => screen.getByTestId('card').querySelector('a').textContent;
const stage = (c) => c.querySelector('.u2-album__stage');
const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true };
const swipe = (el, dx, dy = 0) => { fireEvent.pointerDown(el, { ...touch, clientX: 300, clientY: 200 }); fireEvent.pointerUp(el, { ...touch, clientX: 300 + dx, clientY: 200 + dy }); };

describe('FeaturedAlbum states', () => {
  it('0 records render nothing', () => { const { container } = mount([]); expect(container.querySelector('.u2-album')).toBeNull(); });
  it('1 record: card only, no navigation (photo credits live in the footer)', () => {
    mount(dests().slice(0, 1));
    expect(shown()).toBe(dests()[0].name);
    expect(screen.queryByRole('button', { name: /destination/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Image credits' })).toBeNull();
  });
  it('2 records: ends are aria-disabled and the bar steps once', () => {
    mount(dests().slice(0, 2));
    expect(prevBtn().getAttribute('aria-disabled')).toBe('true');
    expect(nextBtn().getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(nextBtn());
    expect(shown()).toBe(dests()[1].name);
    expect(nextBtn().getAttribute('aria-disabled')).toBe('true');
  });
  it('many: ten rapid Next presses end on the last card without overshoot', () => {
    mount(dests());
    for (let i = 0; i < 10; i += 1) fireEvent.click(nextBtn());
    expect(shown()).toBe(dests().at(-1).name);
    expect(document.querySelector('.u2-album__count strong').textContent).toBe('05');
  });
  it('has no duplicate tab stops: peeks are inert and hidden', () => {
    const { container } = mount(dests());
    expect(container.querySelectorAll('.u2-album__peek a, .u2-album__peek button, .u2-album__peek [tabindex]').length).toBe(0);
    container.querySelectorAll('.u2-album__peek').forEach((p) => expect(p.getAttribute('aria-hidden')).toBe('true'));
    expect(container.querySelectorAll('a[href], button').length).toBe(4); // card link+button, prev, next (photo credits live in the footer)
  });
  it('is still operable with reduced motion', () => {
    mm((m) => m.includes('prefers-reduced-motion'));
    mount(dests());
    fireEvent.click(nextBtn());
    expect(shown()).toBe(dests()[1].name);
  });
});

describe('FeaturedAlbum gestures', () => {
  it('a horizontal touch swipe navigates exactly one step in the right direction', () => {
    const { container } = mount(dests());
    swipe(stage(container), -80, 6);
    expect(shown()).toBe(dests()[1].name);
    swipe(stage(container), 80, -4);
    expect(shown()).toBe(dests()[0].name);
  });
  it('vertical pans, short moves, pointercancel and mouse never navigate', () => {
    const { container } = mount(dests());
    const el = stage(container);
    swipe(el, 6, 160);
    swipe(el, -30, 0);
    fireEvent.pointerDown(el, { ...touch, clientX: 300, clientY: 200 });
    fireEvent.pointerCancel(el, touch);
    fireEvent.pointerUp(el, { ...touch, clientX: 100, clientY: 200 });
    fireEvent.pointerDown(el, { pointerId: 2, pointerType: 'mouse', isPrimary: true, clientX: 300, clientY: 200 });
    fireEvent.pointerUp(el, { pointerId: 2, pointerType: 'mouse', isPrimary: true, clientX: 100, clientY: 200 });
    expect(shown()).toBe(dests()[0].name);
  });
  it('swallows only the click a swipe generated; taps and later clicks pass', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { container } = mount(dests());
    expect(fireEvent.click(screen.getByRole('link', { name: dests()[0].name }))).toBe(true); // plain tap
    swipe(stage(container), -80);
    expect(fireEvent.click(screen.getByRole('link', { name: dests()[1].name }), { detail: 1 })).toBe(false); // swipe click suppressed
    expect(fireEvent.click(screen.getByRole('link', { name: dests()[1].name }))).toBe(true);  // consumed once
    swipe(stage(container), -80);
    act(() => { vi.advanceTimersByTime(400); });
    expect(fireEvent.click(screen.getByRole('link', { name: dests()[2].name }))).toBe(true);  // guard expired
  });
  it('keyboard: arrows work from the nav buttons only', () => {
    mount(dests());
    fireEvent.keyDown(nextBtn(), { key: 'ArrowRight' });
    expect(shown()).toBe(dests()[1].name);
    fireEvent.keyDown(prevBtn(), { key: 'ArrowLeft' });
    expect(shown()).toBe(dests()[0].name);
    fireEvent.keyDown(screen.getByRole('button', { name: /^Save/ }), { key: 'ArrowRight' });
    expect(shown()).toBe(dests()[0].name);
  });
  it('keeps focus on the equivalent control when the card swaps', () => {
    const { container } = mount(dests());
    screen.getByRole('button', { name: /^Save/ }).focus();
    swipe(stage(container), -80);
    expect(document.activeElement.tagName).toBe('BUTTON');
    expect(document.activeElement.textContent).toContain(dests()[1].name);
  });
});

describe('FeaturedAlbum announcements', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  it('is silent on mount, announces once 350ms after the last of a burst', () => {
    mount(dests());
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    fireEvent.click(nextBtn()); fireEvent.click(nextBtn());
    act(() => { vi.advanceTimersByTime(349); });
    expect(status.textContent).toBe('');
    act(() => { vi.advanceTimersByTime(1); });
    expect(status.textContent).toMatch(new RegExp(`${dests()[2].name}.*3 of 5`));
  });
  it('announces when input returns to the same index and when pressing an end', () => {
    mount(dests());
    const status = screen.getByRole('status');
    fireEvent.click(nextBtn()); fireEvent.click(prevBtn());
    act(() => { vi.advanceTimersByTime(350); });
    expect(status.textContent).toMatch(/1 of 5\. First destination/);
    fireEvent.click(prevBtn());
    expect(status.textContent).toBe('');
    act(() => { vi.advanceTimersByTime(350); });
    expect(status.textContent).toMatch(/First destination/);
  });
});

describe('FeaturedAlbumBoundary', () => {
  it('falls back to the supplied grid when the album throws', () => {
    const Boom = () => { throw new Error('boom'); };
    render(<MemoryRouter><FeaturedAlbumBoundary fallback={<p>grid fallback</p>}><FeaturedAlbum items={dests()} renderCard={() => <Boom />} /></FeaturedAlbumBoundary></MemoryRouter>);
    expect(screen.getByText('grid fallback')).toBeTruthy();
  });
});

/* ---------- App level: flag, access path, F1 invariants, video ---------- */
function open() { window.history.pushState({}, '', '/'); return render(<App />); }
const ready = async () => { await settle(auth); await settle(catalog); await waitFor(() => expect(document.querySelector('.dest-card')).toBeTruthy()); };
describe('home flag and F1 invariants', () => {
  it('flag off: existing featured grid, no album, no spatial layers', async () => {
    vi.stubEnv('VITE_FLAG_ALBUM', '0');
    open(); await ready();
    expect(document.querySelector('.featured-grid .dest-card')).toBeTruthy();
    expect(document.querySelector('.u2-album')).toBeNull();
    expect(within(document.getElementById('featured')).getByRole('link', { name: 'All destinations' }).getAttribute('href')).toBe('/explore');
  });
  it('flag on: one interactive album card, All destinations stays, hero poster and single h1 intact', async () => {
    vi.stubEnv('VITE_FLAG_ALBUM', '1');
    open(); await ready();
    const album = document.querySelector('.u2-album');
    expect(album).toBeTruthy();
    expect(document.querySelector('.featured-grid')).toBeNull();
    expect(album.querySelectorAll('.dest-card').length).toBe(1);
    expect(within(document.getElementById('featured')).getByRole('link', { name: 'All destinations' }).getAttribute('href')).toBe('/explore');
    expect(document.querySelectorAll('#main h1').length).toBe(1);
    expect(document.querySelector('.hero__poster').getAttribute('fetchpriority')).toBe('high');
  });
});

describe('album flag defaults', () => {
  it('is on when the flag is unspecified', async () => {
    vi.stubEnv('VITE_FLAG_ALBUM', '');
    open(); await ready();
    expect(document.querySelector('.u2-album')).toBeTruthy();
  });
  it.each(['false', 'maybe'])('stays off for the flag value %s', async (value) => {
    vi.stubEnv('VITE_FLAG_ALBUM', value);
    open(); await ready();
    expect(document.querySelector('.featured-grid')).toBeTruthy();
    expect(document.querySelector('.u2-album')).toBeNull();
  });
});

describe('media and CSS contracts', () => {
  it('ships no background video and no recorded bird loop', async () => {
    const { HERO_MEDIA: real } = await vi.importActual('./data/content.js');
    expect(real.video).toBeUndefined();
    expect(real.audio).toBeUndefined(); // the journey sound is synthesised (utils/rideSound.js)
    expect(real.poster).toBeTruthy();
  });
  const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8');
  const u2 = css.slice(css.indexOf('/* U2:BEGIN'), css.indexOf('/* U2:END */'));
  it('keeps vertical pan native, no clip-path on the album, no snap/hijack/external urls', () => {
    expect(u2.length).toBeGreaterThan(500);
    expect(u2).toContain('touch-action: pan-y');
    expect(u2.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/(?:^|[;{])\s*(?:-webkit-)?clip-path\s*:/i);
    expect(u2).not.toMatch(/url\(|https?:|scroll-snap|overscroll-behavior|scroll-behavior|position: sticky/);
  });
});
