import { describe, it, expect, afterEach, vi } from 'vitest';
import { StrictMode } from 'react';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS } from './data/destinations.js';
import { REGIONS } from './data/taxonomy.js';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

// The Map ID variable name is read from the application source, not invented here.
const MAP_ID_ENV = /(VITE_[A-Z_]*MAP_ID)/.exec(readFileSync(join(process.cwd(), 'src', 'main.jsx'), 'utf8'))?.[1];

// Local synthetic google.maps: removable listener handles, explicit rendering transitions,
// recorded camera/bounds calls and a controllable deferred idle queue.
function installFakeGoogleMaps({ renderingType = 'VECTOR', deferIdle = false } = {}) {
  const createdMaps = [];
  const createdMarkers = [];
  const createdLayers = [];
  const idleQueue = [];
  const clearInstanceListeners = vi.fn((target) => { target._listeners = {}; });
  const subscribe = (target, event, cb) => {
    if (!target._listeners[event]) target._listeners[event] = new Set();
    const set = target._listeners[event];
    set.add(cb);
    return { remove: () => set.delete(cb) };
  };
  const emit = (target, event) => { [...(target._listeners[event] || [])].forEach((cb) => cb()); };

  class FakeMarker {
    constructor(opts) {
      this.opts = opts;
      this._listeners = {};
      this.attached = !!opts.map;
      createdMarkers.push(this);
    }
    addListener(event, cb) { return subscribe(this, event, cb); }
    setIcon(icon) { this.opts.icon = icon; }
    setMap(map) { this.attached = !!map; }
    getLabel() { return this.opts.label; }
    fireClick() { emit(this, 'click'); }
  }

  class FakeMap {
    constructor(el, opts) {
      this.el = el;
      this.initialOpts = { ...opts };
      this.opts = { ...opts };
      this._rendering = opts.renderingType === 'VECTOR' ? renderingType : 'RASTER';
      this._listeners = {};
      this.tilt = 0;
      this.heading = 0;
      this.mapTypeId = 'roadmap';
      this.fitCalls = [];
      this.cameraCalls = [];
      this.panToCalls = [];
      this.centerCalls = [];
      this.zoomCalls = [];
      this.optionCalls = [];
      createdMaps.push(this);
    }
    addListener(event, cb) { return subscribe(this, event, cb); }
    getRenderingType() { return this._rendering; }
    setRendering(type) {
      this._rendering = type;
      if (type !== 'VECTOR') { this.tilt = 0; this.heading = 0; }
      emit(this, 'renderingtype_changed');
    }
    fitBounds(bounds, padding) {
      this.fitCalls.push({ bounds, padding });
      this.tilt = 0;
      this.heading = 0;
    }
    setCenter(c) { this.centerCalls.push(c); }
    setZoom(z) { this.zoomCalls.push(z); }
    panTo(c) { this.panToCalls.push(c); }
    moveCamera(o) {
      this.cameraCalls.push({ ...o });
      if ('tilt' in o) this.tilt = o.tilt;
      if ('heading' in o) this.heading = o.heading;
    }
    setMapTypeId(id) { this.mapTypeId = id; }
    setOptions(o) { this.optionCalls.push({ ...o }); Object.assign(this.opts, o); }
  }

  function makeFakeLayerClass(kind) {
    return class {
      constructor() { this.kind = kind; this.map = null; createdLayers.push(this); }
      setMap(map) { this.map = map; }
    };
  }

  window.google = {
    maps: {
      Map: FakeMap,
      Marker: FakeMarker,
      LatLngBounds: class { constructor() { this.points = []; } extend(p) { this.points.push(p); return this; } },
      SymbolPath: { CIRCLE: 'circle' },
      RenderingType: { VECTOR: 'VECTOR', RASTER: 'RASTER', UNINITIALIZED: 'UNINITIALIZED' },
      TrafficLayer: makeFakeLayerClass('traffic'),
      TransitLayer: makeFakeLayerClass('transit'),
      BicyclingLayer: makeFakeLayerClass('bicycling'),
      event: {
        clearInstanceListeners,
        addListenerOnce: (target, event, cb) => {
          if (event !== 'idle' || !deferIdle) {
            if (event === 'idle') { cb(); return { remove() {} }; }
            return subscribe(target, event, cb);
          }
          const entry = { target, cb, removed: false };
          idleQueue.push(entry);
          return { remove() { entry.removed = true; } };
        },
      },
    },
  };

  const flushIdle = () => {
    idleQueue.splice(0).forEach((entry) => {
      if (entry.removed) return;
      entry.removed = true;
      entry.cb();
    });
  };
  const activeIdle = () => idleQueue.filter((e) => !e.removed).length;
  return { createdMaps, createdMarkers, createdLayers, clearInstanceListeners, flushIdle, activeIdle };
}

