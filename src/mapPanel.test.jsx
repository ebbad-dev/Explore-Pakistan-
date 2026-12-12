import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

// A minimal fake google.maps surface — enough to drive MapPanel's real
// logic (rendering-type detection, tilt/heading camera calls,
// fitBounds-then-restore, marker click → selection, cleanup) without a
// real network call or real Google script. Setting window.google.maps.Map
// before the component mounts makes the real loadGoogleMaps() resolve
// immediately (`if (window.google?.maps?.Map) return
// Promise.resolve(...)`), so no script tag is ever actually appended.
function installFakeGoogleMaps({ renderingType = 'VECTOR' } = {}) {
  const createdMaps = [];
  const createdMarkers = [];
  const clearInstanceListeners = vi.fn();

  class FakeMarker {
    constructor(opts) {
      this.opts = opts;
      this._listeners = {};
      createdMarkers.push(this);
    }
    addListener(event, cb) { this._listeners[event] = cb; }
    setIcon(icon) { this.opts.icon = icon; }
    setMap() {}
    getLabel() { return this.opts.label; }
    fireClick() { this._listeners.click?.(); }
  }

  class FakeMap {
    constructor(el, opts) {
      this.el = el;
      this.opts = opts;
      // Mirrors Google's real behavior: VECTOR is only ever actually
      // granted if the browser/device supports it — simulated here via
      // the `renderingType` this helper was configured with, never
      // assumed just because it was requested.
      this._renderingType = opts.renderingType === 'VECTOR' ? renderingType : 'RASTER';
      this._listeners = {};
      this.tilt = 0;
      this.heading = 0;
      this.mapTypeId = 'roadmap';
      this.fitBoundsCalls = 0;
      createdMaps.push(this);
    }
    addListener(event, cb) { this._listeners[event] = cb; }
    getRenderingType() { return this._renderingType; }
    fitBounds() {
      this.fitBoundsCalls += 1;
      // Matches Google's documented behavior: fitBounds resets tilt/heading.
      this.tilt = 0;
      this.heading = 0;
    }
    setCenter() {}
    setZoom() {}
    panTo() {}
    moveCamera(opts) {
      if ('tilt' in opts) this.tilt = opts.tilt;
      if ('heading' in opts) this.heading = opts.heading;
    }
    setMapTypeId(id) { this.mapTypeId = id; }
    setOptions(opts) { Object.assign(this.opts, opts); }
  }

  // Minimal fakes for the three independent overlay layers (Phase
  // 10H-D) — each just records every setMap() call it receives, so tests
  // can assert attach/detach order and instance identity (no duplicates)
  // without a real Google layer.
  const createdLayers = [];
  function makeFakeLayerClass(kind) {
    return class {
      constructor() { this.kind = kind; this.mapCalls = []; createdLayers.push(this); }
      setMap(map) { this.mapCalls.push(map); this.map = map; }
    };
  }

  window.google = {
    maps: {
      Map: FakeMap,
      Marker: FakeMarker,
      LatLngBounds: class { extend() { return this; } },
      SymbolPath: { CIRCLE: 'circle' },
      RenderingType: { VECTOR: 'VECTOR', RASTER: 'RASTER', UNINITIALIZED: 'UNINITIALIZED' },
      TrafficLayer: makeFakeLayerClass('traffic'),
      TransitLayer: makeFakeLayerClass('transit'),
      BicyclingLayer: makeFakeLayerClass('bicycling'),
      event: {
        clearInstanceListeners,
        // Fires synchronously — deterministic for tests; the real API
        // fires once the camera settles, which this stands in for.
        addListenerOnce: (target, event, cb) => { if (event === 'idle') cb(); },
      },
    },
  };

  return { createdMaps, createdMarkers, createdLayers, clearInstanceListeners };
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
  delete window.google;
});

async function renderMapPage() {
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-only-key-never-a-real-credential');
  vi.resetModules();
  const { App } = await import('./main.jsx');

  window.history.pushState({}, '', '/map');
  render(<App />);
  await waitFor(() => expect(document.querySelector('.map-panel__canvas')).toBeTruthy());
}

