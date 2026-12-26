import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { storage } from '../utils/storage.js';

// First-visit guide: a few stops along the header, shown once per device after the first sign-in and replayable on demand.
const SEEN_KEY = 'guide:v1';
export const GUIDE_EVENT = 'ep:guide';

const WELCOME = { id: 'welcome', title: 'Welcome aboard', body: 'A thirty-second ride through the app. A few stops, then it is all yours.' };
const DESKTOP_STOPS = [
  WELCOME,
  { id: 'explore', target: '.site-nav__link[href="/explore"]', title: 'Explore', body: 'Every destination on the line. Filter by region, season, budget and what you love.' },
  { id: 'map', target: '.site-nav__link[href="/map"]', title: 'Map', body: 'See each place where it really is, with the distance from your city.' },
  { id: 'plan', target: '.site-header__actions a[href="/plan"]', title: 'Plan a trip', body: 'Build a day-by-day trip, save it, and print a ticket for the road.' },
  { id: 'concierge', target: '.concierge-launcher:not(.is-tucked)', title: 'Ask the concierge', body: 'Type or speak in English, Urdu or Roman Urdu. It drafts plans from real listings and prices.' },
  { id: 'account', target: '.account-menu .icon-btn', title: 'Your account', body: 'Saved places, trips, notifications, this tour again, and sign out.' },
];
const MOBILE_STOPS = [
  WELCOME,
  { id: 'menu', target: '.site-header__actions button[aria-label="Open menu"]', title: 'The menu', body: 'Explore, the map, stays, trip planning and your account are all in here.' },
  { id: 'concierge', target: '.concierge-launcher:not(.is-tucked)', title: 'Ask the concierge', body: 'Type or speak in English, Urdu or Roman Urdu. It drafts plans from real listings and prices.' },
];

const PAD = 8;
const visibleRect = (selector) => {
  const el = selector && document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > window.innerHeight) return null;
  return { x: r.left - PAD, y: r.top - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
};

function stopsForViewport() {
  const list = window.matchMedia('(max-width: 991.98px)').matches ? MOBILE_STOPS : DESKTOP_STOPS;
  return list.filter((s) => !s.target || visibleRect(s.target));
}

// Places the card under the stop when there is room, otherwise above it, always inside the viewport.
function cardPosition(rect, card) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = card?.offsetWidth || 340;
  const h = card?.offsetHeight || 220;
  if (!rect) return { left: (vw - w) / 2, top: Math.max(16, (vh - h) / 2) };
  const left = Math.min(Math.max(16, rect.x + rect.width / 2 - w / 2), vw - w - 16);
  const below = rect.y + rect.height + 14;
  const top = below + h < vh - 16 ? below : Math.max(16, rect.y - h - 14);
  return { left, top };
}

export function StationGuide({ signedIn, ready, blocked }) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const [stops, setStops] = useState(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [pos, setPos] = useState(null);
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const returnFocus = useRef(null);

  const start = useCallback(() => {
    const list = stopsForViewport();
    returnFocus.current = document.activeElement;
    setIndex(0);
    setStops(list);
  }, []);

  const finish = useCallback(() => {
    storage.write(SEEN_KEY, true);
    setStops(null);
    if (!document.documentElement.classList.contains('is-boarding')) window.__lenis?.start();
    const back = returnFocus.current;
    if (back && document.contains(back)) back.focus({ preventScroll: true });
  }, []);

  // Shown once, a moment after the first signed-in page has settled.
  useEffect(() => {
    if (import.meta.env.MODE === 'test' || !signedIn || !ready || blocked || stops || storage.read(SEEN_KEY, false) === true) return undefined;
    const timer = window.setTimeout(() => {
      if (document.documentElement.classList.contains('is-boarding') || document.querySelector('[aria-modal="true"]')) return;
      start();
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [signedIn, ready, blocked, stops, start]);

  useEffect(() => {
    const replay = () => start();
    window.addEventListener(GUIDE_EVENT, replay);
    return () => window.removeEventListener(GUIDE_EVENT, replay);
  }, [start]);

  const stop = stops?.[index];

  // Follow the target through resizes and the header's morph.
  useLayoutEffect(() => {
    if (!stop) return undefined;
    const measure = () => {
      const r = stop.target ? visibleRect(stop.target) : null;
      setRect(r);
      setPos(cardPosition(r, cardRef.current));
    };
    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure); };
  }, [stop]);

  useEffect(() => {
    if (!stops) return undefined;
    window.__lenis?.stop();
    nextRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setIndex((i) => (i < stops.length - 1 ? i + 1 : i)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
      else if (e.key === 'Tab' && cardRef.current) {
        // Focus stays inside the card while the tour is open.
        const items = [...cardRef.current.querySelectorAll('button')];
        const at = items.indexOf(document.activeElement);
        e.preventDefault();
        items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stops, finish]);

  useEffect(() => { if (stops) nextRef.current?.focus({ preventScroll: true }); }, [index, stops]);

  const last = stops && index === stops.length - 1;
  const spring = reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30, mass: 0.9 };

  return (
    <AnimatePresence>
      {stop && (
        <motion.div key="guide" className="guide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.1 : 0.28 }}>
          <div className="guide__catch" aria-hidden="true" />
          <motion.div
            className={rect ? 'guide__spot' : 'guide__spot guide__spot--none'}
            aria-hidden="true"
            initial={false}
            animate={rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : { x: window.innerWidth / 2, y: window.innerHeight / 2, width: 0, height: 0 }}
            transition={spring}
          />
          <motion.div
            ref={cardRef}
            className="guide__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={false}
            animate={pos ? { left: pos.left, top: pos.top } : undefined}
            transition={spring}
          >
            <div className="guide__rail" aria-hidden="true">
              {stops.map((s, i) => <span key={s.id} className={i === index ? 'is-here' : i < index ? 'is-past' : undefined} />)}
            </div>
            <p className="guide__count">Stop {index + 1} of {stops.length}</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={stop.id} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
                <h2 id={titleId} className="guide__title">{stop.title}</h2>
                <p className="guide__body">{stop.body}</p>
              </motion.div>
            </AnimatePresence>
            <div className="guide__actions">
              <button type="button" className="guide__skip" onClick={finish}>{last ? 'Close' : 'Skip tour'}</button>
              <span className="guide__nav">
                {index > 0 && <button type="button" className="guide__btn guide__btn--back" onClick={() => setIndex(index - 1)} aria-label="Previous stop"><ArrowLeft size={16} aria-hidden="true" /></button>}
                <button ref={nextRef} type="button" className="guide__btn" onClick={() => (last ? finish() : setIndex(index + 1))}>
                  {last ? 'Start exploring' : index === 0 ? 'Show me' : 'Next'} {!last && <ArrowRight size={16} aria-hidden="true" />}
                </button>
              </span>
            </div>
            <button type="button" className="guide__close" onClick={finish} aria-label="Close the tour"><X size={16} aria-hidden="true" /></button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