function googleScripts() {
  return [...document.scripts].filter((s) => s.src.includes('maps.googleapis.com'));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  googleScripts().forEach((s) => s.remove());
  delete window.google;
  delete window.gm_authFailure;
  delete window.__explorePakistanMapsReady;
});

async function renderMap(fake, { search = '', strict = false, mapId = '' } = {}) {
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-only-key-never-a-real-credential');
  if (MAP_ID_ENV) vi.stubEnv(MAP_ID_ENV, mapId);
  vi.resetModules();
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', `/map${search}`);
  render(strict ? <StrictMode><App /></StrictMode> : <App />);
  await waitFor(() => expect(document.querySelector('.map-panel__canvas')).toBeTruthy());
  await waitFor(() => expect(fake.createdMaps.length).toBeGreaterThan(0));
  return fake.createdMaps[fake.createdMaps.length - 1];
}

async function renderWithoutGoogle(key) {
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', key);
  vi.resetModules();
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', '/map');
  render(<App />);
}

const markerFor = (fake, d) => fake.createdMarkers.filter((m) => m.opts.title === d.name).at(-1);
const rowFor = (d) => [...document.querySelectorAll('.map-list__item')].find((b) => b.querySelector('.map-list__name').textContent === d.name);
const tilt45 = (map) => map.cameraCalls.filter((c) => c.tilt === 45).length;
const countText = (n) => `${n} ${n === 1 ? 'destination' : 'destinations'}`;
const regionButton = (name) => within(screen.getByRole('group', { name: 'Filter by region' })).getByRole('button', { name });
const toolbar = () => screen.getByRole('group', { name: 'Map controls' });