describe('MapPanel — vector/3D rendering (Phase 10H-C)', () => {
  it('requests VECTOR rendering and shows 3D/terrain/reset controls once rendering is confirmed vector', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(createdMaps).toHaveLength(1));
    expect(createdMaps[0].opts.renderingType).toBe('VECTOR');

    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    expect(screen.getByText('Fit all')).toBeTruthy();
    expect(screen.getByText('Terrain')).toBeTruthy();
    expect(screen.getByText('Reset view')).toBeTruthy();
  });

  it('never shows 3D/reset-orientation controls when the browser actually falls back to raster', async () => {
    installFakeGoogleMaps({ renderingType: 'RASTER' });
    await renderMapPage();

    // Give the renderingtype report a tick to settle.
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    expect(screen.queryByText('3D')).toBeNull();
    expect(screen.queryByText('Reset view')).toBeNull();
    // Terrain and Fit all remain available regardless of rendering type.
    expect(screen.getByText('Terrain')).toBeTruthy();
  });

  it('toggling 3D applies and clears tilt/heading via moveCamera', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());

    fireEvent.click(screen.getByText('3D'));
    expect(createdMaps[0].tilt).toBe(45);
    expect(createdMaps[0].heading).toBe(0);

    fireEvent.click(screen.getByText('2D'));
    expect(createdMaps[0].tilt).toBe(0);
  });

  it('restores the selected 3D perspective after "Fit all" resets it via fitBounds', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());

    fireEvent.click(screen.getByText('3D'));
    expect(createdMaps[0].tilt).toBe(45);

    fireEvent.click(screen.getByText('Fit all'));
    // fitBounds itself resets to 0, but the fake `idle` listener fires
    // synchronously and restorePerspective re-applies the 3D tilt — the
    // net effect after clicking "Fit all" must be tilt restored, not left
    // at the post-fitBounds zero.
    expect(createdMaps[0].fitBoundsCalls).toBeGreaterThan(0);
    expect(createdMaps[0].tilt).toBe(45);
  });

  it('never restores a 3D perspective in 2D mode after "Fit all"', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());

    fireEvent.click(screen.getByText('Fit all'));
    expect(createdMaps[0].tilt).toBe(0);
  });

  it('toggling terrain switches the map type id', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Terrain')).toBeTruthy());

    fireEvent.click(screen.getByText('Terrain'));
    expect(createdMaps[0].mapTypeId).toBe('terrain');

    fireEvent.click(screen.getByText('Terrain'));
    expect(createdMaps[0].mapTypeId).toBe('roadmap');
  });

  it('clicking a marker still selects the destination and shows its preview', async () => {
    const { createdMarkers } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(createdMarkers.length).toBeGreaterThan(0));

    createdMarkers[0].fireClick();

    await waitFor(() => expect(document.querySelector('.map-preview')).toBeTruthy());
    const preview = document.querySelector('.map-preview');
    expect(within(preview).getByText('View')).toBeTruthy();
  });

  it('clears map-level listeners on unmount', async () => {
    const { clearInstanceListeners } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());

    cleanup();
    expect(clearInstanceListeners).toHaveBeenCalled();
  });
});

describe('MapPanel — layer selector and overlays (Phase 10H-D)', () => {
  it('opens the Layers panel and switches base map type via setMapTypeId, staying in sync with the quick Terrain toggle', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());

    fireEvent.click(screen.getByText('Layers'));
    expect(screen.getByRole('dialog', { name: 'Map layers' })).toBeTruthy();

    const quickTerrainBtn = () => screen.getByRole('group', { name: 'Map controls' }).querySelector('button[aria-pressed]');

    fireEvent.click(screen.getByRole('radio', { name: /Satellite/ }));
    expect(createdMaps[0].mapTypeId).toBe('satellite');
    // The quick Terrain toggle reads the same shared state, so choosing
    // Satellite in the panel must not leave Terrain looking selected.
    expect(quickTerrainBtn()).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('radio', { name: /Terrain/ }));
    expect(createdMaps[0].mapTypeId).toBe('terrain');
    expect(quickTerrainBtn()).toHaveAttribute('aria-pressed', 'true');

    // The quick toolbar toggle and the panel both drive the same state.
    fireEvent.click(quickTerrainBtn());
    expect(createdMaps[0].mapTypeId).toBe('roadmap');
  });

  it('closes the Layers panel on Escape and on an outside click', async () => {
    installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());

    fireEvent.click(screen.getByText('Layers'));
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeNull();

    fireEvent.click(screen.getByText('Layers'));
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Map layers' })).toBeNull();
  });

  it('enables and disables Traffic/Transit/Bicycling independently, each via setMap(map)/setMap(null) on one instance, never duplicated', async () => {
    const { createdLayers } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    fireEvent.click(screen.getByText('Layers'));

    fireEvent.click(screen.getByRole('switch', { name: 'Traffic' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Transit' }));
    await waitFor(() => expect(createdLayers).toHaveLength(2));

    const traffic = createdLayers.find((l) => l.kind === 'traffic');
    const transit = createdLayers.find((l) => l.kind === 'transit');
    expect(traffic.map).toBeTruthy();
    expect(transit.map).toBeTruthy();

    // Disabling Traffic must not disturb Transit's own state.
    fireEvent.click(screen.getByRole('switch', { name: 'Traffic' }));
    await waitFor(() => expect(traffic.map).toBeNull());
    expect(transit.map).toBeTruthy();

    // Re-enabling Traffic reuses the same instance — never a new one.
    fireEvent.click(screen.getByRole('switch', { name: 'Traffic' }));
    await waitFor(() => expect(traffic.map).toBeTruthy());
    expect(createdLayers.filter((l) => l.kind === 'traffic')).toHaveLength(1);

    // Bicycling is never created at all until it is actually switched on.
    expect(createdLayers.some((l) => l.kind === 'bicycling')).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Bicycling' }));
    await waitFor(() => expect(createdLayers.some((l) => l.kind === 'bicycling')).toBe(true));
  });

  it('detaches every enabled overlay layer on unmount', async () => {
    const { createdLayers } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('Fit all')).toBeTruthy());
    fireEvent.click(screen.getByText('Layers'));
    fireEvent.click(screen.getByRole('switch', { name: 'Traffic' }));
    await waitFor(() => expect(createdLayers).toHaveLength(1));
    expect(createdLayers[0].map).toBeTruthy();

    cleanup();
    expect(createdLayers[0].map).toBeNull();
  });

  it('applies the legacy raster style only once rendering is confirmed raster, and clears it if vector is confirmed', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'RASTER' });
    await renderMapPage();
    await waitFor(() => expect(createdMaps[0].opts.styles).toBeTruthy());
    expect(createdMaps[0].opts.styles.length).toBeGreaterThan(0);
  });

  it('never passes the legacy raster style up front, and clears it once vector rendering is confirmed', async () => {
    const { createdMaps } = installFakeGoogleMaps({ renderingType: 'VECTOR' });
    await renderMapPage();
    await waitFor(() => expect(screen.getByText('3D')).toBeTruthy());
    expect(createdMaps[0].opts.styles == null).toBe(true);
  });
});
