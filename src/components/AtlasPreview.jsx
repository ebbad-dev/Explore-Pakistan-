/*
 * X1 Hunza atlas preview (production component, src/components/AtlasPreview.jsx).
 * Parent usage, placed before the gallery:
 *   {d.id === 'hunza' && import.meta.env.VITE_FLAG_TERRAIN === 'true' && <AtlasPreview destination={d} />}
 * The component also guards itself, so it renders nothing for any other destination or flag value.
 *
 * Nothing remote is requested. Neither the renderer nor the elevation data is imported or fetched
 * until the visitor presses Explore in 3D. The poster is a local lazy image. Reduced motion or
 * save-data keeps the poster only. The viewer has no wheel, drag or pinch handling, so page scroll
 * and pinch zoom are never captured; all view changes come from the DOM buttons.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { terrainAssetUrl } from './atlasAssets.js';

// The only known coordinates for this feature: the Hunza locator. No other location is represented.
const LOCATOR = Object.freeze({ lat: 36.3236, lon: 74.6633 });
const ELEVATION_RANGE_M = Object.freeze({ min: 1847, max: 7578 });
// Layout reservation for the 16:10 frame; CSS uses object-fit: contain so no poster is distorted.
const POSTER_FRAME = Object.freeze({ width: 1600, height: 1000 });
const ATTRIBUTION = 'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.';
const DISCLAIMER = 'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30';
const LICENCE_URL = 'https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf';
const POSTER_ALT = 'Shaded-relief poster of the Hunza valley area, derived from Copernicus DEM elevation samples between 1,847 m and 7,578 m';
const CANVAS_LABEL = 'Interactive 3D terrain model of the Hunza area. Use the buttons below the model to rotate, zoom and reset the view.';
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function isFlagOn(value) {
  return value === true || value === 'true';
}

function fmtM(value) {
  return `${Math.round(value).toLocaleString('en-US')} m`;
}

function fmtKm(value) {
  return `${(value / 1000).toFixed(1)} km`;
}

function fmtCoord(point) {
  const ns = point.lat >= 0 ? 'N' : 'S';
  const ew = point.lon >= 0 ? 'E' : 'W';
  return `${Math.abs(point.lat).toFixed(4)}° ${ns}, ${Math.abs(point.lon).toFixed(4)}° ${ew}`;
}

function cardinal(heading) {
  return CARDINALS[Math.round(heading / 45) % 8];
}

// Local asset URL that respects import.meta.env.BASE_URL. A remote base is ignored.
function localAssetUrl(name) {
  try { return terrainAssetUrl(name, import.meta.env.BASE_URL).pathname; }
  catch { return terrainAssetUrl(name, '/').pathname; }
}

function readLite() {
  if (typeof window === 'undefined') return false;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const connection = window.navigator ? window.navigator.connection : null;
  return Boolean(reduce || (connection && connection.saveData));
}

function subscribe(target, listener) {
  if (!target) return () => {};
  if (typeof target.addEventListener === 'function') {
    target.addEventListener('change', listener);
    return () => target.removeEventListener('change', listener);
  }
  if (typeof target.addListener === 'function') {
    target.addListener(listener);
    return () => target.removeListener(listener);
  }
  return () => {};
}

// True when reduced motion or save-data asks for the poster only.
function useLiteMode() {
  const [lite, setLite] = useState(readLite);
  useEffect(() => {
    const update = () => setLite(readLite());
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const offMedia = subscribe(media, update);
    const offConnection = subscribe(window.navigator ? window.navigator.connection : null, update);
    update();
    return () => {
      offMedia();
      offConnection();
    };
  }, []);
  return lite;
}

// Keep labels inside the clipped frame, without moving the underlying geographic pin.
function fitPinLabel(pin, point, frame) {
  if (!pin || !frame || !point.visible) return;
  const label = pin.querySelector(".atlas-preview__tag, .atlas-preview__pin-label");
  const width = frame.clientWidth;
  const height = frame.clientHeight;
  if (!label || label.hidden || !width || !height) return;
  pin.style.setProperty("--atlas-frame-width", width + "px");
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  if (!w || !h) return;
  const clamp = (n, limit) => Math.max(8, Math.min(n, Math.max(8, limit - 8)));
  const gap = point.id === "locator" ? 26 : 10;
  const left = clamp(point.x - w / 2, width - w);
  const top = clamp(point.y - h - gap, height - h);
  pin.style.setProperty("--label-left", (left - point.x) + "px");
  pin.style.setProperty("--label-top", (top - point.y) + "px");
}

function AtlasPreviewPanel() {
  const uid = useId();
  const lite = useLiteMode();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState('idle');
  const [contextLost, setContextLost] = useState(false);
  const [stats, setStats] = useState(null);
  const [pinOpen, setPinOpen] = useState(false);
  const hostRef = useRef(null);
  const frameRef = useRef(null);
  const activateRef = useRef(null);
  const handleRef = useRef(null);
  const pinRefs = useRef({});
  const lastPointsRef = useRef([]);
  const needleRef = useRef(null);
  const readoutRef = useRef(null);
  const wasOpenRef = useRef(false);

  const active = open && !lite;
  const live = active && phase === 'ready' && !contextLost;

  // Preferences can change while the viewer is open: fall back to the poster.
  useEffect(() => {
    if (lite && open) {
      setOpen(false);
      setPhase('idle');
      setContextLost(false);
      setStats(null);
      setPinOpen(false);
    }
  }, [lite, open]);

  // Lazy renderer, local data, abort and dispose. Every async step checks the cancelled flag so
  // route changes, unmounts, closing and reopening can never apply a stale result.
  useEffect(() => {
    if (!active) return undefined;
    const host = hostRef.current;
    if (!host) return undefined;
    const controller = new AbortController();
    let cancelled = false;
    let handle = null;

    const showPins = (points) => {
      if (cancelled || !Array.isArray(points)) return;
      lastPointsRef.current = points;
      points.forEach((point) => {
        const el = pinRefs.current[point.id];
        if (!el) return;
        el.style.setProperty('--pin-x', `${Math.round(point.x * 10) / 10}px`);
        el.style.setProperty('--pin-y', `${Math.round(point.y * 10) / 10}px`);
        el.dataset.visible = point.visible ? 'true' : 'false';
        el.dataset.occluded = point.occluded ? 'true' : 'false';
        fitPinLabel(el, point, frameRef.current);
      });
    };

    const showView = (view) => {
      if (cancelled || !view) return;
      if (needleRef.current) needleRef.current.style.setProperty('--needle-rot', `${-view.heading}deg`);
      if (readoutRef.current) {
        readoutRef.current.textContent = `Heading ${Math.round(view.heading)}° ${cardinal(view.heading)} · ${fmtKm(view.distance)} from centre`;
      }
    };

    (async () => {
      try {
        const mod = await import('./atlasTerrain.js');
        if (cancelled) return;
        const mounted = await mod.mountTerrain({
          container: host,
          baseUrl: import.meta.env.BASE_URL,
          signal: controller.signal,
          locator: LOCATOR,
          label: CANVAS_LABEL,
          onProject: showPins,
          onView: showView,
          onContextLost: () => {
            if (!cancelled) setContextLost(true);
          },
          onContextRestored: () => {
            if (!cancelled) setContextLost(false);
          },
          onError: () => {
            if (cancelled) return;
            setOpen(false);
            setPhase('failed');
            setContextLost(false);
            setStats(null);
          },
        });
        if (cancelled) {
          mounted.dispose();
          return;
        }
        handle = mounted;
        handleRef.current = mounted;
        setStats(mounted.stats || null);
        setPhase('ready');
        if (typeof mounted.refresh === 'function') mounted.refresh();
      } catch (error) {
        if (cancelled || (error && error.name === 'AbortError')) return;
        setOpen(false);
        setPhase('failed');
        setContextLost(false);
        setStats(null);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (handleRef.current === handle) handleRef.current = null;
      if (handle) handle.dispose();
    };
  }, [active]);

  // Focus management: move into the viewer when it opens, back to the opt-in button when it closes.
  useEffect(() => {
    if (open) {
      const frame = frameRef.current;
      if (frame) {
        const box = frame.getBoundingClientRect();
        const header = document.querySelector('.site-header');
        const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom || 0);
        if (box.height > 0 && typeof frame.scrollIntoView === 'function' &&
            (box.top < headerBottom + 8 || box.bottom > window.innerHeight - 8)) {
          frame.scrollIntoView({ block: box.height > window.innerHeight - headerBottom - 16 ? 'start' : 'center', behavior: 'instant' });
        }
        frame.focus({ preventScroll: true });
      }
    } else if (wasOpenRef.current && activateRef.current) {
      activateRef.current.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  // Refit when label contents or visibility change (including the locator popup).
  useLayoutEffect(() => {
    if (!live) return;
    lastPointsRef.current.forEach((point) => fitPinLabel(pinRefs.current[point.id], point, frameRef.current));
  }, [live, stats, pinOpen]);

  const activate = () => {
    lastPointsRef.current = [];
    setContextLost(false);
    setStats(null);
    setPinOpen(false);
    setPhase('loading');
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setPhase('idle');
    setContextLost(false);
    setStats(null);
    setPinOpen(false);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && active) close();
  };

  const call = (method) => () => {
    const handle = handleRef.current;
    if (handle && typeof handle[method] === 'function') handle[method]();
  };

  let message = '';
  if (active && phase === 'loading') message = 'Loading terrain data…';
  else if (active && contextLost) message = 'The graphics context was lost. Trying to restore the 3D view; the poster is shown meanwhile.';
  else if (live) message = '3D terrain ready. Use the buttons to rotate, zoom or reset.';
  else if (phase === 'failed') message = 'The 3D terrain could not be loaded, so the poster is shown instead.';

  let caption = 'Shaded-relief poster. Choose Explore in 3D to open an interactive model.';
  if (lite) caption = 'Shaded-relief poster.';
  else if (live) caption = 'Interactive 3D view built from the elevation grid. Labels are in metres and the compass shows north.';
  else if (active) caption = 'Shaded-relief poster, shown while the 3D view is not available.';

  const coordText = fmtCoord(LOCATOR);
  const locatorElevation = stats && stats.locator ? ` · ${fmtM(stats.locator.elevation)}` : '';

  return (
    <section className='atlas-preview no-print' aria-labelledby={`${uid}-title`} data-phase={phase} onKeyDown={onKeyDown}>
      <div className='atlas-preview__head'>
        <p className='eyebrow'>Atlas preview</p>
        <h2 id={`${uid}-title`} className='h-section'>Hunza terrain</h2>
        <p className='atlas-preview__lead'>
          A shaded-relief view of the Hunza area built from Copernicus 30 m elevation data, resampled to a grid with samples about 200 m apart. It is a surface model for orientation only and is not for navigation.
        </p>
      </div>

      <figure className='atlas-preview__figure'>
        <div ref={frameRef} className='atlas-preview__frame' tabIndex={active ? -1 : undefined}>
          <img
            className='atlas-preview__poster'
            src={localAssetUrl('hunza-terrain-poster.webp')}
            alt={POSTER_ALT}
            width={POSTER_FRAME.width}
            height={POSTER_FRAME.height}
            loading='lazy'
            decoding='async'
            hidden={live}
          />
          {active && <div ref={hostRef} className='atlas-preview__canvas' data-ready={live ? 'true' : 'false'} aria-hidden={!live} />}
          {active && (
            <div className='atlas-preview__overlay' data-ready={live ? 'true' : 'false'}>
              <span className='atlas-preview__pin atlas-preview__pin--locator' ref={(el) => { pinRefs.current.locator = el; }}>
                <button
                  type='button'
                  className='atlas-preview__pin-btn'
                  aria-expanded={pinOpen}
                  aria-controls={`${uid}-pin`}
                  aria-label={`Hunza locator, ${coordText}`}
                  onClick={() => setPinOpen((value) => !value)}
                >
                  <span className='atlas-preview__pin-dot' aria-hidden='true' />
                </button>
                <span id={`${uid}-pin`} className='atlas-preview__pin-label' hidden={!pinOpen}>
                  Hunza locator · {coordText}{locatorElevation}
                </span>
              </span>
              <span className='atlas-preview__pin atlas-preview__pin--peak' aria-hidden='true' ref={(el) => { pinRefs.current.peak = el; }}>
                <span className='atlas-preview__pin-dot atlas-preview__pin-dot--small' />
                <span className='atlas-preview__tag'>{stats && stats.peak ? `Highest sample ${fmtM(stats.peak.elevation)}` : ''}</span>
              </span>
              <span className='atlas-preview__pin atlas-preview__pin--low' aria-hidden='true' ref={(el) => { pinRefs.current.low = el; }}>
                <span className='atlas-preview__pin-dot atlas-preview__pin-dot--small' />
                <span className='atlas-preview__tag'>{stats && stats.low ? `Lowest sample ${fmtM(stats.low.elevation)}` : ''}</span>
              </span>
              <div className='atlas-preview__compass' aria-hidden='true'>
                <span className='atlas-preview__needle' ref={needleRef} />
                <span>N</span>
              </div>
              <p className='atlas-preview__readout' role='status' aria-live='polite' aria-atomic='true' ref={readoutRef} />
            </div>
          )}
          {active && phase === 'loading' && <p className='atlas-preview__veil' aria-hidden='true'>Loading terrain data…</p>}
        </div>
        <figcaption className='atlas-preview__figcaption'>{caption}</figcaption>
      </figure>

      <p className='atlas-preview__status' role='status'>{message}</p>

      {active && (
        <div className='atlas-preview__controls' role='group' aria-label='3D terrain view controls'>
          <button type='button' className='btn btn-ghost btn-sm' onClick={call('rotateLeft')} disabled={!live}>Rotate left</button>
          <button type='button' className='btn btn-ghost btn-sm' onClick={call('rotateRight')} disabled={!live}>Rotate right</button>
          <button type='button' className='btn btn-ghost btn-sm' onClick={call('zoomIn')} disabled={!live}>Zoom in</button>
          <button type='button' className='btn btn-ghost btn-sm' onClick={call('zoomOut')} disabled={!live}>Zoom out</button>
          <button type='button' className='btn btn-ghost btn-sm' onClick={call('reset')} disabled={!live}>Reset view</button>
          <button type='button' className='btn btn-primary btn-sm' onClick={close}>Close 3D view</button>
        </div>
      )}

      {!active && !lite && (
        <div className='atlas-preview__cta'>
          <button ref={activateRef} type='button' className='btn btn-primary' onClick={activate}>
            {phase === 'failed' ? 'Try 3D view again' : 'Explore in 3D'}
          </button>
          <p className='atlas-preview__hint'>Loads the 3D viewer and about 72 KB of local elevation data. Nothing is downloaded until you choose.</p>
        </div>
      )}

      {lite && (
        <p className='atlas-preview__note'>Interactive 3D is switched off because reduced motion or data saving is enabled on this device, so the poster is shown.</p>
      )}

      <dl className='atlas-preview__facts'>
        <div><dt>Source</dt><dd>Copernicus DEM GLO-30 public surface model (DSM)</dd></div>
        <div><dt>Sample spacing</dt><dd>About 200 m. Not for navigation.</dd></div>
        <div><dt>Elevation range</dt><dd>{fmtM(ELEVATION_RANGE_M.min)} to {fmtM(ELEVATION_RANGE_M.max)}</dd></div>
        <div><dt>Hunza locator</dt><dd>{coordText}</dd></div>
        {stats && stats.footprint && (
          <div><dt>Footprint</dt><dd>{fmtKm(stats.footprint.widthM)} east to west by {fmtKm(stats.footprint.depthM)} north to south</dd></div>
        )}
        {stats && stats.triangleCount > 0 && (
          <div><dt>Mesh</dt><dd>{stats.triangleCount.toLocaleString('en-US')} triangles from the elevation grid, vertical scale {stats.verticalExaggeration || 1}:1</dd></div>
        )}
      </dl>

      <div className='atlas-preview__attribution'>
        <p><strong>Data:</strong> Copernicus DEM GLO-30 public DSM, resampled to a 192 × 192 grid. Sample spacing is about 200 m. This model is not for navigation.</p>
        <p>Attribution: {ATTRIBUTION}</p>
        <p>{DISCLAIMER}</p>
        <p>
          <a href={LICENCE_URL} target='_blank' rel='noopener noreferrer'>
            Copernicus DEM licence (PDF)<span className='visually-hidden'> (opens in a new tab)</span>
          </a>
        </p>
      </div>
    </section>
  );
}

export default function AtlasPreview({ destination }) {
  const enabled = Boolean(destination) && destination.id === 'hunza' && isFlagOn(import.meta.env.VITE_FLAG_TERRAIN);
  if (!enabled) return null;
  return <AtlasPreviewPanel />;
}