describe('U4 map: selection, count and focus', () => {
  it('pans to the valid initial focus after the canvas initializes', async () => {
    const fake = installFakeGoogleMaps();
    const target = DESTINATIONS[1];
    const map = await renderMap(fake, { search: `?focus=${target.id}` });
    await waitFor(() => expect(map.panToCalls.at(-1)).toEqual(target.coords));
    expect(screen.getByRole('region', { name: target.name })).toBeTruthy();
    expect(markerFor(fake, target).opts.icon.scale).toBe(11);
  });

  it('clears an out-of-scope selection on region change and does not resurrect it', async () => {
    const fake = installFakeGoogleMaps();
    const d0 = DESTINATIONS[0];
    const other = REGIONS.find((r) => r.id !== d0.region && DESTINATIONS.some((d) => d.region === r.id));
    await renderMap(fake, { search: `?focus=${d0.id}` });
    expect(screen.getByRole('region', { name: d0.name })).toBeTruthy();
    expect(document.querySelector('.map-count').textContent).toBe(countText(DESTINATIONS.length));

    fireEvent.click(regionButton(other.name));
    await waitFor(() => expect(document.querySelector('.map-preview')).toBeNull());
    expect(rowFor(d0)).toBeUndefined();
    expect(fake.createdMarkers.some((m) => m.opts.title === d0.name && m.attached)).toBe(false);
    expect(document.querySelector('.map-count').textContent).toBe(countText(DESTINATIONS.filter((d) => d.region === other.id).length));

    fireEvent.click(regionButton('All'));
    expect(document.querySelector('.map-preview')).toBeNull();
    expect(rowFor(d0).getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('.map-count').textContent).toBe(countText(DESTINATIONS.length));
  });

  it('keeps the selected row and preview when the region still contains it', async () => {
    const fake = installFakeGoogleMaps();
    const d0 = DESTINATIONS[0];
    await renderMap(fake, { search: `?focus=${d0.id}` });
    const region = REGIONS.find((r) => r.id === d0.region);
    fireEvent.click(regionButton(region.name));
    expect(screen.getByRole('region', { name: d0.name })).toBeTruthy();
    expect(rowFor(d0).getAttribute('aria-pressed')).toBe('true');
    expect(fake.createdMarkers.some((m) => m.opts.title === d0.name && m.attached)).toBe(true);
  });

  it('renders an unknown focus with no preview and no panTo', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake, { search: '?focus=not-a-real-destination' });
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    expect(document.querySelector('.map-preview')).toBeNull();
    expect(map.panToCalls).toHaveLength(0);
  });

  it('list selection updates the marker and pan, and moves focus to the Map button', async () => {
    const fake = installFakeGoogleMaps();
    const target = DESTINATIONS[1];
    const map = await renderMap(fake);
    const show = screen.getByRole('group', { name: 'Show' });
    fireEvent.click(within(show).getByRole('button', { name: 'List' }));
    fireEvent.click(rowFor(target));
    expect(markerFor(fake, target).opts.icon.scale).toBe(11);
    expect(map.panToCalls.at(-1)).toEqual(target.coords);
    const mapButton = within(show).getByRole('button', { name: 'Map' });
    expect(document.activeElement).toBe(mapButton);
    expect(mapButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps list selection camera priority over a deferred region fit', async () => {
    const observers = [];
    class FakeResizeObserver {
      constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
      observe(el) { this.targets.push(el); }
      unobserve() {}
      disconnect() { this.targets = []; }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    const canvas = document.querySelector('.map-panel__canvas');
    await waitFor(() => expect(observers.some((o) => o.targets.includes(canvas))).toBe(true));
    const observer = observers.find((o) => o.targets.includes(canvas));
    const size = (w, h) => {
      Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: w });
      Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: h });
    };
    size(390, 600);
    act(() => { observer.cb([]); });
    const fits = map.fitCalls.length;
    expect(fits).toBe(1);
    const region = REGIONS.find((r) => DESTINATIONS.filter((d) => d.region === r.id).length > 1);
    const target = DESTINATIONS.find((d) => d.region === region.id);
    const show = screen.getByRole('group', { name: 'Show' });
    fireEvent.click(within(show).getByRole('button', { name: 'List' }));
    size(0, 0);
    fireEvent.click(regionButton(region.name));
    expect(map.fitCalls).toHaveLength(fits);
    fireEvent.click(rowFor(target));
    expect(within(show).getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true');
    size(390, 600);
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(fits);
    expect(map.panToCalls.at(-1)).toEqual(target.coords);
    expect(markerFor(fake, target).opts.icon.scale).toBe(11);
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(fits);
    expect(map.panToCalls).toHaveLength(1);
  });

  it('closing the preview clears the selection and moves focus to the toolbar', async () => {
    const fake = installFakeGoogleMaps();
    const d0 = DESTINATIONS[0];
    await renderMap(fake, { search: `?focus=${d0.id}` });
    const preview = document.querySelector('.map-preview');
    expect(within(preview).getByText('View').closest('a').getAttribute('href')).toBe(`/destinations/${d0.id}`);
    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(document.querySelector('.map-preview')).toBeNull();
    expect(rowFor(d0).getAttribute('aria-pressed')).toBe('false');
    expect(markerFor(fake, d0).opts.icon.scale).toBe(7);
    expect(document.activeElement).toBe(toolbar().querySelector('button'));
  });
});

