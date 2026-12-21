// src/components/AtlasPreview.test.jsx (new file; no existing tests are edited)
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AtlasPreview from './components/AtlasPreview.jsx';

const mocks = vi.hoisted(() => ({ mountTerrain: vi.fn(), factoryRuns: 0 }));

// The renderer is mocked: no three.js evaluation and no WebGL in the component tests.
vi.mock('./components/atlasTerrain.js', () => {
  mocks.factoryRuns += 1;
  return { mountTerrain: (...args) => mocks.mountTerrain(...args) };
});

const HUNZA = { id: 'hunza', name: 'Hunza Valley' };
const OTHER = { id: 'skardu', name: 'Skardu' };
const ATTRIBUTION = 'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.';
const DISCLAIMER = 'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30';
const LICENCE = 'https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf';

const STATS = {
  minElevation: 1847,
  maxElevation: 7578,
  verticalExaggeration: 1,
  vertexCount: 36864,
  triangleCount: 72962,
  footprint: { widthM: 38520, depthM: 33359 },
  peak: { elevation: 7578, lat: 36.4, lon: 74.5 },
  low: { elevation: 1847, lat: 36.2, lon: 74.8 },
  locator: { lat: 36.3236, lon: 74.6633, elevation: 2500 },
};

function makeHandle() {
  return {
    stats: STATS,
    rotateLeft: vi.fn(),
    rotateRight: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    reset: vi.fn(),
    refresh: vi.fn(),
    dispose: vi.fn(),
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function installMatchMedia(initialReduce = false) {
  const listeners = new Set();
  const mql = {
    matches: initialReduce,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (type, fn) => listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
  };
  window.matchMedia = vi.fn(() => mql);
  return {
    set(value) {
      mql.matches = value;
      [...listeners].forEach((fn) => fn({ matches: value }));
    },
  };
}

function installConnection(saveData) {
  const listeners = new Set();
  const connection = {
    saveData,
    addEventListener: (type, fn) => listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
  };
  Object.defineProperty(window.navigator, 'connection', { value: connection, configurable: true });
  return {
    set(value) {
      connection.saveData = value;
      [...listeners].forEach((fn) => fn());
    },
  };
}

const exploreButton = () => screen.getByRole('button', { name: 'Explore in 3D' });
const posterOf = (container) => container.querySelector('img.atlas-preview__poster');

async function activate() {
  await act(async () => {
    fireEvent.click(exploreButton());
  });
}

async function activateReady(handle) {
  mocks.mountTerrain.mockResolvedValue(handle);
  await activate();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(false));
  return mocks.mountTerrain.mock.calls.at(-1)[0];
}

beforeEach(() => {
  vi.stubEnv('VITE_FLAG_TERRAIN', 'true');
  mocks.mountTerrain.mockReset();
  mocks.factoryRuns = 0;
  vi.resetModules();
  installMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.matchMedia;
  delete window.navigator.connection;
});

describe('AtlasPreview gating and poster', () => {
  it('renders nothing for other destinations or when the flag is not true', () => {
    const { container, rerender } = render(<AtlasPreview destination={OTHER} />);
    expect(container.firstChild).toBeNull();
    rerender(<AtlasPreview destination={HUNZA} />);
    expect(container.querySelector('.atlas-preview')).toBeTruthy();
    vi.stubEnv('VITE_FLAG_TERRAIN', 'false');
    rerender(<AtlasPreview destination={HUNZA} />);
    expect(container.firstChild).toBeNull();
    rerender(<AtlasPreview destination={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('shows a lazy local poster with alt text, attribution, disclaimer and licence before any opt-in', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const poster = posterOf(container);
    expect(poster.getAttribute('loading')).toBe('lazy');
    expect(poster.getAttribute('decoding')).toBe('async');
    expect(poster.getAttribute('src').endsWith('/terrain/hunza/hunza-terrain-poster.webp')).toBe(true);
    expect(poster.getAttribute('alt').length).toBeGreaterThan(20);
    expect(Number(poster.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(poster.getAttribute('height'))).toBeGreaterThan(0);
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
    expect(container.textContent.includes(DISCLAIMER)).toBe(true);
    expect(container.textContent.includes('about 200 m')).toBe(true);
    const link = screen.getByRole('link', { name: /licence/i });
    expect(link.getAttribute('href')).toBe(LICENCE);
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.mountTerrain).not.toHaveBeenCalled();
    expect(mocks.factoryRuns).toBe(0);
  });

  it('respects absolute and relative BASE_URL values without inheriting the SPA route', () => {
    const originalPath = window.location.pathname;
    vi.stubEnv('BASE_URL', '/atlas/');
    const first = render(<AtlasPreview destination={HUNZA} />);
    expect(posterOf(first.container).getAttribute('src')).toBe('/atlas/terrain/hunza/hunza-terrain-poster.webp');
    first.unmount();
    vi.stubEnv('BASE_URL', 'https://cdn.example.test/');
    const second = render(<AtlasPreview destination={HUNZA} />);
    expect(posterOf(second.container).getAttribute('src')).toBe('/terrain/hunza/hunza-terrain-poster.webp');
    second.unmount();
    vi.stubEnv('BASE_URL', './');
    window.history.replaceState({}, '', '/destinations/hunza');
    const third = render(<AtlasPreview destination={HUNZA} />);
    expect(posterOf(third.container).getAttribute('src')).toBe('/terrain/hunza/hunza-terrain-poster.webp');
    window.history.replaceState({}, '', originalPath);
  });

  it('does not statically import three or the renderer and never calls fetch itself', () => {
    const source = readFileSync(join(process.cwd(), 'src', 'components', 'AtlasPreview.jsx'), 'utf8');
    const imports = source.split(String.fromCharCode(10)).filter((line) => line.startsWith('import '));
    expect(imports.every((line) => !line.includes('three') && !line.includes('atlasTerrain'))).toBe(true);
    expect(source.includes("import('./atlasTerrain.js')")).toBe(true);
    expect(source.includes('fetch(')).toBe(false);
  });
});

describe('AtlasPreview opt-in, controls and cleanup', () => {
  it('loads the renderer only after activation and wires every DOM control', async () => {
    const handle = makeHandle();
    render(<AtlasPreview destination={HUNZA} />);
    expect(mocks.factoryRuns).toBe(0);
    const opts = await activateReady(handle);
    expect(mocks.factoryRuns).toBe(1);
    expect(mocks.mountTerrain).toHaveBeenCalledTimes(1);
    expect(opts.container instanceof HTMLElement).toBe(true);
    expect(opts.signal.aborted).toBe(false);
    expect(opts.baseUrl).toBe(import.meta.env.BASE_URL);
    expect(opts.locator).toEqual({ lat: 36.3236, lon: 74.6633 });
    fireEvent.click(screen.getByRole('button', { name: 'Rotate left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rotate right' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    expect(handle.rotateLeft).toHaveBeenCalledTimes(1);
    expect(handle.rotateRight).toHaveBeenCalledTimes(1);
    expect(handle.zoomIn).toHaveBeenCalledTimes(1);
    expect(handle.zoomOut).toHaveBeenCalledTimes(1);
    expect(handle.reset).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/3D terrain ready/).textContent.length).toBeGreaterThan(0);
    expect(screen.getByText(/72,962 triangles/)).toBeTruthy();
  });

  it('exposes focused viewer and polite camera feedback without hiding it from assistive technology', async () => {
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(makeHandle());
    expect(document.activeElement).toBe(container.querySelector('.atlas-preview__frame'));
    act(() => opts.onView({ heading: 45, distance: 25000 }));
    const readout = container.querySelector('.atlas-preview__readout');
    expect(readout.getAttribute('role')).toBe('status');
    expect(readout.getAttribute('aria-live')).toBe('polite');
    expect(readout.hasAttribute('aria-hidden')).toBe(false);
    expect(readout.textContent).toMatch(/Heading 45.*NE.*25.0 km/);
  });

  it('closes back to the poster, disposes the handle, aborts the signal and keeps the attribution', async () => {
    const handle = makeHandle();
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(handle);
    fireEvent.click(screen.getByRole('button', { name: 'Close 3D view' }));
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(opts.signal.aborted).toBe(true);
    expect(screen.queryByRole('group', { name: '3D terrain view controls' })).toBeNull();
    expect(posterOf(container).hidden).toBe(false);
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
    expect(exploreButton()).toBeTruthy();
  });

  it('keeps the DOM locator and projected pins in step with the renderer', async () => {
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(makeHandle());
    act(() => {
      opts.onProject([{ id: 'locator', x: 12, y: 34, visible: true, occluded: false }]);
    });
    const pin = container.querySelector('.atlas-preview__pin--locator');
    expect(pin.dataset.visible).toBe('true');
    expect(pin.dataset.occluded).toBe('false');
    const hotspot = screen.getByRole('button', { name: /Hunza locator/ });
    expect(hotspot.getAttribute('aria-label').includes('36.3236')).toBe(true);
    expect(hotspot.getAttribute('aria-label').includes('74.6633')).toBe(true);
    expect(hotspot.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(hotspot);
    expect(hotspot.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.atlas-preview__pin-label').textContent.includes('36.3236')).toBe(true);
  });

  it('falls back to the poster with a message and a retry when mounting fails', async () => {
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    mocks.mountTerrain.mockRejectedValueOnce(new Error('invalid elevation data'));
    await activate();
    await waitFor(() => expect(screen.getByText(/could not be loaded/)).toBeTruthy());
    expect(posterOf(container).hidden).toBe(false);
    expect(posterOf(container).getAttribute('alt').length).toBeGreaterThan(20);
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
    expect(container.textContent.includes(DISCLAIMER)).toBe(true);
    expect(screen.getByRole('link', { name: /licence/i }).getAttribute('href')).toBe(LICENCE);
    expect(screen.queryByRole('group', { name: '3D terrain view controls' })).toBeNull();
    const handle = makeHandle();
    mocks.mountTerrain.mockResolvedValueOnce(handle);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try 3D view again' }));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(false));
  });

  it('shows the poster during context loss, recovers on restore and fails to poster when restore times out', async () => {
    const handle = makeHandle();
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(handle);
    expect(posterOf(container).hidden).toBe(true);
    act(() => {
      opts.onContextLost();
    });
    expect(screen.getByText(/graphics context was lost/)).toBeTruthy();
    expect(opts.container.getAttribute('data-ready')).toBe('false');
    expect(opts.container.getAttribute('aria-hidden')).toBe('true');
    expect(posterOf(container).hidden).toBe(false);
    expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(true);
    act(() => {
      opts.onContextRestored();
    });
    expect(opts.container.getAttribute('data-ready')).toBe('true');
    expect(opts.container.getAttribute('aria-hidden')).toBe('false');
    expect(posterOf(container).hidden).toBe(true);
    expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(false);
    act(() => {
      opts.onContextLost();
    });
    act(() => {
      opts.onError(new Error('context-lost'));
    });
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(posterOf(container).hidden).toBe(false);
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
  });

  it('aborts and disposes when unmounted while loading, even if the mount resolves later', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pending = deferred();
    const handle = makeHandle();
    mocks.mountTerrain.mockImplementation(() => pending.promise);
    const view = render(<AtlasPreview destination={HUNZA} />);
    await activate();
    await waitFor(() => expect(mocks.mountTerrain).toHaveBeenCalledTimes(1));
    const opts = mocks.mountTerrain.mock.calls[0][0];
    view.unmount();
    expect(opts.signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve(handle);
    });
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('disposes a ready viewer exactly once on unmount', async () => {
    const handle = makeHandle();
    const view = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(handle);
    view.unmount();
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(opts.signal.aborted).toBe(true);
  });

  it('ignores a stale mount after close and reopen', async () => {
    const first = deferred();
    const second = deferred();
    const staleHandle = makeHandle();
    const liveHandle = makeHandle();
    mocks.mountTerrain.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    render(<AtlasPreview destination={HUNZA} />);
    await activate();
    await waitFor(() => expect(mocks.mountTerrain).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Close 3D view' }));
    await activate();
    await waitFor(() => expect(mocks.mountTerrain).toHaveBeenCalledTimes(2));
    await act(async () => {
      first.resolve(staleHandle);
    });
    expect(staleHandle.dispose).toHaveBeenCalledTimes(1);
    await act(async () => {
      second.resolve(liveHandle);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(false));
    expect(liveHandle.dispose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(liveHandle.zoomIn).toHaveBeenCalledTimes(1);
    expect(staleHandle.zoomIn).not.toHaveBeenCalled();
  });

  it('disposes every handle created under StrictMode when unmounted', async () => {
    const handles = [];
    mocks.mountTerrain.mockImplementation(async () => {
      const handle = makeHandle();
      handles.push(handle);
      return handle;
    });
    const view = render(
      <StrictMode>
        <AtlasPreview destination={HUNZA} />
      </StrictMode>,
    );
    await activate();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rotate left' }).disabled).toBe(false));
    view.unmount();
    expect(handles.length).toBeGreaterThan(0);
    handles.forEach((handle) => expect(handle.dispose).toHaveBeenCalled());
  });
});

describe('AtlasPreview reduced motion and save-data', () => {
  it('keeps the poster only under prefers-reduced-motion', () => {
    installMatchMedia(true);
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    expect(screen.queryByRole('button', { name: 'Explore in 3D' })).toBeNull();
    expect(screen.getByText(/reduced motion or data saving/)).toBeTruthy();
    expect(posterOf(container).getAttribute('alt').length).toBeGreaterThan(20);
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
    expect(container.textContent.includes(DISCLAIMER)).toBe(true);
    expect(screen.getByRole('link', { name: /licence/i }).getAttribute('href')).toBe(LICENCE);
    expect(mocks.mountTerrain).not.toHaveBeenCalled();
    expect(mocks.factoryRuns).toBe(0);
  });

  it('keeps the poster only when save-data is on', () => {
    installConnection(true);
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    expect(screen.queryByRole('button', { name: 'Explore in 3D' })).toBeNull();
    expect(posterOf(container)).toBeTruthy();
    expect(container.textContent.includes(ATTRIBUTION)).toBe(true);
    expect(mocks.factoryRuns).toBe(0);
  });

  it('closes and disposes an open viewer when reduced motion is switched on', async () => {
    const media = installMatchMedia(false);
    const handle = makeHandle();
    const { container } = render(<AtlasPreview destination={HUNZA} />);
    const opts = await activateReady(handle);
    act(() => {
      media.set(true);
    });
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(opts.signal.aborted).toBe(true);
    expect(screen.queryByRole('group', { name: '3D terrain view controls' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Explore in 3D' })).toBeNull();
    expect(posterOf(container).hidden).toBe(false);
  });

  it('closes an open viewer when save-data is switched on', async () => {
    const connection = installConnection(false);
    const handle = makeHandle();
    render(<AtlasPreview destination={HUNZA} />);
    await activateReady(handle);
    act(() => {
      connection.set(true);
    });
    expect(handle.dispose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Explore in 3D' })).toBeNull();
  });
});

describe('atlasTerrain pure functions (no WebGL)', () => {
  let T;
  const SMALL = { width: 3, height: 2, bounds: [74.0, 36.0, 74.2, 36.2], minElevation: 100, maxElevation: 8000 };

  beforeAll(async () => {
    T = await vi.importActual('./components/atlasTerrain.js');
  });

  const encode = (values) => {
    const buffer = new ArrayBuffer(values.length * 2);
    const view = new DataView(buffer);
    values.forEach((value, i) => view.setUint16(i * 2, value, true));
    return buffer;
  };
  const codeOf = (fn) => {
    try {
      fn();
    } catch (error) {
      return error.code;
    }
    return null;
  };

  it('decodes unsigned little-endian metres and validates type, length and range', () => {
    const result = T.decodeElevation(encode([100, 256, 1847, 7578, 4000, 900]), SMALL);
    expect(Array.from(result.elevation)).toEqual([100, 256, 1847, 7578, 4000, 900]);
    expect(result.min).toBe(100);
    expect(result.max).toBe(7578);
    const single = { width: 1, height: 1, bounds: SMALL.bounds, minElevation: 0, maxElevation: 9000 };
    expect(T.decodeElevation(new Uint8Array([0x00, 0x01]), single).elevation[0]).toBe(256);
    expect(codeOf(() => T.decodeElevation(new ArrayBuffer(11), SMALL))).toBe('length');
    expect(codeOf(() => T.decodeElevation(encode([100, 200, 300, 400, 500, 9001]), SMALL))).toBe('range');
    expect(codeOf(() => T.decodeElevation(encode([50, 200, 300, 400, 500, 600]), SMALL))).toBe('range');
    expect(codeOf(() => T.decodeElevation('not a buffer', SMALL))).toBe('type');
  });

  it('derives the x/z ratio from the bounds and the cosine of latitude', () => {
    const dims = T.terrainDimensions(T.TERRAIN_EXPECTED.bounds, 192, 192);
    const expected = (0.43 * Math.cos((36.33 * Math.PI) / 180)) / 0.3;
    expect(dims.ratio).toBeCloseTo(expected, 6);
    expect(dims.widthM).toBeGreaterThan(38000);
    expect(dims.widthM).toBeLessThan(39000);
    expect(dims.depthM).toBeGreaterThan(33000);
    expect(dims.depthM).toBeLessThan(33700);
    expect(dims.spacingX).toBeGreaterThan(150);
    expect(dims.spacingX).toBeLessThan(230);
    expect(dims.spacingZ).toBeGreaterThan(150);
    expect(dims.spacingZ).toBeLessThan(230);
  });

  it('builds real, upward-facing triangles in metres with north at -z and east at +x', () => {
    const mesh = T.buildTerrainMesh(new Uint16Array([100, 200, 300, 400, 500, 600]), SMALL);
    const p = mesh.positions;
    expect(p.length).toBe(18);
    expect(p[1]).toBe(100);
    expect(p[16]).toBe(600);
    expect(p[2]).toBeLessThan(p[11]);
    expect(p[0]).toBeLessThan(p[6]);
    expect(p[6] - p[0]).toBeCloseTo(mesh.dims.widthM, 0);
    expect(p[11] - p[2]).toBeCloseTo(mesh.dims.depthM, 0);
    expect(mesh.indices.length).toBe(12);
    expect(mesh.stats.triangleCount).toBe(4);
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const a = mesh.indices[t] * 3;
      const b = mesh.indices[t + 1] * 3;
      const c = mesh.indices[t + 2] * 3;
      expect(mesh.indices[t]).toBeLessThan(6);
      const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
      expect(up).toBeGreaterThan(0);
    }
    for (let i = 0; i < 6; i += 1) {
      const length = Math.hypot(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]);
      expect(length).toBeCloseTo(1, 4);
      expect(mesh.normals[i * 3 + 1]).toBeGreaterThan(0);
    }
    expect(mesh.colors.every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it('builds the full 192 x 192 grid with 72,962 triangles', () => {
    const meta = { ...T.TERRAIN_EXPECTED, bounds: [...T.TERRAIN_EXPECTED.bounds] };
    const elevation = new Uint16Array(192 * 192);
    for (let i = 0; i < elevation.length; i += 1) elevation[i] = 1847 + (i % 5732);
    const mesh = T.buildTerrainMesh(elevation, meta);
    expect(mesh.stats.vertexCount).toBe(36864);
    expect(mesh.stats.triangleCount).toBe(72962);
    expect(mesh.indices instanceof Uint16Array).toBe(true);
    expect(mesh.stats.minElevation).toBe(1847);
    expect(mesh.stats.maxElevation).toBe(7578);
    expect(mesh.stats.verticalExaggeration).toBe(1);
    const local = T.gridToLocal(mesh.stats.peak.col, mesh.stats.peak.row, mesh.dims);
    expect(mesh.stats.peak.position.x).toBeCloseTo(local.x, 1);
    expect(mesh.stats.peak.position.z).toBeCloseTo(local.z, 1);
    expect(codeOf(() => T.buildTerrainMesh(new Uint16Array(10), meta))).toBe('length');
  });

  it('places the Hunza locator on the same grid point and surface as the mesh, and refuses outside points', () => {
    const meta = { ...T.TERRAIN_EXPECTED, bounds: [...T.TERRAIN_EXPECTED.bounds] };
    const elevation = new Uint16Array(192 * 192);
    for (let i = 0; i < elevation.length; i += 1) elevation[i] = 2000 + (i % 977);
    const dims = T.terrainDimensions(meta.bounds, 192, 192);
    const locator = { lat: 36.3236, lon: 74.6633 };
    const marker = T.buildLocatorMarker(elevation, meta, dims, locator);
    const grid = T.geoToGrid(locator.lon, locator.lat, meta.bounds, 192, 192);
    const local = T.gridToLocal(grid.col, grid.row, dims);
    expect(grid.inside).toBe(true);
    expect(grid.col).toBeCloseTo(((74.6633 - 74.45) / 0.43) * 191, 6);
    expect(grid.row).toBeCloseTo(((36.48 - 36.3236) / 0.3) * 191, 6);
    expect(marker.position.x).toBe(local.x);
    expect(marker.position.z).toBe(local.z);
    expect(marker.position.y).toBeCloseTo(T.sampleElevation(elevation, 192, 192, grid.col, grid.row), 6);
    expect(T.buildLocatorMarker(elevation, meta, dims, { lat: 10, lon: 10 })).toBeNull();
    const north = T.geoToGrid(74.6, 36.47, meta.bounds, 192, 192);
    const south = T.geoToGrid(74.6, 36.19, meta.bounds, 192, 192);
    expect(T.gridToLocal(north.col, north.row, dims).z).toBeLessThan(T.gridToLocal(south.col, south.row, dims).z);
  });

  it('samples the same surface the triangles describe', () => {
    const grid = [0, 10, 20, 30];
    expect(T.sampleElevation(grid, 2, 2, 0, 0)).toBe(0);
    expect(T.sampleElevation(grid, 2, 2, 1, 0)).toBe(10);
    expect(T.sampleElevation(grid, 2, 2, 0, 1)).toBe(20);
    expect(T.sampleElevation(grid, 2, 2, 1, 1)).toBe(30);
    expect(T.sampleElevation(grid, 2, 2, 0.25, 0.25)).toBeCloseTo(7.5, 9);
    expect(T.sampleElevation(grid, 2, 2, 0.75, 0.75)).toBeCloseTo(22.5, 9);
  });

  it('resolves only same-origin local asset URLs', () => {
    expect(new URL(T.resolveAssetUrl('x.bin', '/')).pathname).toBe('/terrain/hunza/x.bin');
    expect(new URL(T.resolveAssetUrl('x.bin', '/app')).pathname).toBe('/app/terrain/hunza/x.bin');
    expect(codeOf(() => T.resolveAssetUrl('x.bin', 'https://evil.example.test/'))).toBe('remote');
    const before = window.location.pathname;
    try {
      window.history.replaceState({}, '', '/destinations/hunza');
      expect(new URL(T.resolveAssetUrl('hunza-terrain.json', './')).pathname).toBe('/terrain/hunza/hunza-terrain.json');
      expect(new URL(T.resolveAssetUrl('hunza-elevation.u16', './')).pathname).toBe('/terrain/hunza/hunza-elevation.u16');
      expect(new URL(T.resolveAssetUrl('hunza-elevation.u16', '/app/')).pathname).toBe('/app/terrain/hunza/hunza-elevation.u16');
    } finally { window.history.replaceState({}, '', before); }
  });

  it('caps the pixel ratio at 1.5', () => {
    expect(T.clampPixelRatio(3)).toBe(1.5);
    expect(T.clampPixelRatio(1)).toBe(1);
    expect(T.clampPixelRatio(Number.NaN)).toBe(1);
    expect(T.clampPixelRatio(0)).toBe(1);
  });

  it('drives rotate, zoom and reset from buttons with clamped limits and a disposable listener', () => {
    const onChange = vi.fn();
    const controls = T.createViewControls({ onChange });
    controls.rotate(-1);
    expect(controls.getState().heading).toBe(345);
    controls.rotate(1);
    expect(controls.getState().heading).toBe(0);
    for (let i = 0; i < 30; i += 1) controls.zoomBy(1);
    expect(controls.getState().zoom).toBe(T.ZOOM_MIN);
    for (let i = 0; i < 40; i += 1) controls.zoomBy(-1);
    expect(controls.getState().zoom).toBe(T.ZOOM_MAX);
    controls.rotate(1);
    controls.reset();
    expect(controls.getState()).toEqual({ heading: 0, zoom: 1 });
    const calls = onChange.mock.calls.length;
    controls.dispose();
    controls.rotate(1);
    expect(onChange.mock.calls.length).toBe(calls);
    expect(controls.getState().heading).toBe(0);
  });

  it('keeps the default camera south of the terrain looking north, above the peaks', () => {
    const dims = T.terrainDimensions(T.TERRAIN_EXPECTED.bounds, 192, 192);
    const north = T.computeCameraPose({ dims, aspect: 1.6, heading: 0, zoom: 1, centerY: 4712, reliefM: 5731 });
    expect(north.position.z).toBeGreaterThan(north.target.z);
    expect(Math.abs(north.position.x)).toBeLessThan(1e-6);
    expect(north.position.y).toBeGreaterThan(7578);
    expect(north.far).toBeGreaterThan(north.distance);
    const east = T.computeCameraPose({ dims, aspect: 1.6, heading: 90, zoom: 1, centerY: 4712, reliefM: 5731 });
    expect(east.position.x).toBeLessThan(0);
    expect(Math.abs(east.position.z)).toBeLessThan(1);
    const closer = T.computeCameraPose({ dims, aspect: 1.6, heading: 0, zoom: 0.5, centerY: 4712, reliefM: 5731 });
    expect(closer.distance).toBeLessThan(north.distance);
  });

  it('detects points hidden behind a ridge and leaves open ground visible', () => {
    const meta = { width: 5, height: 5, bounds: [74.0, 36.0, 74.05, 36.05] };
    const dims = T.terrainDimensions(meta.bounds, 5, 5);
    const flat = new Uint16Array(25);
    const ridge = new Uint16Array(25);
    for (let c = 0; c < 5; c += 1) ridge[2 * 5 + c] = 1000;
    const camera = { x: 0, y: 500, z: dims.depthM * 2 };
    const point = { x: 0, y: 0, z: -dims.depthM * 0.4 };
    expect(T.isOccluded({ elevation: ridge, meta, dims, camera, point })).toBe(true);
    expect(T.isOccluded({ elevation: flat, meta, dims, camera, point })).toBe(false);
  });

  describe('local data loading', () => {
    const okResponse = (body) => ({ ok: true, url: '', json: async () => body, arrayBuffer: async () => body });
    const goodMeta = { bounds: [74.45, 36.18, 74.88, 36.48], width: 192, height: 192, minElevation: 1847, maxElevation: 7578 };

    it('fetches same-origin assets with the abort signal and returns the decoded grid', async () => {
      const controller = new AbortController();
      const data = new Uint16Array(192 * 192).fill(3000).buffer;
      const calls = [];
      const fetchImpl = vi.fn(async (url, init) => {
        calls.push({ url, init });
        return url.endsWith('.json') ? okResponse(goodMeta) : okResponse(data);
      });
      const result = await T.loadTerrainData({ baseUrl: '/', signal: controller.signal, fetchImpl });
      expect(result.elevation.length).toBe(192 * 192);
      expect(calls.length).toBe(2);
      expect(calls.every((call) => new URL(call.url).origin === window.location.origin)).toBe(true);
      expect(calls.every((call) => call.init.signal === controller.signal)).toBe(true);
    });

    it('rejects an HTML fallback page, HTTP errors, mismatched metadata and aborted signals', async () => {
      const html = vi.fn(async (url) => (url.endsWith('.json') ? okResponse(goodMeta) : okResponse(new ArrayBuffer(100))));
      await expect(T.loadTerrainData({ baseUrl: '/', fetchImpl: html })).rejects.toMatchObject({ code: 'length' });
      const missing = vi.fn(async () => ({ ok: false, status: 404 }));
      await expect(T.loadTerrainData({ baseUrl: '/', fetchImpl: missing })).rejects.toMatchObject({ code: 'http' });
      const wrongMeta = vi.fn(async () => okResponse({ ...goodMeta, width: 100 }));
      await expect(T.loadTerrainData({ baseUrl: '/', fetchImpl: wrongMeta })).rejects.toMatchObject({ code: 'meta' });
      const controller = new AbortController();
      controller.abort();
      const never = vi.fn();
      await expect(T.loadTerrainData({ baseUrl: '/', signal: controller.signal, fetchImpl: never })).rejects.toMatchObject({ name: 'AbortError' });
      expect(never).not.toHaveBeenCalled();
    });

    it('requires a container before doing any work', async () => {
      await expect(T.mountTerrain({})).rejects.toMatchObject({ code: 'container' });
    });
  });
});