describe('U4 map: Layers keyboard and dismissal', () => {
  const checkedRadio = () => screen.getAllByRole('radio').find((r) => r.getAttribute('aria-checked') === 'true');
  const press = (key) => fireEvent.keyDown(document.activeElement, { key });

  it('focuses the checked radio on open and keeps a roving tabindex', async () => {
    const fake = installFakeGoogleMaps();
    await renderMap(fake);
    fireEvent.click(screen.getByText('Layers'));
    const radios = screen.getAllByRole('radio');
    expect(document.activeElement).toBe(radios[0]);
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
    expect(screen.getByRole('dialog', { name: 'Map layers' }).getAttribute('aria-modal')).toBeNull();
  });

  it('arrow keys wrap, Home and End select ends, and Terrain stays in sync', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    fireEvent.click(screen.getByText('Layers'));
    const quickTerrain = () => toolbar().querySelector('button[aria-pressed]');

    press('ArrowRight');
    expect(map.mapTypeId).toBe('satellite');
    expect(document.activeElement).toBe(checkedRadio());
    press('ArrowDown');
    expect(map.mapTypeId).toBe('hybrid');
    press('ArrowUp');
    expect(map.mapTypeId).toBe('satellite');
    press('Home');
    expect(map.mapTypeId).toBe('roadmap');
    press('ArrowLeft');
    expect(map.mapTypeId).toBe('terrain');
    expect(quickTerrain().getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(checkedRadio());
    press('ArrowRight');
    expect(map.mapTypeId).toBe('roadmap');
    press('End');
    expect(map.mapTypeId).toBe('terrain');
    expect(screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1', '0']);
  });

  it('Escape closes the panel and restores focus to the trigger', async () => {
    const fake = installFakeGoogleMaps();
    await renderMap(fake);
    const trigger = screen.getByText('Layers').closest('button');
    fireEvent.click(trigger);
    press('Escape');
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on an outside mousedown and when focus leaves to an outside element, but not within', async () => {
    const fake = installFakeGoogleMaps();
    await renderMap(fake);
    fireEvent.click(screen.getByText('Layers'));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeNull();

    fireEvent.click(screen.getByText('Layers'));
    const radios = screen.getAllByRole('radio');
    fireEvent.focusOut(radios[0], { relatedTarget: radios[1] });
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeTruthy();
    fireEvent.focusOut(radios[0], { relatedTarget: screen.getByText('Fit all').closest('button') });
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeNull();
  });

  it('removes its document listeners on unmount', async () => {
    const fake = installFakeGoogleMaps();
    await renderMap(fake);
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    fireEvent.click(screen.getByText('Layers'));
    const handlers = added.mock.calls.filter(([type]) => type === 'mousedown' || type === 'keydown');
    expect(handlers.map(([type]) => type).sort()).toEqual(['keydown', 'mousedown']);
    cleanup();
    handlers.forEach(([type, handler]) => {
      expect(removed.mock.calls.some(([t, h]) => t === type && h === handler)).toBe(true);
    });
  });
});

describe('U4 map: rendering transitions and styles', () => {
  it('hides 3D while uninitialized, then follows vector, raster and vector with 3D intent', async () => {
    const fake = installFakeGoogleMaps({ renderingType: 'UNINITIALIZED' });
    const map = await renderMap(fake);
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    expect(screen.queryByText('3D')).toBeNull();
    expect(screen.queryByText('Reset view')).toBeNull();
    expect(map.optionCalls).toHaveLength(0);

    act(() => { map.setRendering('VECTOR'); });
    expect(screen.getByText('3D')).toBeTruthy();
    expect(map.opts.styles == null).toBe(true);
    fireEvent.click(screen.getByText('3D'));
    expect(map.tilt).toBe(45);
    expect(tilt45(map)).toBe(1);

    act(() => { map.setRendering('RASTER'); });
    expect(screen.queryByText('2D')).toBeNull();
    expect(screen.queryByText('3D')).toBeNull();
    expect(screen.queryByText('Reset view')).toBeNull();
    expect(screen.getByText('Terrain')).toBeTruthy();
    expect(screen.getByText('Fit all')).toBeTruthy();
    expect(map.opts.styles.length).toBeGreaterThan(0);
    expect(map.tilt).toBe(0);

    act(() => { map.setRendering('VECTOR'); });
    expect(map.tilt).toBe(45);
    expect(map.heading).toBe(0);
    expect(map.opts.styles).toBeNull();
    expect(tilt45(map)).toBe(2);
  });

  it('does not restore a tilt after raster then vector without 3D intent', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    act(() => { map.setRendering('RASTER'); });
    act(() => { map.setRendering('VECTOR'); });
    expect(tilt45(map)).toBe(0);
    expect(map.tilt).toBe(0);

    fireEvent.click(screen.getByText('3D'));
    fireEvent.click(screen.getByText('2D'));
    const before = tilt45(map);
    act(() => { map.setRendering('RASTER'); });
    act(() => { map.setRendering('VECTOR'); });
    expect(tilt45(map)).toBe(before);
    expect(map.tilt).toBe(0);
  });

  it('reset keeps the current mode', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    await waitFor(() => expect(screen.getByText('Reset view')).toBeTruthy());
    fireEvent.click(screen.getByText('Reset view'));
    expect(map.cameraCalls.at(-1)).toEqual({ tilt: 0, heading: 0 });
    fireEvent.click(screen.getByText('3D'));
    fireEvent.click(screen.getByText('Reset view'));
    expect(map.cameraCalls.at(-1)).toEqual({ tilt: 45, heading: 0 });
    expect(screen.getByText('2D')).toBeTruthy();
  });

  it('constructs the map without legacy styles or a Map ID when none is configured', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    expect(map.initialOpts).toMatchObject({ center: { lat: 30.4, lng: 69.3 }, zoom: 5, mapTypeId: 'roadmap', renderingType: 'VECTOR' });
    expect('styles' in map.initialOpts).toBe(false);
    expect('mapId' in map.initialOpts).toBe(false);
  });

  it('never assigns legacy styles when a Map ID is configured', async () => {
    expect(MAP_ID_ENV).toBeTruthy();
    const fake = installFakeGoogleMaps({ renderingType: 'RASTER' });
    const map = await renderMap(fake, { mapId: 'test-map-id' });
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    expect(map.initialOpts.mapId).toBe('test-map-id');
    expect('styles' in map.initialOpts).toBe(false);
    act(() => { map.setRendering('VECTOR'); });
    act(() => { map.setRendering('RASTER'); });
    expect(map.optionCalls.some((o) => 'styles' in o)).toBe(false);
  });
});

describe('U4 map: stale idle cancellation', () => {
  async function setup3D(fake) {
    const map = await renderMap(fake);
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    fireEvent.click(screen.getByText('3D'));
    return map;
  }

  it('restores 3D after a fit once idle fires', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    fireEvent.click(screen.getByText('Fit all'));
    expect(map.tilt).toBe(0);
    expect(fake.activeIdle()).toBe(1);
    fake.flushIdle();
    expect(map.tilt).toBe(45);
  });

  it('restores vector tilt after a retained selection and region fit', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    const region = REGIONS.find((r) => DESTINATIONS.filter((d) => d.region === r.id).length > 1);
    const target = DESTINATIONS.find((d) => d.region === region.id);
    fireEvent.click(rowFor(target));
    fireEvent.click(regionButton(region.name));
    expect(map.panToCalls.at(-1)).toEqual(target.coords);
    expect(map.tilt).toBe(0);
    fake.flushIdle();
    expect(map.tilt).toBe(45);
    expect(screen.getByText('2D')).toBeTruthy();
    expect(markerFor(fake, target).opts.icon.scale).toBe(11);
  });

  it('preserves in-flight tilt restore when hidden filter fit is replaced by selection', async () => {
    const observers = [];
    class FakeResizeObserver {
      constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
      observe(el) { this.targets.push(el); }
      unobserve() {}
      disconnect() { this.targets = []; }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    const canvas = document.querySelector('.map-panel__canvas');
    await waitFor(() => expect(observers.some((o) => o.targets.includes(canvas))).toBe(true));
    const observer = observers.find((o) => o.targets.includes(canvas));
    const size = (w, h) => {
      Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: w });
      Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: h });
    };
    size(390, 600);
    act(() => { observer.cb([]); });
    fake.flushIdle();
    fireEvent.click(screen.getByText('Fit all'));
    expect(map.tilt).toBe(0);
    const fits = map.fitCalls.length;
    const region = REGIONS.find((r) => DESTINATIONS.filter((d) => d.region === r.id).length > 1);
    const target = DESTINATIONS.find((d) => d.region === region.id);
    const show = screen.getByRole('group', { name: 'Show' });
    fireEvent.click(within(show).getByRole('button', { name: 'List' }));
    size(0, 0);
    fireEvent.click(regionButton(region.name));
    fireEvent.click(rowFor(target));
    size(390, 600);
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(fits);
    expect(map.panToCalls.at(-1)).toEqual(target.coords);
    fake.flushIdle();
    expect(map.tilt).toBe(45);
    expect(screen.getByText('2D')).toBeTruthy();
  });

  it('a fit followed by 2D never applies a stale tilt', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    fireEvent.click(screen.getByText('Fit all'));
    fireEvent.click(screen.getByText('2D'));
    const calls = map.cameraCalls.length;
    fake.flushIdle();
    expect(map.cameraCalls).toHaveLength(calls);
    expect(map.tilt).toBe(0);
  });

  it('a fit followed by raster never applies a stale tilt', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    fireEvent.click(screen.getByText('Fit all'));
    act(() => { map.setRendering('RASTER'); });
    const before = tilt45(map);
    expect(fake.activeIdle()).toBe(0);
    fake.flushIdle();
    expect(tilt45(map)).toBe(before);
    expect(map.tilt).toBe(0);
  });

  it('a fit followed by unmount makes no late camera call', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    fireEvent.click(screen.getByText('Fit all'));
    cleanup();
    const calls = map.cameraCalls.length;
    fake.flushIdle();
    expect(map.cameraCalls).toHaveLength(calls);
  });

  it('a newer fit supersedes the earlier pending restore', async () => {
    const fake = installFakeGoogleMaps({ deferIdle: true });
    const map = await setup3D(fake);
    const before = tilt45(map);
    fireEvent.click(screen.getByText('Fit all'));
    fireEvent.click(screen.getByText('Fit all'));
    expect(fake.activeIdle()).toBe(1);
    fake.flushIdle();
    expect(tilt45(map)).toBe(before + 1);
    expect(map.tilt).toBe(45);
  });
});

describe('U4 map: lifecycle', () => {
  it('keeps a working rendering listener and a single map under Strict Mode replay', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake, { strict: true });
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    expect(fake.createdMaps).toHaveLength(1);
    expect(map._listeners.renderingtype_changed.size).toBe(1);
    expect(fake.createdMarkers.filter((m) => m.attached)).toHaveLength(DESTINATIONS.length);
    act(() => { map.setRendering('RASTER'); });
    expect(screen.queryByText('3D')).toBeNull();
    act(() => { map.setRendering('VECTOR'); });
    expect(screen.getByText('3D')).toBeTruthy();
  });

  it('a route remount creates a fresh working map and releases the old one', async () => {
    const fake = installFakeGoogleMaps();
    const first = await renderMap(fake);
    cleanup();
    expect(fake.clearInstanceListeners).toHaveBeenCalledWith(first);
    expect(Object.keys(first._listeners)).toHaveLength(0);
    expect(fake.createdMarkers.every((m) => !m.attached)).toBe(true);

    const second = await renderMap(fake);
    expect(fake.createdMaps).toHaveLength(2);
    expect(second).not.toBe(first);
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    act(() => { second.setRendering('RASTER'); });
    expect(screen.queryByText('3D')).toBeNull();
  });

  it('unrelated toggles neither rebuild markers nor refit bounds', async () => {
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    const markers = fake.createdMarkers.length;
    const fits = map.fitCalls.length;
    expect(fits).toBe(1);
    expect(map.fitCalls[0].padding).toBe(48);
    expect(map.fitCalls[0].bounds.points).toHaveLength(DESTINATIONS.length);

    fireEvent.click(screen.getByText('3D'));
    fireEvent.click(screen.getByText('2D'));
    fireEvent.click(screen.getByText('Layers'));
    fireEvent.click(screen.getByRole('switch', { name: 'Traffic' }));
    fireEvent.click(screen.getByRole('radio', { name: /Satellite/ }));
    expect(fake.createdMarkers).toHaveLength(markers);
    expect(map.fitCalls).toHaveLength(fits);
  });

  it('defers a fit while the map has no size and runs it exactly once when it becomes visible', async () => {
    const observers = [];
    class FakeResizeObserver {
      constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
      observe(el) { this.targets.push(el); }
      unobserve() {}
      disconnect() { this.targets = []; }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    // Model a document with real viewport layout, but a collapsed map canvas.
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1024);
    const fake = installFakeGoogleMaps();
    const map = await renderMap(fake);
    const canvas = document.querySelector('.map-panel__canvas');
    await waitFor(() => expect(observers.some((o) => o.targets.includes(canvas))).toBe(true));
    const observer = observers.find((o) => o.targets.includes(canvas));
    expect(map.fitCalls).toHaveLength(0);

    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 800 });
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(0); // an empty height is still unfit for fitBounds
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 600 });
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(1);
    expect(map.fitCalls[0].padding).toBe(48);
    act(() => { observer.cb([]); });
    expect(map.fitCalls).toHaveLength(1);
  });
});

describe('U4 map: fallback states', () => {
  const expectUsableFallback = async () => {
    expect(await screen.findByText(/interactive map isn.t available/)).toBeTruthy();
    expect(screen.queryByText('3D')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Map controls' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Details' })).toHaveLength(DESTINATIONS.length);
    const fallback = screen.getByRole('region', { name: /Map unavailable/ });
    const directions = within(fallback).getAllByRole('link', { name: /^Directions\s*\(opens in a new tab\)$/ });
    expect(directions).toHaveLength(DESTINATIONS.length);
    directions.forEach((a) => {
      expect(a.getAttribute('href')).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);
      expect(a.getAttribute('target')).toBe('_blank');
    });
  };

  it('inserts no Google script and keeps destinations usable when the key is missing', async () => {
    await renderWithoutGoogle('');
    await expectUsableFallback();
    expect(googleScripts()).toHaveLength(0);
  });

  it('shows the failure fallback after a script error', async () => {
    await renderWithoutGoogle('test-only-key-never-a-real-credential');
    await waitFor(() => expect(googleScripts()).toHaveLength(1));
    expect(screen.getByText('Loading the map', { exact: false })).toBeTruthy();
    act(() => { googleScripts()[0].onerror(new Event('error')); });
    await expectUsableFallback();
  });

  it('shows the failure fallback when the loader reports an authentication failure', async () => {
    await renderWithoutGoogle('test-only-key-never-a-real-credential');
    await waitFor(() => expect(typeof window.gm_authFailure).toBe('function'));
    act(() => { window.gm_authFailure(); });
    await expectUsableFallback();
  });
});
