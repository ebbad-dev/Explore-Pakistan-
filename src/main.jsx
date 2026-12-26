// Explore Pakistan — Travel Guide & Trip Planner Core Imports & App Constants
import {
  Children, cloneElement, Component, createContext, Fragment, lazy, Suspense, useCallback,
  useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import {
  AnimatePresence, MotionConfig, motion, useReducedMotion, useScroll, useTransform,
} from 'framer-motion';
import {
  AlertCircle, ArrowDown, ArrowRight, ArrowUp, Backpack, BadgeCheck, BedDouble, Bike, BookOpen, Bookmark, Bus, Ticket, UtensilsCrossed,
  BookmarkCheck, Calendar, Camera, Car, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Briefcase, Clock, Coins, Compass, Copy, Crown, ExternalLink, Eye, EyeOff, Footprints, Gem, Heart, HelpCircle,
  Info, Landmark, Layers, LayoutGrid, Leaf, List, Loader2, Lock, LogOut, Mail, Map as MapIcon, MapPin, MapPinned, Mic,
  Bell, Menu, Mountain, Navigation, Pencil, Plus, Printer, RotateCcw,
  Route as RouteIcon, Scale, Search, Send, Share2, Shield, SlidersHorizontal, Square, Star, TrainFront, Trash2, User, Users, Utensils, Volume2, VolumeX, Wallet, X,
} from 'lucide-react';

import 'bootstrap/dist/css/bootstrap.min.css';
import './style.css';
import AtlasPreview from './components/AtlasPreview.jsx';
import AgentFilm from './components/AgentFilm.jsx';
import { InkText } from './components/InkText.jsx';
import { StationGuide, GUIDE_EVENT } from './components/StationGuide.jsx';
import { TripCalendar } from './components/TripCalendar.jsx';
import { bestMonthsOf, sharedBestMonths, todayIso } from './utils/season.js';
import { DocumentCentre } from './account/DocumentCentre.jsx';
import { PdfDownloadButton } from './components/PdfDownloadButton.jsx';
// Reviewed, locally bundled destination photography.

// Google Maps key
const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
// Optional Map ID — vector/3D rendering is tied to a Map ID's Cloud-configured style; without one
const MAPS_MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || undefined;
// Contact email
const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'ebbadurrehman538@gmail.com';
// WhatsApp contact number
const CONTACT_WHATSAPP_NUMBER = '923137813498';
const CONTACT_WHATSAPP_DISPLAY = '0313 7813498';


import { REGIONS, CATEGORIES, SEASONS, BUDGETS, STYLES, COMPANIONS, DIFFICULTIES, DURATIONS, CITIES } from './data/taxonomy.js';

// Destination & Tour Data

import { DESTINATIONS } from './data/destinations.js';
import { PRICE_SNAPSHOT_DATE, TOUR_PACKAGES } from './data/packages.js';

import { MEMBERSHIP_PLANS } from './data/membership.js';
import { STORIES, STORY_CATEGORIES } from './data/stories.js';
import { selectHomeStories } from './services/api/stories.js';
import { QUIZ_QUESTIONS } from './data/quiz.js';
import { PACKING_RULES, FAQ_ITEMS, SEASON_GUIDE, CURATED_ROUTES, HERO_MEDIA } from './data/content.js';
import { INDUS_LINE } from './data/stations.js';
import { PAKISTAN_BORDER } from './data/pakistanBorder.js';
import { buildTimeline, sampleTimeline, progressForStop, plateAt, railAt, DIVE_OPEN } from './components/indusTimeline.js';
import { rideSound } from './utils/rideSound.js';
import { useVoiceTyping, voiceConsent, onDeviceAvailable, VOICE_LANGS } from './utils/voiceTyping.js';
import { formatPkr, formatDate, addDaysIso, cx, uid, toNumber, labelOf, regionName, formatCoords, durationLabel } from './utils/format.js';

import { PRICE_BASIS_LABEL, EMPTY_FILTERS, FILTER_KEYS, DEFAULT_BUDGET, getDestination, getPackage, getStory, getPlan, packagesFor, lowestPrice, mapsSearchUrl, mapsDirectionsUrl, mapsRouteUrl, matchesQuery, filterDestinations, sortDestinations, filtersFromParams, filtersToParams, buildSearchResults, rankDestinations, calculateBudget, memberPrice, newDay, newTrip, tripDestinationIds, tripBudget, moveItem, buildPackingList } from './utils/domain.js';
import { TRANSPORT_MODES, getTransportMode, estimateTripTransport } from './utils/transport.js';
import { storage, isStringArray, isObject, validTrips, validCollections } from './utils/storage.js';
import { usePersistentState } from './hooks/usePersistentState.js';
import { destinationMedia, extraMedia, partnerMedia, allCreditedMedia, hasLicenceUrl } from './utils/media.js';
import { hydrateAppData } from './services/api/hydrateAppData.js';
import * as authApi from './services/api/auth.js';
import * as tripsApi from './services/api/trips.js';
import * as favoritesApi from './services/api/favorites.js';
import * as bookingRequestsApi from './services/api/bookingRequests.js';
import * as reviewsApi from './services/api/reviews.js';
import * as notificationsApi from './services/api/notifications.js';
import * as conciergeApi from './services/api/concierge.js';
import * as suppliersApi from './services/api/suppliers.js';
import * as supplierEnquiriesApi from './services/api/supplierEnquiries.js';
import * as membershipsApi from './services/api/memberships.js';
import { ApiError } from './services/api/client.js';
// The admin route has its own entry boundary; public routes must not download all admin pages.
const AdminApp = lazy(() => import('./admin/AdminApp.jsx').then(({ AdminApp }) => ({ default: AdminApp })));

// Motion tokens
const MOTION = {
  ease: [0.2, 0.75, 0.25, 1],
  fast: 0.16,
  base: 0.28,
  slow: 0.55,
};

// MediaImage component
function MediaImage({ image, alt, className, eager = false, label, sizes }) {
  const [state, setState] = useState(image ? 'loading' : 'missing');
  useEffect(() => { setState(image ? 'loading' : 'missing'); }, [image?.path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!image || state === 'missing') {
    return (
      <div className={cx('media-img media-img--missing', className)} role={label ? 'img' : undefined} aria-label={label ? `${label} (photo not available)` : undefined}>
        {label && <span className="media-img__label">{label}</span>}
        {import.meta.env.DEV && <span className="media-img__dev">No approved local photo · run npm run photos:fetch</span>}
      </div>
    );
  }
  return (
    <div className={cx('media-img', state === 'loaded' && 'is-loaded', className)}>
      <img
        src={image.path}
        srcSet={image.thumb ? `${image.thumb} 640w, ${image.path} ${image.width || 1600}w` : undefined}
        sizes={image.thumb ? sizes || '(max-width: 768px) 100vw, 50vw' : undefined}
        width={image.width || undefined}
        height={image.height || undefined}
        alt={alt ?? image.alt ?? ''}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={() => setState('loaded')}
        onError={() => {
          if (import.meta.env.DEV) console.warn(`[media] missing file ${image.path}`);
          setState('missing');
        }}
      />
    </div>
  );
}

// Media credit line
function MediaCredit({ image, compact }) {
  if (!image) return null;
  if (image.isGenerated || image.isIllustration) return <span className="media-credit">Digital illustration</span>;
  return (
    <span className={cx('media-credit', compact && 'media-credit--compact')}>
      <span>{image.author}</span>
      {' · '}
      {hasLicenceUrl(image) ? <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer">{image.license}</a> : <span>{image.license}</span>}
      {image.filePage && <>{' · '}<a href={image.filePage} target="_blank" rel="noopener noreferrer">Source</a></>}
    </span>
  );
}

// Scroll reveal
function Reveal({ children, delay = 0, className, as = 'div', y = 16 }) {
  const Tag = motion[as] || motion.div;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: MOTION.slow, delay, ease: MOTION.ease }}
    >
      {children}
    </Tag>
  );
}

// Masked word reveal: each word rises out of its own line box as the heading comes into view.
function SplitWords({ text, className }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') { setInView(true); return undefined; }
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setInView(true); io.disconnect(); } }, { rootMargin: '0px 0px -6% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const words = String(text).split(' ');
  return (
    <span ref={ref} className={cx('split', inView && 'is-in', className)}>
      {words.map((w, i) => <Fragment key={i}><span className="split__w"><span style={{ '--i': i }}>{w}</span></span>{i < words.length - 1 ? ' ' : null}</Fragment>)}
    </span>
  );
}

// Topographic contours
function ContourArt({ className, tone = 'light' }) {
  return (
    <svg className={cx('contour-art', `contour-art--${tone}`, className)} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <path key={i} d={`M-20 ${60 + i * 24} C 80 ${20 + i * 26}, 140 ${120 + i * 18}, 220 ${70 + i * 24} S 360 ${30 + i * 28}, 420 ${80 + i * 22}`} fill="none" />
      ))}
      <circle cx="292" cy="96" r="38" fill="none" />
      <circle cx="292" cy="96" r="22" fill="none" />
      <circle cx="292" cy="96" r="8" fill="none" />
    </svg>
  );
}

/** A destination's hero (default) or nth gallery photo. */
function DestinationImage({ destination, className, eager, index, sizes }) {
  const { hero, gallery } = destinationMedia(destination.id);
  const image = index != null && gallery.length ? gallery[index % gallery.length] : hero;
  return <MediaImage image={image} className={className} eager={eager} label={destination.name} sizes={sizes} />;
}

/** External link helper with security attributes. */
function ExternalA({ href, children, className, ...rest }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} {...rest}>
      {children}
      <ExternalLink size={14} aria-hidden="true" className="ext-icon" />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

// The label over a heading; at the head of a page it also carries the page's name in Urdu, as a station's nameboard does.
function Eyebrow({ children, tone, urdu }) {
  const label = <p className={cx('eyebrow', tone && `eyebrow--${tone}`)}>{children}</p>;
  return urdu ? <>{label}<span className="page-head__urdu" lang="ur" dir="rtl" aria-hidden="true">{urdu}</span></> : label;
}

function SectionHeading({ eyebrow, title, lead, action, id, tone }) {
  return (
    <Reveal className="section-heading">
      <div>
        {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
        <h2 id={id}>{typeof title === 'string' ? <SplitWords text={title} /> : title}</h2>
        {lead && <p className="section-heading__lead">{lead}</p>}
      </div>
      {action}
    </Reveal>
  );
}

function Chip({ children, icon: Icon, tone }) {
  return (
    <span className={cx('chip', tone && `chip--${tone}`)}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {children}
    </span>
  );
}

function ToggleChip({ pressed, onClick, children, icon: Icon }) {
  return (
    <button type="button" className={cx('toggle-chip', pressed && 'is-on')} aria-pressed={pressed} onClick={onClick}>
      {pressed ? <Check size={14} aria-hidden="true" /> : Icon ? <Icon size={14} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

function EmptyState({ icon: Icon = Compass, title, children, actions, level = 3 }) {
  const Heading = `h${level}`;
  return (
    <div className="empty-state">
      <ContourArt className="empty-state__contours" />
      <span className="empty-state__icon"><Icon size={26} aria-hidden="true" /></span>
      <Heading className="empty-state__title">{title}</Heading>
      {children && <p>{children}</p>}
      {actions && <div className="empty-state__actions">{actions}</div>}
    </div>
  );
}

// Price block
function PriceTag({ pkg, size = 'md' }) {
  if (!Number.isFinite(pkg?.pricePkr)) return null;
  return (
    <div className={cx('price-tag', `price-tag--${size}`)}>
      {pkg.priceQualifier === 'starting-from' && <span className="price-tag__from">From</span>}
      <strong>{formatPkr(pkg.pricePkr)}</strong>
      <span className="price-tag__basis">{PRICE_BASIS_LABEL[pkg.priceBasis]}</span>
    </div>
  );
}

// Dialog system
let scrollLocks = 0;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Modal({ open, onClose, title, children, variant = 'center', className, hideTitle = false, footer }) {
  const panelRef = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    scrollLocks += 1;
    document.body.classList.add('scroll-locked');
    const t = window.setTimeout(() => {
      const first = panelRef.current?.querySelector('[data-autofocus]') || panelRef.current?.querySelector(FOCUSABLE);
      (first || panelRef.current)?.focus();
    }, 30);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      scrollLocks -= 1;
      if (scrollLocks <= 0) { scrollLocks = 0; document.body.classList.remove('scroll-locked'); }
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, [open, onClose]);

  const motionByVariant = {
    center: { initial: { opacity: 0, y: 16, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 12, scale: 0.98 } },
    side: { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } },
    left: { initial: { x: '-100%' }, animate: { x: 0 }, exit: { x: '-100%' } },
    sheet: { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } },
    full: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } },
  };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={cx('dialog-root', `dialog-root--${variant}`)}>
          <motion.div className="dialog-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className={cx('dialog-panel', `dialog-panel--${variant}`, className)}
            {...motionByVariant[variant]}
            transition={{ duration: 0.28, ease: [0.2, 0.75, 0.25, 1] }}
          >
            <div className={cx('dialog-head', hideTitle && 'dialog-head--bare')}>
              <h2 id={titleId} className={cx(hideTitle && 'visually-hidden')}>{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="dialog-body">{children}</div>
            {footer && <div className="dialog-foot">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Explore Pakistan` : 'Explore Pakistan — Discover, plan and prepare';
  }, [title]);
}

// Route metadata.
const CANONICAL_ORIGIN = 'https://explore-pakistan-app.vercel.app';
const DEFAULT_DESCRIPTION = "Discover Pakistan's valleys, coastlines, cities and heritage. Compare places, read source-linked tour rates, and build an itinerary you can print.";
const NOINDEX_DESCRIPTION = 'This Explore Pakistan page is not listed in search results.';
export const PUBLIC_DESCRIPTIONS = {
  '/': DEFAULT_DESCRIPTION,
  '/explore': 'Browse destinations across Pakistan and filter them by region, interest, season and travel style.',
  '/packages': 'Read published tour rates in Pakistan with operator sources and the date each rate was checked.',
  '/map': 'See destinations across Pakistan on a map and get your bearings before planning a route.',
  '/concierge': 'Describe the trip you have in mind and get a starting itinerary from the travel concierge.',
  '/quiz': 'Answer a few questions about how you like to travel and get destination suggestions in Pakistan.',
  '/compare': 'Compare destinations in Pakistan side by side before choosing where to go.',
  '/stories': 'Read stories about heritage, food, festivals and road journeys in Pakistan.',
  '/partners': 'Information for travel partners and suppliers who want to work with Explore Pakistan.',
  '/toolkit': 'Practical travel tools for preparing a trip in Pakistan, from packing to seasonal planning.',
  '/membership': 'Review the Explore Pakistan membership plans and what each one proposes to include.',
  '/about': 'About Explore Pakistan and its approach to responsible travel.',
  '/faq': 'Answers to common questions about planning travel with Explore Pakistan.',
  '/contact': 'Contact Explore Pakistan with a question about destinations or trip planning.',
  '/credits': 'Photographers, licences and sources for the images used on Explore Pakistan.',
  '/privacy': 'What Explore Pakistan collects, why, who processes it, and how to have it deleted.',
};

export function routeMeta(pathname, ready = true) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (Object.hasOwn(PUBLIC_DESCRIPTIONS, path)) {
    return { description: PUBLIC_DESCRIPTIONS[path], canonical: `${CANONICAL_ORIGIN}${path}`, noindex: false };
  }
  const detail = /^\/(destinations|stories)\/([^/]+)$/.exec(path);
  if (detail) {
    const [, kind, id] = detail;
    // The catalogue is still loading: stay neutral rather than describe unconfirmed data.
    if (!ready) return { description: DEFAULT_DESCRIPTION, canonical: null, noindex: false };
    const item = kind === 'destinations' ? getDestination(id) : getStory(id);
    if (item) {
      return {
        description: kind === 'destinations' ? `${item.name}: ${item.tagline}` : `${item.title}: ${item.dek}`,
        canonical: `${CANONICAL_ORIGIN}/${kind}/${encodeURIComponent(item.id)}`,
        noindex: false,
      };
    }
  }
  return { description: NOINDEX_DESCRIPTION, canonical: null, noindex: true };
}

function setHeadTag(selector, tag, attributes) {
  const [node, ...extra] = document.head.querySelectorAll(selector);
  extra.forEach((item) => item.remove());
  if (!attributes) { node?.remove(); return; }
  const target = node || document.head.appendChild(document.createElement(tag));
  Object.entries(attributes).forEach(([name, value]) => target.setAttribute(name, value));
}

/** Layout effects run before page title effects, so each page's own title still wins. */
export function RouteMeta({ pathname, ready = true }) {
  useLayoutEffect(() => {
    const admin = pathname === '/admin' || pathname.startsWith('/admin/');
    document.title = admin ? 'Administration · Explore Pakistan' : 'Explore Pakistan — Discover, plan and prepare';
  }, [pathname]);
  useLayoutEffect(() => {
    const { description, canonical, noindex } = routeMeta(pathname, ready);
    setHeadTag('meta[name="description"]', 'meta', { name: 'description', content: description });
    setHeadTag('meta[name="robots"]', 'meta', noindex ? { name: 'robots', content: 'noindex' } : null);
    setHeadTag('link[rel="canonical"]', 'link', canonical ? { rel: 'canonical', href: canonical } : null);
  }, [pathname, ready]);
  return null;
}

// Every public route gets the short entrance on navigation.
export function isDiscoveryEntrance(pathname) {
  return pathname !== '/' && !pathname.startsWith('/admin');
}

// Form field
function Field({ label, error, hint, children, id }) {
  const autoId = useId();
  const fieldId = id || autoId;
  const child = Children.only(children);
  return (
    <div className={cx('field', error && 'has-error')}>
      <label htmlFor={fieldId}>{label}</label>
      {cloneElement(child, {
        id: fieldId,
        'aria-invalid': error ? 'true' : undefined,
        'aria-describedby': error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined,
      })}
      {hint && !error && <p className="field__hint" id={`${fieldId}-hint`}>{hint}</p>}
      {error && <p className="field__error" id={`${fieldId}-err`}><AlertCircle size={14} aria-hidden="true" /> {error}</p>}
    </div>
  );
}

// The calendar beside a form's date boxes: marks the best months of the places being visited.
function PlaceCalendar({ placeIds = [], ...rest }) {
  const places = placeIds.map(getDestination).filter(Boolean);
  const best = sharedBestMonths(places);
  const one = places.length === 1 ? places[0] : null;
  let note = '';
  if (one) note = best.length ? one.bestMonths : one.bestMonths && `Season: ${one.bestMonths}`;
  else if (best.length) note = places.map((d) => d.name).join(', ');
  else if (places.some((d) => bestMonthsOf(d).length)) note = 'No single month is best for every place on this trip.';
  return <TripCalendar best={best} place={one?.name || ''} note={note} {...rest} />;
}

function NumberInput({ value, onChange, min = 0, step = 1, ...rest }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      className="form-control"
      min={min}
      step={step}
      value={value}
      onChange={(e) => onChange(e.target.value === '' ? '' : Math.max(min, toNumber(e.target.value, min)))}
      {...rest}
    />
  );
}

/** Move focus once per pathname change, leaving fragment navigation to its target. */
export function ScrollToTop() {
  const { pathname, hash, search } = useLocation();
  const previousPath = useRef(pathname);
  useEffect(() => {
    const changed = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (!changed || hash) return;

    window.scrollTo({ top: 0, behavior: 'auto' });
    const main = document.getElementById('main');
    if (!main) return;
    const dialogSelector = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';
    const hasDialog = () => Boolean(document.querySelector(dialogSelector));
    if (hasDialog()) return;

    let observer;
    let timer;
    let stopped = false;
    const stop = () => {
      stopped = true;
      observer?.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener('focusin', stop, true);
      document.removeEventListener('pointerdown', stop, true);
      document.removeEventListener('keydown', stop, true);
    };
    const focusHeading = () => {
      if (stopped || !main.isConnected || hasDialog()) {
        stop();
        return;
      }
      const heading = Array.from(main.querySelectorAll('h1')).find((node) => {
        if (node.closest('[hidden], [inert], [aria-hidden="true"], [aria-busy="true"], dialog, [role="dialog"], [role="alertdialog"]')) return false;
        const style = window.getComputedStyle(node);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (!heading) return;
      stop();
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    };
    focusHeading();
    if (stopped) return;
    observer = new MutationObserver(focusHeading);
    observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden', 'aria-busy', 'class', 'style'] });
    document.addEventListener('focusin', stop, true);
    document.addEventListener('pointerdown', stop, true);
    document.addEventListener('keydown', stop, true);
    timer = window.setTimeout(stop, 5000);
    return stop;
  }, [pathname, hash, search]);
  return null;
}

// Global Shell & Layout

const DEFAULT_PROFILE = { signedIn: false, name: '', email: '', joinedAt: null };
const DEFAULT_PREFERENCES = { homeCity: 'islamabad', interests: [], pace: 'moderate' };
export const AppContext = createContext(null);
// Exported so the admin area, which lives outside this module
export const useApp = () => useContext(AppContext);

// App state provider
function AppProvider({ children }) {
  const [localFavoritesRaw, setFavorites] = usePersistentState('favorites', [], isStringArray);
  const [collections, setCollections] = usePersistentState('collections', [], validCollections);
  const [localTrips, setLocalTrips] = usePersistentState('trips', [], validTrips);
  // Server-backed trips/favourites — populated from the database once a real session exists
  const [serverTrips, setServerTrips] = useState([]);
  const [serverFavoriteSlugs, setServerFavoriteSlugs] = useState([]);
  const [tripsStatus, setTripsStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  // Whether this device has already been offered the one-time guest-data import prompt
  const [guestImportHandled, setGuestImportHandled] = usePersistentState('guestImportHandled', false, (v) => typeof v === 'boolean');
  // Set only when a *real* import attempt leaves something behind unimported
  const [guestImportHasFailedItems, setGuestImportHasFailedItems] = usePersistentState('guestImportHasFailedItems', false, (v) => typeof v === 'boolean');
  const [importPrompt, setImportPrompt] = useState(null); // null | { stage: 'offer' } | { stage: 'done', summary }
  const [importBusy, setImportBusy] = useState(false);
  const [comparisonRaw, setComparison] = usePersistentState('comparison', [], (v) => isStringArray(v) && v.length <= 3);
  const [visitedRaw, setVisited] = usePersistentState('visited', [], isStringArray);
  const [recentRaw, setRecent] = usePersistentState('recent', [], isStringArray);
  // Membership is real, account-bound, server-verified entitlement data — never anything stored on this device.
  const [membershipData, setMembershipData] = useState(null);
  const [preferences, setPreferences] = usePersistentState('preferences', DEFAULT_PREFERENCES, isObject);

  // Real authentication state. authUser is the server's own record of who's signed in
  const [authUser, setAuthUser] = useState(null);
  const [authStatus, setAuthStatus] = useState('loading'); // 'loading' | 'ready'

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const finish = () => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      setAuthStatus('ready');
    };
    // Keep the established guest fallback on a rejected or timed-out session probe
    const timeout = window.setTimeout(() => { finish(); controller.abort(); }, 10000);
    authApi.getCurrentUser({ signal: controller.signal })
      .then((user) => { if (active) setAuthUser(user); })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        console.error('[Explore Pakistan] failed to restore session', err);
      })
      .finally(finish);
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, []);

  // Remembered so the next visit's boot can tell whether the front page will be the ride (see warmRide).
  useEffect(() => { if (authStatus === 'ready') storage.write('session:hint', Boolean(authUser)); }, [authUser, authStatus]);

  const refreshMembership = useCallback(() => {
    if (!authUser) { setMembershipData(null); return Promise.resolve(null); }
    return membershipsApi.getMyMembership()
      .then((data) => { setMembershipData(data); return data; })
      .catch((err) => { console.error('[Explore Pakistan] failed to load membership', err); return null; });
  }, [authUser]);

  useEffect(() => {
    if (!authUser) { setMembershipData(null); return undefined; }
    const controller = new AbortController();
    membershipsApi.getMyMembership({ signal: controller.signal })
      .then((data) => setMembershipData(data))
      .catch((err) => { if (err.name !== 'AbortError') console.error('[Explore Pakistan] failed to load membership', err); });
    return () => controller.abort();
  }, [authUser]);

  // Derived, read-only view the rest of the app renders from
  const profile = useMemo(() => (
    authUser
      ? { signedIn: true, ownerKey: authUser.id || authUser._id || authUser.email, name: authUser.name, email: authUser.email, joinedAt: authUser.createdAt, emailVerified: authUser.emailVerified, role: authUser.role }
      : { ...DEFAULT_PROFILE }
  ), [authUser]);

  const signIn = useCallback(async (credentials) => {
    const user = await authApi.login(credentials);
    setAuthUser(user);
    return user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      // Always clear locally, even if the request itself failed — the user asked to sign out and the UI should reflect that
      setAuthUser(null);
    }
  }, []);

  // Signing in or out swaps the whole page, so the new one always opens at its top, wherever the button was.
  const signedInNow = Boolean(authUser);
  const lastSignedIn = useRef(signedInNow);
  useLayoutEffect(() => {
    if (lastSignedIn.current === signedInNow) return;
    lastSignedIn.current = signedInNow;
    const top = () => { window.__lenis?.scrollTo(0, { immediate: true, force: true }); window.scrollTo(0, 0); };
    top();
    requestAnimationFrame(top);
  }, [signedInNow]);

  const updateAuthProfile = useCallback(async (patch) => {
    const user = await authApi.updateMe(patch);
    setAuthUser(user);
    return user;
  }, []);
  const [packing, setPacking] = usePersistentState('packing', null, (v) => v === null || (isObject(v) && Array.isArray(v.items)));
  const [storyBookmarks, setStoryBookmarks] = usePersistentState('stories', [], isStringArray);
  const [toasts, setToasts] = useState([]);
  // The active concierge conversation is request-scoped UI state only, same as the backend
  const [conversation, setConversation] = useState({ messages: [], pendingSend: null });
  const [tripPicker, setTripPicker] = useState(null);
  const [collectionPicker, setCollectionPicker] = useState(null);
  const [conciergeOpen, setConciergeOpen] = useState(false);

  // Drop IDs that no longer exist in the catalogue (treat storage as untrusted).
  const known = (ids) => ids.filter((id) => getDestination(id));
  // A signed-in user's trips/favourites always come from the server — real persistence, available on any device
  const trips = profile.signedIn ? serverTrips : localTrips;
  const favoritesRaw = profile.signedIn ? serverFavoriteSlugs : localFavoritesRaw;
  const favorites = useMemo(() => known(favoritesRaw), [favoritesRaw]);
  const comparison = useMemo(() => known(comparisonRaw), [comparisonRaw]);
  const visited = useMemo(() => known(visitedRaw), [visitedRaw]);
  const recent = useMemo(() => known(recentRaw), [recentRaw]);
  // The real, server-verified plan — a guest, or a signed-in user whose membership fetch hasn't resolved yet
  const plan = getPlan(membershipData?.plan?.id || 'explorer');

  const notify = useCallback((text, opts = {}) => {
    const id = uid('toast');
    setToasts((t) => [...t.filter((x) => !opts.group || x.group !== opts.group).slice(-1), { id, text, ...opts }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || 4200);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // Load the signed-in user's real trips/favourites the moment a session is confirmed, and drop them again on sign-out.
  useEffect(() => {
    if (!authUser) {
      setServerTrips([]);
      setServerFavoriteSlugs([]);
      setTripsStatus('idle');
      return;
    }
    const controller = new AbortController();
    setTripsStatus('loading');
    Promise.all([
      tripsApi.listTrips({ signal: controller.signal }),
      favoritesApi.listFavoriteSlugs({ signal: controller.signal }),
    ]).then(([loadedTrips, loadedSlugs]) => {
      setServerTrips(loadedTrips);
      setServerFavoriteSlugs(loadedSlugs);
      setTripsStatus('ready');
    }).catch((err) => {
      if (err.name === 'AbortError') return;
      console.error('[Explore Pakistan] failed to load trips/favourites', err);
      setTripsStatus('error');
      notify('Could not load your saved trips. Check your connection and refresh.', { tone: 'warn' });
    });
    return () => controller.abort();
  }, [authUser, notify]);

  // Guest data migration: once a signed-in user's own server data has loaded, offer — once per device, not automatically
  useEffect(() => {
    if (profile.signedIn && tripsStatus === 'ready' && !guestImportHandled && (localTrips.length > 0 || localFavoritesRaw.length > 0)) {
      setImportPrompt({ stage: 'offer' });
    }
  }, [profile.signedIn, tripsStatus, guestImportHandled, localTrips.length, localFavoritesRaw.length]);

  const skipGuestImport = useCallback(() => {
    setGuestImportHandled(true);
    setImportPrompt(null);
  }, [setGuestImportHandled]);

  const runGuestImport = useCallback(async () => {
    setImportBusy(true);
    try {
      const tripsResult = localTrips.length
        ? await tripsApi.importTrips(localTrips)
        : { imported: [], skipped: [], failed: [] };

      const favoriteResults = await Promise.all(localFavoritesRaw.map((slug) => (
        favoritesApi.addFavorite(slug).then(() => ({ slug, ok: true })).catch(() => ({ slug, ok: false }))
      )));
      const addedSlugs = favoriteResults.filter((r) => r.ok).map((r) => r.slug);

      if (tripsResult.imported.length) {
        setServerTrips((prev) => [...tripsResult.imported.map((r) => r.trip), ...prev]);
      }
      if (addedSlugs.length) {
        setServerFavoriteSlugs((prev) => [...new Set([...prev, ...addedSlugs])]);
      }

      // Only drop the local copies the server actually now has a record of
      const handledTripIds = new Set([...tripsResult.imported, ...tripsResult.skipped].map((r) => r.sourceLocalId));
      setLocalTrips((prev) => prev.filter((t) => !handledTripIds.has(t.id)));
      setFavorites((prev) => prev.filter((slug) => !addedSlugs.includes(slug)));

      const favoritesFailed = favoriteResults.length - addedSlugs.length;
      setGuestImportHandled(true);
      // Only the account page's manual retry button reacts to this — never an automatic re-prompt
      setGuestImportHasFailedItems(tripsResult.failed.length > 0 || favoritesFailed > 0);
      setImportPrompt({
        stage: 'done',
        summary: {
          tripsImported: tripsResult.imported.length,
          tripsAlready: tripsResult.skipped.length,
          tripsFailed: tripsResult.failed.length,
          favoritesAdded: addedSlugs.length,
          favoritesFailed,
        },
      });
    } catch (err) {
      console.error('[Explore Pakistan] guest data import failed', err);
      notify('Could not import your saved trips — check your connection and try again.', { tone: 'warn' });
    } finally {
      setImportBusy(false);
    }
  }, [localTrips, localFavoritesRaw, setLocalTrips, setFavorites, setGuestImportHandled, setGuestImportHasFailedItems, notify]);

  // Toggles read the current state, update it, then notify.
  const toggleFavorite = useCallback((id) => {
    const d = getDestination(id);
    if (profile.signedIn) {
      const on = serverFavoriteSlugs.includes(id);
      setServerFavoriteSlugs((prev) => (on ? prev.filter((x) => x !== id) : [...prev.filter((x) => x !== id), id]));
      const request = on ? favoritesApi.removeFavorite(id) : favoritesApi.addFavorite(id);
      request.then(() => {
        notify(on ? `Removed ${d.name} from favourites` : `Saved ${d.name} to favourites`, on ? {} : { action: { label: 'View saved', to: '/saved' } });
      }).catch((err) => {
        console.error('[Explore Pakistan] failed to update favourite', err);
        setServerFavoriteSlugs((prev) => (on ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)));
        notify('Could not update your favourites — please try again.', { tone: 'warn' });
      });
      return;
    }
    const on = localFavoritesRaw.includes(id);
    setFavorites((prev) => (on ? prev.filter((x) => x !== id) : [...prev.filter((x) => x !== id), id]));
    notify(on ? `Removed ${d.name} from favourites` : `Saved ${d.name} to favourites`, on ? {} : { action: { label: 'View saved', to: '/saved' } });
  }, [profile.signedIn, serverFavoriteSlugs, localFavoritesRaw, setFavorites, notify]);

  const toggleCompare = useCallback((id, { announce = true } = {}) => {
    const d = getDestination(id);
    if (comparisonRaw.includes(id)) {
      setComparison((prev) => prev.filter((x) => x !== id));
      if (announce) notify(`Removed ${d.name} from comparison`);
    } else if (comparisonRaw.length >= 3) {
      notify('You can compare up to 3 places. Remove one to add another.', { tone: 'warn', action: { label: 'Open comparison', to: '/compare' } });
    } else {
      setComparison((prev) => [...prev.filter((x) => x !== id), id].slice(0, 3));
      if (announce) notify(`Added ${d.name} to comparison`, { group: 'compare', action: { label: 'Compare now', to: '/compare' } });
    }
  }, [comparisonRaw, setComparison, notify]);

  const toggleVisited = useCallback((id, { announce = true } = {}) => {
    const d = getDestination(id);
    const on = visitedRaw.includes(id);
    setVisited((prev) => (on ? prev.filter((x) => x !== id) : [...prev.filter((x) => x !== id), id]));
    if (announce) notify(on ? `${d.name} unmarked as visited` : `Stamped ${d.name} in your passport`, on ? {} : { action: { label: 'View passport', to: '/saved#passport' } });
  }, [visitedRaw, setVisited, notify]);

  const recordView = useCallback((id) => setRecent((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 8)), [setRecent]);

  // Trip actions. createTrip/deleteTrip/duplicateTrip are async so every caller can await the real
  const canCreateTrip = trips.length < plan.limits.trips;
  const pendingTripPatchesRef = useRef({});
  const tripPatchTimersRef = useRef({});
  const flushTripPatch = useCallback((id) => {
    const patch = pendingTripPatchesRef.current[id];
    delete pendingTripPatchesRef.current[id];
    delete tripPatchTimersRef.current[id];
    if (!patch) return;
    tripsApi.updateTrip(id, patch).catch((err) => {
      console.error('[Explore Pakistan] failed to save trip', err);
      notify('Could not save your last change — check your connection and try again.', { tone: 'warn' });
    });
  }, [notify]);

  const createTrip = useCallback(async (overrides = {}) => {
    if (trips.length >= plan.limits.trips) {
      notify(`${plan.name} includes up to ${plan.limits.trips} trip plans. Delete one or upgrade for unlimited plans.`, { tone: 'warn', action: { label: 'See plans', to: '/membership' } });
      return null;
    }
    if (profile.signedIn) {
      try {
        const trip = await tripsApi.createTrip(overrides);
        setServerTrips((prev) => [trip, ...prev]);
        return trip;
      } catch (err) {
        console.error('[Explore Pakistan] failed to create trip', err);
        notify('Could not create your trip — please try again.', { tone: 'warn' });
        return null;
      }
    }
    const trip = newTrip(overrides);
    setLocalTrips((prev) => [trip, ...prev]);
    return trip;
  }, [trips.length, plan, profile.signedIn, setLocalTrips, notify]);

  const updateTrip = useCallback((id, updater) => {
    if (profile.signedIn) {
      setServerTrips((prev) => prev.map((t) => {
        if (t.id !== id) return t;
        const patch = typeof updater === 'function' ? updater(t) : updater;
        pendingTripPatchesRef.current[id] = { ...pendingTripPatchesRef.current[id], ...patch };
        clearTimeout(tripPatchTimersRef.current[id]);
        tripPatchTimersRef.current[id] = setTimeout(() => flushTripPatch(id), 800);
        return { ...t, ...patch };
      }));
      return;
    }
    setLocalTrips((prev) => prev.map((t) => (t.id === id ? { ...t, ...(typeof updater === 'function' ? updater(t) : updater) } : t)));
  }, [profile.signedIn, setLocalTrips, flushTripPatch]);

  const deleteTrip = useCallback(async (id) => {
    if (profile.signedIn) {
      clearTimeout(tripPatchTimersRef.current[id]);
      delete tripPatchTimersRef.current[id];
      delete pendingTripPatchesRef.current[id];
      try {
        await tripsApi.deleteTrip(id);
      } catch (err) {
        console.error('[Explore Pakistan] failed to delete trip', err);
        notify('Could not delete the trip — please try again.', { tone: 'warn' });
        return;
      }
      setServerTrips((prev) => prev.filter((t) => t.id !== id));
      return;
    }
    setLocalTrips((prev) => prev.filter((t) => t.id !== id));
  }, [profile.signedIn, setLocalTrips, notify]);

  const duplicateTrip = useCallback(async (id) => {
    if (profile.signedIn) {
      try {
        const trip = await tripsApi.duplicateTrip(id);
        setServerTrips((prev) => [trip, ...prev]);
        return trip;
      } catch (err) {
        console.error('[Explore Pakistan] failed to duplicate trip', err);
        notify('Could not duplicate the trip — please try again.', { tone: 'warn' });
        return null;
      }
    }
    const src = trips.find((t) => t.id === id);
    if (!src) return null;
    return createTrip({
      ...JSON.parse(JSON.stringify(src)),
      id: uid('trip'),
      name: `${src.name} (copy)`,
      days: src.days.map((d) => ({ ...d, id: uid('day'), stops: d.stops.map((s) => ({ ...s, id: uid('stop') })) })),
      createdAt: new Date().toISOString(),
    });
  }, [profile.signedIn, trips, createTrip, notify]);

  const addStops = useCallback((tripId, dayIndex, destinationIds) => {
    updateTrip(tripId, (t) => {
      const days = t.days.length ? [...t.days] : [newDay()];
      const idx = Math.min(Math.max(0, dayIndex), days.length - 1);
      days[idx] = { ...days[idx], stops: [...days[idx].stops, ...destinationIds.map((destinationId) => ({ id: uid('stop'), destinationId, note: '' }))] };
      return { days };
    });
  }, [updateTrip]);
  const requestAddToTrip = useCallback((destinationIds) => setTripPicker({ destinationIds: [].concat(destinationIds) }), []);

  /* Collections */
  const createCollection = useCallback((name, destinationIds = []) => {
    if (collections.length >= plan.limits.collections) {
      notify(`${plan.name} includes up to ${plan.limits.collections} collections. Upgrade for unlimited collections.`, { tone: 'warn', action: { label: 'See plans', to: '/membership' } });
      return null;
    }
    const col = { id: uid('col'), name: name.trim() || 'New collection', destinationIds };
    setCollections((prev) => [...prev, col]);
    return col;
  }, [collections.length, plan, setCollections, notify]);
  const renameCollection = useCallback((id, name) => setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c))), [setCollections]);
  const deleteCollection = useCallback((id) => setCollections((prev) => prev.filter((c) => c.id !== id)), [setCollections]);
  const toggleInCollection = useCallback((colId, destId) => setCollections((prev) => prev.map((c) => (c.id !== colId ? c : {
    ...c, destinationIds: c.destinationIds.includes(destId) ? c.destinationIds.filter((x) => x !== destId) : [...c.destinationIds, destId],
  }))), [setCollections]);

  const toggleStoryBookmark = useCallback((id) => {
    const on = storyBookmarks.includes(id);
    setStoryBookmarks((prev) => (on ? prev.filter((x) => x !== id) : [...prev.filter((x) => x !== id), id]));
    notify(on ? 'Story removed from your reading list' : 'Story saved to your reading list', on ? {} : { action: { label: 'View saved', to: '/saved' } });
  }, [storyBookmarks, setStoryBookmarks, notify]);

  // The journey sound (utils/rideSound.js): synthesised, on by default, following the homepage ride.
  const [ambientSound, setAmbientSound] = useState(rideSound.status);
  useEffect(() => rideSound.subscribe(setAmbientSound), []);
  const toggleAmbient = useCallback(() => { rideSound.toggle(); }, []);
  useEffect(() => () => rideSound.stop(), []);

  const value = {
    favorites, toggleFavorite, comparison, toggleCompare, setComparison, visited, toggleVisited, recent, recordView,
    trips, tripsStatus, canCreateTrip, createTrip, updateTrip, deleteTrip, duplicateTrip, addStops, requestAddToTrip,
    collections, createCollection, renameCollection, deleteCollection, toggleInCollection, setCollectionPicker,
    profile, authStatus, signIn, signOut, updateAuthProfile,
    preferences, setPreferences, plan, membershipData, refreshMembership, packing, setPacking, storyBookmarks, toggleStoryBookmark,
    conversation, setConversation, conciergeOpen, setConciergeOpen, ambientSound, toggleAmbient, notify, storageAvailable: storage.available,
    importPrompt, importBusy, runGuestImport, skipGuestImport, guestImportHasFailedItems,
    guestTripsCount: localTrips.length, guestFavoritesCount: localFavoritesRaw.length,
  };
  return (
    <AppContext.Provider value={value}>
      {children}
      <TripPickerDialog picker={tripPicker} onClose={() => setTripPicker(null)} />
      <CollectionPickerDialog destinationId={collectionPicker} onClose={() => setCollectionPicker(null)} />
      <GuestImportDialog />
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

function ToastRegion({ toasts, onDismiss }) {
  const navigate = useNavigate();
  return (
    <div className="toast-region" role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className={cx('toast-card', t.tone && `toast-card--${t.tone}`)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.22 }}>
            {t.tone === 'warn' ? <AlertCircle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
            <span>{t.text}</span>
            {t.action && <button type="button" className="toast-card__action" onClick={() => { onDismiss(t.id); navigate(t.action.to); }}>{t.action.label}</button>}
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => onDismiss(t.id)} aria-label="Dismiss notification"><X size={16} aria-hidden="true" /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// Guest-data import prompt.
function GuestImportDialog() {
  const { importPrompt, importBusy, runGuestImport, skipGuestImport, guestTripsCount, guestFavoritesCount } = useApp();
  if (!importPrompt) return null;

  if (importPrompt.stage === 'done') {
    const s = importPrompt.summary;
    const failedAny = s.tripsFailed > 0 || s.favoritesFailed > 0;
    return (
      <Modal open onClose={skipGuestImport} title="Import complete" footer={<button type="button" className="btn btn-primary" onClick={skipGuestImport} data-autofocus>Done</button>}>
        <ul className="list-unstyled mb-0">
          {s.tripsImported > 0 && <li>Imported {s.tripsImported} trip{s.tripsImported === 1 ? '' : 's'}.</li>}
          {s.tripsAlready > 0 && <li>{s.tripsAlready} trip{s.tripsAlready === 1 ? '' : 's'} already in your account.</li>}
          {s.favoritesAdded > 0 && <li>Added {s.favoritesAdded} saved place{s.favoritesAdded === 1 ? '' : 's'}.</li>}
          {failedAny && <li className="text-danger-soft">{s.tripsFailed + s.favoritesFailed} item{(s.tripsFailed + s.favoritesFailed) === 1 ? '' : 's'} couldn’t be imported and {(s.tripsFailed + s.favoritesFailed) === 1 ? "was" : "were"} kept on this device — you can try again later.</li>}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal open onClose={skipGuestImport} title="Bring your saved trips along?" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={skipGuestImport} disabled={importBusy}>Not now</button>
        <button type="button" className="btn btn-primary" onClick={runGuestImport} disabled={importBusy} data-autofocus>{importBusy ? 'Importing…' : 'Import to my account'}</button>
      </>
    }>
      <p>
        This browser has {guestTripsCount > 0 && <>{guestTripsCount} trip{guestTripsCount === 1 ? '' : 's'}</>}
        {guestTripsCount > 0 && guestFavoritesCount > 0 && ' and '}
        {guestFavoritesCount > 0 && <>{guestFavoritesCount} saved place{guestFavoritesCount === 1 ? '' : 's'}</>} saved from before you signed in.
        Import them to your account so they’re there on any device, or leave them on this device only.
      </p>
    </Modal>
  );
}

// Trip picker
function TripPickerDialog({ picker, onClose }) {
  const { trips, createTrip, addStops, notify } = useApp();
  const navigate = useNavigate();
  const [tripId, setTripId] = useState('');
  const [dayIndex, setDayIndex] = useState(0);
  useEffect(() => { if (picker) { setTripId(trips[0]?.id || ''); setDayIndex(0); } }, [picker]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = (picker?.destinationIds || []).map((id) => getDestination(id)?.name).filter(Boolean).join(', ');
  const trip = trips.find((t) => t.id === tripId);

  const confirm = () => {
    if (!trip) return;
    addStops(trip.id, dayIndex, picker.destinationIds);
    notify(`Added ${names} to ${trip.name}, day ${dayIndex + 1}`, { action: { label: 'Open trip', to: `/plan/${trip.id}` } });
    onClose();
  };
  const startNew = async () => {
    const ids = picker.destinationIds;
    const first = getDestination(ids[0]);
    const created = await createTrip({
      name: ids.length === 1 ? `${first.name} trip` : 'My Pakistan trip',
      days: Array.from({ length: Math.max(ids.length, first?.durationDays[0] || 3) }, (_, i) => ({ id: uid('day'), notes: '', stops: ids[i] ? [{ id: uid('stop'), destinationId: ids[i], note: '' }] : [] })),
    });
    if (created) { notify(`Created “${created.name}”`); onClose(); navigate(`/plan/${created.id}`); }
  };

  return (
    <Modal open={Boolean(picker)} onClose={onClose} title="Add to a trip" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={startNew}><Plus size={16} aria-hidden="true" /> Start a new trip</button>
        <button type="button" className="btn btn-primary" onClick={confirm} disabled={!trip}>Add to trip</button>
      </>
    }>
      <p className="muted">Adding <strong>{names}</strong>.</p>
      {trips.length ? (
        <div className="row g-3">
          <div className="col-sm-7">
            <Field label="Trip">
              <select className="form-select" value={tripId} onChange={(e) => { setTripId(e.target.value); setDayIndex(0); }} data-autofocus>
                {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-sm-5">
            <Field label="Day">
              <select className="form-select" value={dayIndex} onChange={(e) => setDayIndex(Number(e.target.value))}>
                {(trip?.days || []).map((d, i) => <option key={d.id} value={i}>Day {i + 1}</option>)}
              </select>
            </Field>
          </div>
        </div>
      ) : (
        <p>You don’t have any trips yet. Start one with this place and keep adding as you explore.</p>
      )}
    </Modal>
  );
}

function CollectionPickerDialog({ destinationId, onClose }) {
  const { collections, toggleInCollection, createCollection, notify } = useApp();
  const [name, setName] = useState('');
  const d = destinationId && getDestination(destinationId);
  const create = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const col = createCollection(name, [destinationId]);
    if (col) { notify(`Created “${col.name}” with ${d.name}`); setName(''); }
  };
  return (
    <Modal open={Boolean(d)} onClose={onClose} title={d ? `Save ${d.name} to a collection` : 'Save to a collection'}>
      {collections.length > 0 && (
        <ul className="check-list">
          {collections.map((c) => (
            <li key={c.id}>
              <label className="check-row">
                <input type="checkbox" className="form-check-input" checked={c.destinationIds.includes(destinationId)} onChange={() => toggleInCollection(c.id, destinationId)} />
                <span>{c.name}</span>
                <span className="muted small ms-auto">{c.destinationIds.length} places</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={create} className="inline-form">
        <Field label="New collection name">
          <input className="form-control" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spring 2027 ideas" maxLength={60} data-autofocus={!collections.length || undefined} />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Create</button>
      </form>
    </Modal>
  );
}

const NAV_LINKS = [
  { to: '/explore', label: 'Explore' },
  { to: '/partners?type=accommodation', label: 'Find stays' },
  { to: '/map', label: 'Map' },
  { to: '/stories', label: 'Stories' },
  { to: '/membership', label: 'Membership' },
  { to: '/contact', label: 'Contact' },
];

// WhatsAppMark defined above

function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="Explore Pakistan home">
      <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true" focusable="false">
        <path d="M2 26 14 6l7 11 4-6 13 15Z" fill="currentColor" opacity=".9" />
        <circle cx="31" cy="6" r="3.2" className="wordmark__sun" />
      </svg>
      <span>Explore <em>Pakistan</em></span>
    </Link>
  );
}

const phase14Notes = { who: '', promise: null, startedAt: 0, count: 0, subs: new Set() };
function phase14NotesEmit() { phase14Notes.subs.forEach((fn) => fn(phase14Notes.count)); }
function phase14NotesSet(n) { phase14Notes.count = Math.max(0, Number(n) || 0); phase14NotesEmit(); }
function phase14NotesInvalidate(who, updateCount) {
  if (phase14Notes.who !== who) return;
  phase14Notes.promise = null; phase14Notes.startedAt = 0;
  phase14NotesSet(updateCount(phase14Notes.count));
}
const phase14PendingNotes = new Map();
const PHASE14_ALL_NOTES = Symbol("all notifications");
// A pending operation is shared across remounts of the same owner panel.
function phase14BeginNoteMutation(who, id) {
  if (!who) return null;
  let pending = phase14PendingNotes.get(who);
  if (!pending) { pending = new Map(); phase14PendingNotes.set(who, pending); }
  if (pending.has(id) || pending.has(PHASE14_ALL_NOTES) || (id === PHASE14_ALL_NOTES && pending.size)) return null;
  let release;
  const done = new Promise((resolve) => { release = resolve; });
  pending.set(id, done);
  return () => {
    if (pending.get(id) === done) pending.delete(id);
    if (!pending.size && phase14PendingNotes.get(who) === pending) phase14PendingNotes.delete(who);
    release();
  };
}
function phase14WaitNoteMutations(who) {
  const pending = phase14PendingNotes.get(who);
  return pending?.size ? Promise.all([...pending.values()]) : null;
}
function phase14NotesReset() { phase14Notes.who = ''; phase14Notes.promise = null; phase14Notes.startedAt = 0; if (phase14Notes.count) phase14NotesSet(0); }
// One shared notifications request per visit: the header badge and the account panel reuse the same in-flight or
function phase14NotesLoad(who, maxAge) {
  const s = phase14Notes;
  if (who && s.who && s.who !== who) phase14NotesReset();
  if (who) s.who = who;
  if (s.promise && Date.now() - s.startedAt < maxAge) return s.promise;
  const p = Promise.resolve().then(() => notificationsApi.listNotifications({ page: 1, limit: 20 }));
  s.promise = p;
  s.startedAt = Date.now();
  p.then((data) => { if (s.promise === p) phase14NotesSet(data && data.unreadCount); }, () => { if (s.promise === p) s.promise = null; });
  return p;
}
function phase14UseUnread(signedIn, who, pathname) {
  const [count, setCount] = useState(() => phase14Notes.count);
  useEffect(() => {
    if (!signedIn) { phase14NotesReset(); setCount(0); return undefined; }
    phase14Notes.subs.add(setCount);
    setCount(phase14Notes.count);
    phase14NotesLoad(who, pathname.startsWith('/account') ? 2000 : 60000).catch(() => {});
    return () => { phase14Notes.subs.delete(setCount); };
  }, [signedIn, who, pathname]);
  return signedIn && phase14Notes.who === who ? count : 0;
}

// The signed-in avatar opens a short account panel, so signing out is one step from any page.
function AccountMenu({ unread = 0 }) {
  const { profile, signOut, notify } = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const leave = async () => {
    setOpen(false);
    await signOut();
    notify('Signed out');
    navigate('/', { replace: true });
  };
  return (
    <div className="account-menu d-none d-md-block" ref={wrapRef} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={buttonRef} type="button" className="icon-btn" aria-expanded={open} aria-controls={panelId} aria-label={`Account: ${profile.name}${unread > 0 ? `, ${unread} unread notifications` : ''}`} onClick={() => setOpen((o) => !o)}>
        <span className="avatar-initial">{(profile.name || '?').slice(0, 1).toUpperCase()}</span>
        {unread > 0 && <span className="account-menu__dot" aria-hidden="true" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            className="account-menu__panel"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: reduce ? 0.12 : 0.2, ease: MOTION.ease }}
          >
            <p className="account-menu__who"><strong>{profile.name}</strong>{profile.email && <span>{profile.email}</span>}</p>
            <nav aria-label="Account">
              <Link to="/account">Your account <ChevronRight size={16} aria-hidden="true" /></Link>
              <Link to="/account#notifications">Notifications{unread > 0 ? ` (${unread > 99 ? '99+' : unread})` : ''} <ChevronRight size={16} aria-hidden="true" /></Link>
              <Link to="/plan">Your trips <ChevronRight size={16} aria-hidden="true" /></Link>
              <Link to="/saved">Saved & passport <ChevronRight size={16} aria-hidden="true" /></Link>
              <button type="button" onClick={() => { setOpen(false); window.dispatchEvent(new Event(GUIDE_EVENT)); }}>Take the tour <ChevronRight size={16} aria-hidden="true" /></button>
            </nav>
            <button type="button" className="account-menu__out" onClick={leave}><LogOut size={16} aria-hidden="true" /> Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SiteHeader({ onSearch, catalogReady }) {
  const { pathname } = useLocation();
  const { profile, authStatus, comparison, signOut, notify } = useApp();
  const scrolled = useScrolled();
  const [menuOpen, setMenuOpen] = useState(false);
  const overHero = (pathname === '/' || pathname === '/ride') && !scrolled;
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const menuButtonRef = useRef(null);
  const menuRouteFocus = useRef(null);
  // ScrollToTop deliberately skips route focus while a dialog exits.
  useEffect(() => {
    const pending = menuRouteFocus.current;
    if (!pending || menuOpen || pathname === pending.from) return;
    menuRouteFocus.current = null;
    if (pathname !== pending.to || Date.now() - pending.started > 5000) return;
    let observer, timer, stopped = false;
    const stop = () => {
      stopped = true;
      observer?.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', stop, true);
      document.removeEventListener('keydown', stop, true);
    };
    const finish = () => {
      if (stopped || document.querySelector('.mobile-menu[role="dialog"]')) return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) { stop(); return; }
      const main = document.getElementById('main');
      const active = document.activeElement;
      if (!main || main.contains(active)) { stop(); return; }
      if (active && active !== document.body && active !== document.documentElement && active !== menuButtonRef.current) { stop(); return; }
      const heading = Array.from(main.querySelectorAll('h1')).find(node => {
        if (node.closest('[hidden], [inert], [aria-hidden="true"], [aria-busy="true"]')) return false;
        const style = window.getComputedStyle(node);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (!heading) return;
      stop();
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    };
    observer = new MutationObserver(finish);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden', 'aria-busy', 'class', 'style'] });
    document.addEventListener('pointerdown', stop, true);
    document.addEventListener('keydown', stop, true);
    timer = window.setTimeout(stop, 5000);
    finish();
    return stop;
  }, [pathname, menuOpen]);
  const followMenuLink = (event, to) => {
    const target = to.split(/[?#]/)[0];
    menuRouteFocus.current = !event.defaultPrevented && event.button === 0 &&
      !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
      !to.includes('#') && target !== pathname
      ? { from: pathname, to: target, started: Date.now() } : null;
    closeMenu();
  };

  const unread = phase14UseUnread(Boolean(profile.signedIn), profile.ownerKey, pathname);
  // The header morphs: a full-width strip at the top of a page, a floating board once the page scrolls.
  const [pointed, setPointed] = useState(null);
  const current = NAV_LINKS.find((l) => { const base = l.to.split('?')[0]; return pathname === base || pathname.startsWith(`${base}/`); })?.to || null;
  const plateAt = pointed || current;
  const reducePlate = useMediaQuery('(prefers-reduced-motion: reduce)');
  return (
    <header className={cx('site-header', overHero ? 'site-header--over' : 'site-header--solid', scrolled && 'is-float')}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="site-header__inner">
        <Wordmark />
        <nav className="site-nav" aria-label="Main" onMouseLeave={() => setPointed(null)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPointed(null); }}>
          {NAV_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className="site-nav__link" onMouseEnter={() => setPointed(l.to)} onFocus={() => setPointed(l.to)}>
              {plateAt === l.to && <motion.span layoutId="site-nav-plate" className="site-nav__plate" aria-hidden="true" transition={reducePlate ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40, mass: .8 }} />}
              <span className="site-nav__text">{l.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="site-header__actions">
          <button type="button" className="icon-btn" onClick={onSearch} disabled={!catalogReady} aria-label="Search destinations and stories" title="Search ( / )"><Search size={20} aria-hidden="true" /></button>
          {catalogReady && comparison.length > 0 && (
            <Link to="/compare" className="icon-btn icon-btn--badge d-none d-md-inline-flex" aria-label={`Compare ${comparison.length} places`}>
              <Scale size={20} aria-hidden="true" /><span className="badge-dot">{comparison.length}</span>
            </Link>
          )}
          {profile.signedIn && (<Link to='/account#notifications' className='icon-btn icon-btn--badge site-header__bell d-none d-md-inline-flex' aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}><Bell size={20} aria-hidden='true' />{unread > 0 && <span className='badge-dot' aria-hidden='true'>{unread > 99 ? '99+' : unread}</span>}</Link>)}
          {profile.signedIn ? <AccountMenu unread={unread} /> : (
            <Link to="/account" className="icon-btn d-none d-md-inline-flex" aria-label={authStatus === 'loading' ? 'Account' : 'Sign in or create a profile'}>
              <User size={20} aria-hidden="true" />
            </Link>
          )}
          <Link to="/plan" className="btn btn-accent d-none d-lg-inline-flex">Plan a trip</Link>
          <button type="button" className="icon-btn d-lg-none" ref={menuButtonRef} onClick={() => { menuRouteFocus.current = null; setMenuOpen(true); }} aria-label="Open menu" aria-expanded={menuOpen}><Menu size={22} aria-hidden="true" /></button>
        </div>
      </div>
      <Modal open={menuOpen} onClose={closeMenu} title="Menu" variant="side" className="mobile-menu">
        <nav aria-label="Mobile">
          <ul className="mobile-menu__list">
            {[
              { id: 'discover', title: 'Discover', links: [{ to: '/', label: 'Home' }, { to: '/ride', label: 'Ride the Indus line' }, ...NAV_LINKS.slice(0, 4), { to: '/quiz', label: 'Quiz me' }] },
              { id: 'plan', title: 'Plan', links: [{ to: '/plan', label: 'Plan a trip' }, { to: '/concierge', label: 'Travel concierge' }, { to: '/toolkit', label: 'Travel toolkit' }, { to: '/compare', label: `Compare${comparison.length ? ` (${comparison.length})` : ''}` }] },
              { id: 'you', title: 'You and support', links: [{ to: '/saved', label: 'Saved & passport' }, { to: '/account', label: authStatus === 'loading' ? 'Account' : profile.signedIn ? 'Your account' : 'Sign in' }, ...(profile.signedIn ? [{ to: '/account#notifications', label: unread > 0 ? `Notifications (${unread})` : 'Notifications' }] : []), ...NAV_LINKS.slice(4)] },
            ].map((group) => (
              <li key={group.id} className="mobile-menu__group">
                <h3 id={`mobile-menu-${group.id}`}>{group.title}</h3>
                <ul aria-labelledby={`mobile-menu-${group.id}`}>
                  {group.links.map((l) => (
                    <li key={l.to}><NavLink to={l.to} end={l.to === '/'} onClick={(event) => followMenuLink(event, l.to)}>{l.label}<ChevronRight size={18} aria-hidden="true" /></NavLink></li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </nav>
        {profile.signedIn && <button type="button" className="mobile-menu__signout" onClick={async () => { closeMenu(); await signOut(); notify('Signed out'); }}><LogOut size={18} aria-hidden="true" /> Sign out</button>}
        <ContourArt className="mobile-menu__contours" />
      </Modal>
    </header>
  );
}

// Search dialog
const SEARCH_ICONS = { Region: MapIcon, Category: Compass };
function SearchThumb({ item }) {
  const story = item.type === 'Story' && getStory(item.id);
  const image = story ? storyImage(story) : ['Destination', 'Popular'].includes(item.type) ? destinationMedia(item.id).hero : null;
  if (image) return <MediaImage image={image} alt="" className="search-result__thumb" eager sizes="84px" />;
  const Icon = SEARCH_ICONS[item.type] || MapPinned;
  return <span className="search-result__thumb search-result__thumb--sign"><Icon size={22} aria-hidden="true" /></span>;
}

function SearchDialog({ open, onClose }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  useEffect(() => { if (open) { setQuery(''); setActive(0); } }, [open]);
  const results = buildSearchResults(query);
  const suggestions = [
    ...['hunza', 'lahore', 'fairy-meadows', 'makli-thatta'].map(getDestination).filter(Boolean).map((d) => ({ type: 'Popular', id: d.id, label: d.name, sub: regionName(d.region), to: `/destinations/${d.id}` })),
    { type: 'Category', id: 'hidden', label: 'Hidden gems', sub: 'Lesser-known places', to: '/explore?hidden=1' },
    { type: 'Category', id: 'heritage', label: 'Heritage', sub: 'Forts, mosques and ancient cities', to: '/explore?category=heritage' },
  ];
  const items = query.trim() ? results : suggestions;
  const go = (item) => { onClose(); navigate(item.to); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[active]) go(items[active]);
      else if (query.trim()) { onClose(); navigate(`/explore?q=${encodeURIComponent(query.trim())}`); }
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Search" variant="full" className="search-dialog" hideTitle>
      <div className="search-dialog__box">
        <Search size={22} aria-hidden="true" />
        <input
          data-autofocus
          type="search"
          className="search-dialog__input"
          placeholder="Search places, regions, activities or stories"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
          aria-label="Search"
        />
      </div>
      <p className="search-dialog__meta">{query.trim() ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Try “lake”, “heritage” or “Sindh”'}</p>
      <ul className="search-results" id={listId} role="listbox" aria-label="Search results">
        {items.map((item, i) => (
          <li key={`${item.type}-${item.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
            <button type="button" className={cx('search-result', i === active && 'is-active')} onMouseEnter={() => setActive(i)} onClick={() => go(item)} tabIndex={-1}>
              <SearchThumb item={item} />
              <span className="search-result__type">{item.type}</span>
              <span className="search-result__label">{item.label}</span>
              <span className="search-result__sub">{item.sub}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {query.trim() && !results.length && (
        <EmptyState icon={Search} title="Nothing matches that yet" actions={<Link className="btn btn-primary" to="/explore" onClick={onClose}>Browse all places</Link>}>
          Try a region such as “Punjab”, an activity like “trekking”, or a broader word.
        </EmptyState>
      )}
    </Modal>
  );
}

const COMPACT_QUERY = '(max-width: 767.98px), (max-height: 500px)';
function useMediaQuery(query, fallback = false) {
  const [matches, setMatches] = useState(() => typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    if (media.addEventListener) { media.addEventListener('change', sync); return () => media.removeEventListener('change', sync); }
    media.addListener?.(sync);
    return () => media.removeListener?.(sync);
  }, [query]);
  return matches;
}
function useSaveData() {
  const [saveData, setSaveData] = useState(() => Boolean(navigator.connection?.saveData));
  useEffect(() => {
    const connection = navigator.connection;
    if (!connection) return undefined;
    const sync = () => setSaveData(Boolean(connection.saveData));
    sync();
    connection.addEventListener?.('change', sync);
    return () => connection.removeEventListener?.('change', sync);
  }, []);
  return saveData;
}

// Footer observer
function useFooterInView() {
  const [inView, setInView] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    const footer = document.querySelector('.site-footer');
    if (!footer || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: '0px 0px -40px 0px', threshold: 0 });
    io.observe(footer);
    return () => io.disconnect();
  }, [pathname]);
  return inView;
}

function ConciergeLauncher({ tucked, catalogReady }) {
  const { pathname } = useLocation();
  const { conciergeOpen, setConciergeOpen } = useApp();
  const closeConcierge = useCallback(() => setConciergeOpen(false), [setConciergeOpen]);
  // Hidden on the concierge page itself and on form-focused pages, where it would cover fields on phones.
  if (['/concierge', '/account', '/contact'].some((p) => pathname.startsWith(p))) return null;
  return (
    <>
      <button type="button" className={cx('concierge-launcher', tucked && 'is-tucked')} onClick={() => setConciergeOpen(true)} aria-label="Ask the concierge — open the travel concierge" tabIndex={tucked ? -1 : 0} aria-hidden={tucked || undefined}>
        <Compass size={22} aria-hidden="true" />
        <span className="concierge-launcher__tip" aria-hidden="true">Ask the concierge</span>
      </button>
      <Modal open={conciergeOpen} onClose={closeConcierge} title="Travel concierge" variant="side" className="concierge-drawer">
        <ConciergeChat compact catalogReady={catalogReady} onNavigate={() => setConciergeOpen(false)} />
      </Modal>
    </>
  );
}

function CompareTray({ tucked, inline = false }) {
  const { comparison: comparisonIds } = useApp();
  const comparison = comparisonIds.filter((id) => getDestination(id));
  const { pathname } = useLocation();
  if (!comparison.length || pathname === '/compare') return null;
  return (
    <Link to="/compare" className={cx('compare-tray', inline && 'compare-tray--inline', tucked && 'is-tucked')} tabIndex={tucked ? -1 : undefined} aria-hidden={tucked || undefined}>
      <Scale size={18} aria-hidden="true" />
      <span>Compare <strong>{comparison.length}</strong>/3</span>
    </Link>
  );
}

function FloatingWhatsApp({ tucked }) {
  const { pathname } = useLocation();
  if (['/concierge'].some((p) => pathname.startsWith(p))) return null;
  return (
    <a
      href={`https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hello Explore Pakistan! I would like to inquire about planning a trip.')}`}
      target="_blank"
      rel="noopener noreferrer"
      className={cx('whatsapp-float', tucked && 'is-tucked')}
      tabIndex={tucked ? -1 : undefined}
      aria-hidden={tucked || undefined}
      aria-label="Chat with Explore Pakistan on WhatsApp (0313 7813498)"
      title={`WhatsApp: ${CONTACT_WHATSAPP_DISPLAY}`}
    >
      <WhatsAppMark size={24} />
      <span className="whatsapp-float__tip" aria-hidden="true">WhatsApp: {CONTACT_WHATSAPP_DISPLAY}</span>
    </a>
  );
}

function SiteFooter() {
  const whatsappHref = `https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hello Explore Pakistan! I would like to inquire about planning a trip.')}`;
  const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Explore Pakistan Inquiry')}`;

  const footerRef = useRef(null);
  const wavesRef = useRef(null);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    if (import.meta.env.MODE === 'test' || typeof ResizeObserver !== 'function' || typeof IntersectionObserver !== 'function') return undefined;
    let handle = null;
    let cancelled = false;
    import('./components/footerWaves.js').then(({ mountFooterWaves }) => {
      if (cancelled || !wavesRef.current || !footerRef.current) return;
      handle = mountFooterWaves({ canvas: wavesRef.current, host: footerRef.current, reduceMotion });
    }).catch(() => {});
    return () => { cancelled = true; handle?.dispose(); };
  }, [reduceMotion]);

  return (
    <footer className="site-footer" ref={footerRef}>
      <canvas ref={wavesRef} className="site-footer__waves" aria-hidden="true" />
      <div className="container-wide site-footer__inner">
        <div className="site-footer__finale">
          <h2>Where will Pakistan take you next?</h2>
          <Link to="/plan" className="btn btn-board site-footer__cta">Start your itinerary <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
        <div className="row g-4 g-lg-5">
          <div className="col-lg-4">
            <Wordmark />
            <p className="site-footer__lead">A travel guide and planner for Pakistan — from the Karakoram to the Makran coast.</p>
            <p className="site-footer__note">Package prices are operators’ published starting rates, checked {formatDate(PRICE_SNAPSHOT_DATE)}. Always confirm the final price and availability with the operator.</p>
            <div className="site-footer__contact-direct">
              <span className="site-footer__contact-label">Explore Pakistan Support:</span>
              <div className="site-footer__contact-links site-footer__base-links">
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="site-footer__contact-pill site-footer__contact-pill--whatsapp" title={`WhatsApp: ${CONTACT_WHATSAPP_DISPLAY}`}>
                  <WhatsAppMark size={16} /> <span>{CONTACT_WHATSAPP_DISPLAY}</span>
                </a>
                <a href={mailtoHref} className="site-footer__contact-pill site-footer__contact-pill--email" title={`Email: ${CONTACT_EMAIL}`}>
                  <Mail size={16} /> <span>{CONTACT_EMAIL}</span>
                </a>
              </div>
              <Link to="/contact" className="site-footer__form-link">Contact form</Link>
            </div>
          </div>
          <div className="col-6 col-md-3 col-lg-2">
            <h3>Discover</h3>
            <ul>
              <li><Link to="/explore">All destinations</Link></li>
              <li><Link to="/map">Map</Link></li>
              <li><Link to="/stories">Stories</Link></li>
              <li><Link to="/partners">Partners & suppliers</Link></li>
              <li><Link to="/quiz">Quiz me</Link></li>
            </ul>
          </div>
          <div className="col-6 col-md-3 col-lg-2">
            <h3>Plan</h3>
            <ul>
              <li><Link to="/plan">Trip planner</Link></li>
              <li><Link to="/concierge">Travel concierge</Link></li>
              <li><Link to="/toolkit">Budget & packing</Link></li>
              <li><Link to="/packages">Tour rates</Link></li>
            </ul>
          </div>
          <div className="col-6 col-md-3 col-lg-2">
            <h3>You</h3>
            <ul>
              <li><Link to="/saved">Saved & passport</Link></li>
              <li><Link to="/compare">Compare</Link></li>
              <li><Link to="/membership">Membership</Link></li>
              <li><Link to="/account">Account</Link></li>
            </ul>
          </div>
          <div className="col-6 col-md-3 col-lg-2">
            <h3>About</h3>
            <ul>
              <li><Link to="/about">About & travel</Link></li>
              <li><Link to="/faq">FAQ</Link></li>
            </ul>
          </div>
        </div>
        <div className="site-footer__base">
          <span>© {new Date().getFullYear()} Explore Pakistan</span>
          <Link to="/credits" className="site-footer__credits">Photo credits</Link>
          <Link to="/privacy" className="site-footer__credits">Privacy</Link>
        </div>
      </div>
      <p className="site-footer__wordmark" aria-hidden="true">
        <span className="site-footer__wordmark-urdu" lang="ur">ایکسپلور پاکستان</span>
        <span className="site-footer__wordmark-en">Explore Pakistan</span>
      </p>
    </footer>
  );
}

/** Layout: header, routed page, footer, and global floating UI. */
/** One Lenis instance drives scroll for the whole app and feeds GSAP's ScrollTrigger; off for reduced motion. */
function useSmoothScroll(pathname) {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    if (reduce || typeof ResizeObserver !== 'function' || import.meta.env.MODE === 'test') return undefined;
    let lenis = null;
    let tick = null;
    let gsapRef = null;
    let cancelled = false;
    Promise.all([import('lenis'), import('gsap'), import('gsap/ScrollTrigger')]).then(([{ default: Lenis }, { gsap }, { ScrollTrigger }]) => {
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, anchors: true, autoRaf: false });
      lenis.on('scroll', ScrollTrigger.update);
      tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      gsapRef = gsap;
      window.__lenis = lenis;
      if (document.documentElement.classList.contains('is-boarding')) lenis.stop();
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (tick) gsapRef?.ticker.remove(tick);
      lenis?.destroy();
      if (window.__lenis === lenis) delete window.__lenis;
    };
  }, [reduce]);
  useEffect(() => { window.__lenis?.scrollTo(0, { immediate: true, force: true }); }, [pathname]);
}

// Page transitions: an internal link opens its page through a view transition.
function useViewTransitionLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    if (typeof document.startViewTransition !== 'function') return undefined;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduce?.matches) return;
      const a = e.target.closest?.('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-no-vt') || a.closest('[role="dialog"]')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname || /^\/(admin|api)(\/|$)/.test(url.pathname)) return;
      e.preventDefault();
      const root = document.documentElement;
      root.dataset.vt = 'page';
      const t = document.startViewTransition(() => { flushSync(() => navigate(url.pathname + url.search + url.hash)); });
      t.finished.finally(() => { delete root.dataset.vt; });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate]);
}

// A small yellow board that follows a fine pointer over anything marked data-cursor, naming what a click will do there.
function CursorTag() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let x = -100; let y = -100; let tx = -100; let ty = -100; let raf = 0; let label = '';
    const tick = () => {
      x += (tx - x) * 0.24; y += (ty - y) * 0.24;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.4 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e) => {
      tx = e.clientX; ty = e.clientY;
      const host = e.target.closest?.('[data-cursor]');
      // A button inside the card does something else, so the tag steps aside there.
      const next = host && !e.target.closest('button, input, select, textarea, label') ? host.getAttribute('data-cursor') : '';
      if (next !== label) {
        if (!label) { x = tx; y = ty; }
        label = next;
        if (next) el.firstChild.textContent = next;
        el.classList.toggle('is-on', Boolean(next));
      }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const leave = () => { label = ''; el.classList.remove('is-on'); };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('click', leave, true);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('pointermove', move); document.removeEventListener('click', leave, true); document.documentElement.removeEventListener('pointerleave', leave); };
  }, []);
  return <div ref={ref} className="cursor-tag" aria-hidden="true"><span /></div>;
}

function Layout({ children, catalogReady, chromeReady }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  useSmoothScroll(pathname);
  useViewTransitionLinks();
  // No entrance on the first paint of a visit; only after the pathname has changed.
  const entryPath = useRef(pathname);
  if (entryPath.current !== pathname) entryPath.current = null;
  const routeEnter = entryPath.current === null && catalogReady && isDiscoveryEntrance(pathname);
  const footerInView = useFooterInView();
  const compactTools = useMediaQuery(COMPACT_QUERY, true);
  const [toolsFocused, setToolsFocused] = useState(false);
  const { conciergeOpen, comparison, profile } = useApp();
  const inlineCompare = comparison.length > 0 && ['/quiz', '/saved', '/concierge'].includes(pathname);
  const inlineToolkit = pathname === '/toolkit';
  const tuckTools = footerInView && !compactTools && !toolsFocused && !conciergeOpen;
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (chromeReady && e.key === '/' && !['input', 'textarea', 'select'].includes(tag) && !e.target.isContentEditable) { e.preventDefault(); setSearchOpen(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [chromeReady]);
  return (
    <>
      <ScrollToTop />
      <SiteHeader catalogReady={chromeReady} onSearch={() => setSearchOpen(true)} />
      <main id="main" tabIndex={-1}>
        {/* Content stays readable from the first frame; the entrance is a brief CSS-only nudge. */}
        <div key={pathname} className={routeEnter ? 'route-enter' : undefined}>
          {children}
        </div>
      </main>
      <div className={cx('layout-tools no-print', inlineCompare && 'layout-tools--inline-compare', inlineToolkit && 'layout-tools--toolkit')} onFocusCapture={() => setToolsFocused(true)} onBlurCapture={(e) => setToolsFocused(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))}>
        {chromeReady && <CompareTray tucked={inlineCompare ? false : tuckTools} inline={inlineCompare} />}
        <FloatingWhatsApp tucked={inlineToolkit ? false : tuckTools} />
        {chromeReady && <ConciergeLauncher tucked={tuckTools} catalogReady={catalogReady} />}
      </div>
      <SiteFooter />
      {chromeReady && <SearchDialog open={searchOpen} onClose={closeSearch} />}
      <StationGuide signedIn={Boolean(profile.signedIn)} ready={chromeReady && catalogReady} blocked={searchOpen || conciergeOpen} />
      <CursorTag />
    </>
  );
}

// Home & Discovery Views

// Destination card
function DestinationCard({ destination: d, variant = 'grid', index, eager, extra }) {
  const { favorites, toggleFavorite, comparison, toggleCompare, requestAddToTrip, visited } = useApp();
  const fav = favorites.includes(d.id);
  const inCompare = comparison.includes(d.id);
  const price = lowestPrice(d.id);
  return (
    <article className={cx('dest-card', `dest-card--${variant}`)} data-cursor="Open guide">
      <div className="dest-card__media">
        <DestinationImage destination={d} eager={eager} />
        {index != null && <span className="dest-card__index" aria-hidden="true">{String(index).padStart(2, '0')}</span>}
        {d.hiddenGem && <span className="dest-card__flag"><Gem size={13} aria-hidden="true" /> Hidden gem</span>}
        {visited.includes(d.id) && <span className="dest-card__stamp" title="Visited"><BadgeCheck size={14} aria-hidden="true" /> Visited</span>}
      </div>
      <div className="dest-card__body">
        <p className="dest-card__meta">{regionName(d.region)} <span aria-hidden="true">/</span> <span className="coord">{formatCoords(d.coords)}</span></p>
        <h3 className="dest-card__title"><Link to={`/destinations/${d.id}`} className="stretched">{d.name}</Link></h3>
        <p className="dest-card__tagline">{d.tagline}</p>
        <div className="dest-card__chips">
          <Chip icon={Calendar}>{d.seasons.map((s) => labelOf(SEASONS, s)).join(', ')}</Chip>
          <Chip icon={Clock}>{durationLabel(d.durationDays)}</Chip>
        </div>
        {extra}
        <div className="dest-card__foot">
          {price != null ? (
            <p className="dest-card__price"><span>Tours from</span> <strong>{formatPkr(price)}</strong></p>
          ) : (
            <p className="dest-card__price dest-card__price--none">Self-planned</p>
          )}
          <div className="dest-card__actions">
            <button type="button" className={cx('icon-btn icon-btn--card', fav && 'is-on')} aria-pressed={fav} aria-label={fav ? `Remove ${d.name} from favourites` : `Save ${d.name} to favourites`} onClick={() => toggleFavorite(d.id)}>
              <Heart size={18} aria-hidden="true" fill={fav ? 'currentColor' : 'none'} />
            </button>
            <button type="button" className={cx('icon-btn icon-btn--card', inCompare && 'is-on')} aria-pressed={inCompare} aria-label={inCompare ? `Remove ${d.name} from comparison` : `Compare ${d.name}`} onClick={() => toggleCompare(d.id)}>
              <Scale size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn icon-btn--card" aria-label={`Add ${d.name} to a trip`} onClick={() => requestAddToTrip(d.id)}>
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** Package card with a source disclosure drawer. */
function PackageCard({ pkg, compact }) {
  const { plan } = useApp();
  const [params] = useSearchParams();
  const [open, setOpen] = useState(false);
  const member = memberPrice(pkg, plan.id);
  const dests = pkg.destinationIds.map(getDestination).filter(Boolean);
  // Lets "Sign in to continue" return here and reopen this exact package's modal afterward
  useEffect(() => {
    if (params.get('inquire') === pkg.id) setOpen(true);
  }, [params, pkg.id]);
  return (
    <article className={cx('pkg-card', compact && 'pkg-card--compact')} data-cursor="See the rate">
      {!compact && dests[0] && <div className="pkg-card__media"><DestinationImage destination={dests[0]} sizes="(max-width: 767px) 92vw, 420px" /></div>}
      <div className="pkg-card__top">
        <p className="pkg-card__operator">{pkg.operatorName}</p>
        <h3 className="pkg-card__title">{pkg.title}</h3>
        <p className="pkg-card__dests">{dests.map((d, i) => <Fragment key={d.id}>{i > 0 && ' + '}<Link to={`/destinations/${d.id}`}>{d.name}</Link></Fragment>)}</p>
      </div>
      <div className="pkg-card__stub"><PriceTag pkg={pkg} /></div>
      {member && (
        <p className="pkg-card__member"><Crown size={14} aria-hidden="true" /> {member.plan.name}: <s>{formatPkr(member.base)}</s> <strong>{formatPkr(member.price)}</strong> <span className="muted">(proposed member saving)</span></p>
      )}
      <dl className="pkg-card__facts">
        <div><dt><Clock size={14} aria-hidden="true" /> Duration</dt><dd>{pkg.durationLabel}</dd></div>
        <div><dt><Navigation size={14} aria-hidden="true" /> Departure</dt><dd>{pkg.departureContext}</dd></div>
      </dl>
      <p className="pkg-card__checked">Rate checked {formatDate(pkg.sourceCheckedAt)}. Confirm dates and availability with the operator.</p>
      <div className="pkg-card__actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}><Info size={16} aria-hidden="true" /> Price details</button>
        <ExternalA href={pkg.sourceUrl} className="btn btn-primary btn-sm">View operator details</ExternalA>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Price source and details" variant="side">
        <PackageDetails pkg={pkg} />
      </Modal>
    </article>
  );
}

function PackageDetails({ pkg }) {
  const { plan } = useApp();
  const member = memberPrice(pkg, plan.id);
  const eligible = pkg.membershipEligibility.map((id) => getPlan(id).name);
  return (
    <div className="pkg-details">
      <p className="eyebrow">{pkg.operatorName}</p>
      <h3>{pkg.title}</h3>
      <PriceTag pkg={pkg} size="lg" />
      <dl className="detail-list">
        <div><dt>Price type</dt><dd>{pkg.priceQualifier === 'starting-from' ? 'Advertised starting rate' : pkg.priceQualifier === 'fixed-published-rate' ? 'Published rate for the stated option' : 'Quote required'}</dd></div>
        <div><dt>Price basis</dt><dd>{PRICE_BASIS_LABEL[pkg.priceBasis]}</dd></div>
        <div><dt>Duration</dt><dd>{pkg.durationLabel}</dd></div>
        <div><dt>Departure</dt><dd>{pkg.departureContext}</dd></div>
        <div><dt>Source</dt><dd><ExternalA href={pkg.sourceUrl}>{pkg.sourceUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</ExternalA></dd></div>
        <div><dt>Checked</dt><dd>{formatDate(pkg.sourceCheckedAt)}</dd></div>
        <div><dt>Inclusions</dt><dd>{pkg.inclusions.length ? pkg.inclusions.join(', ') : 'Not listed with the rate — see the operator page.'}</dd></div>
        <div><dt>Exclusions</dt><dd>{pkg.exclusions.length ? pkg.exclusions.join(', ') : 'Not listed with the rate — ask the operator.'}</dd></div>
      </dl>
      <h4>Before you rely on this price</h4>
      <ul className="tick-list">{pkg.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="callout">
        <Crown size={18} aria-hidden="true" />
        <div>
          <strong>Membership</strong>
          {eligible.length ? (
            <p><InkText>{`Under Explore Pakistan’s proposed membership terms, ${eligible.join(' and ')} members would receive a saving on this starting rate.${member ? ` For your ${member.plan.name} plan: ${formatPkr(member.base)} − ${Math.round(member.rate * 100)}% (${formatPkr(member.discount)}) = ${formatPkr(member.price)}.` : ''} This is our programme, not an operator discount.`}</InkText></p>
          ) : <p><InkText>This package is not part of the proposed member savings.</InkText></p>}
        </div>
      </div>
      <div className="d-flex gap-2 flex-wrap mt-3">
        <ExternalA href={pkg.sourceUrl} className="btn btn-primary">View operator details</ExternalA>
        <Link to={`/plan?from=${pkg.destinationIds.join(',')}`} className="btn btn-ghost">Plan a similar trip</Link>
      </div>
      <hr className="my-4" />
      <BookingInquiryForm pkg={pkg} />
    </div>
  );
}

const phoneHint = (profile, method) => {
  const need = method === 'email' ? 'Optional' : 'Required for this contact method';
  return DEMO_ACCOUNTS.some((a) => a.email === profile.email) ? `${need}. Everyone shares this demo account, so please make one up.` : need;
};

// Booking inquiry — never a reservation or payment: this only sends Explore Pakistan a request to review and
function BookingInquiryForm({ pkg }) {
  const { profile, notify } = useApp();
  const [form, setForm] = useState({
    startDate: '', endDate: '', travelerCount: 2, flexibleDates: false,
    customerPhone: '', preferredContactMethod: 'email', additionalRequirements: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const idempotencyKeyRef = useRef(bookingRequestsApi.newIdempotencyKey());

  if (!profile.signedIn) {
    const next = encodeURIComponent(`packages?inquire=${pkg.id}`);
    return (
      <div className="callout">
        <Send size={18} aria-hidden="true" />
        <div>
          <strong>Submit a travel inquiry</strong>
          <p><InkText>Sign in to send a travel inquiry for this package — we’ll use your account name and verified email to follow up.</InkText></p>
          <Link to={`/account?next=${next}`} className="btn btn-primary btn-sm">Sign in to continue</Link>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div className="callout">
        <CheckCircle2 size={18} aria-hidden="true" />
        <div>
          <strong>Inquiry sent — reference {result.requestNumber}</strong>
          <p><InkText>This is not a confirmed reservation. We’ll review it and keep you updated on its status.</InkText></p>
          <Link to="/account" className="btn btn-sm btn-primary">View my inquiries</Link>
        </div>
      </div>
    );
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (!form.startDate) err.startDate = 'Choose a start date.';
    else if (form.startDate < todayIso()) err.startDate = 'That date has passed. Choose one from today on.';
    if (!form.endDate) err.endDate = 'Choose an end date.';
    if (form.startDate && form.endDate && form.startDate > form.endDate) err.endDate = 'End date must be on or after the start date.';
    if (!Number(form.travelerCount) || Number(form.travelerCount) < 1) err.travelerCount = 'Enter at least 1 traveler.';
    if (form.preferredContactMethod !== 'email' && !form.customerPhone.trim()) err.customerPhone = 'A phone number is required for this contact method.';
    setErrors(err);
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      const created = await bookingRequestsApi.createBookingRequest(
        {
          packageSlug: pkg.id,
          startDate: form.startDate,
          endDate: form.endDate,
          travelerCount: Number(form.travelerCount),
          flexibleDates: form.flexibleDates,
          customerPhone: form.customerPhone.trim(),
          preferredContactMethod: form.preferredContactMethod,
          additionalRequirements: form.additionalRequirements.trim(),
        },
        { idempotencyKey: idempotencyKeyRef.current },
      );
      setResult(created);
      notify('Inquiry sent.');
    } catch (err2) {
      notify(err2 instanceof ApiError ? err2.message : 'Could not send your inquiry. Please try again.', { tone: 'warn' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="booking-inquiry-form" onSubmit={submit} noValidate>
      <h4>Submit a travel inquiry</h4>
      <p className="small muted">
        This sends Explore Pakistan a request to review, not an instant reservation. The listed
        package price is indicative and subject to confirmation by the tour operator.
      </p>
      <div className="row g-2">
        <div className="col-sm-6">
          <Field label="Start date" error={errors.startDate}>
            <input type="date" value={form.startDate} onChange={set('startDate')} />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="End date" error={errors.endDate}>
            <input type="date" value={form.endDate} onChange={set('endDate')} />
          </Field>
        </div>
      </div>
      <PlaceCalendar placeIds={pkg.destinationIds || []} length={pkg.durationDays?.[1] || 0} hint={pkg.durationDays?.[1] > pkg.durationDays?.[0] ? `This tour runs ${durationLabel(pkg.durationDays)}. For a shorter one, change the end date.` : ''} start={form.startDate} end={form.endDate} onChange={({ start, end }) => { setForm((f) => ({ ...f, startDate: start, endDate: end })); setErrors(({ startDate, endDate, ...others }) => others); }} />
      <Field label="Number of travelers" error={errors.travelerCount}>
        <input type="number" min={1} max={50} value={form.travelerCount} onChange={set('travelerCount')} />
      </Field>
      <div className="form-check mb-3">
        <input type="checkbox" className="form-check-input" id="inquiry-flexible" checked={form.flexibleDates} onChange={(e) => setForm((f) => ({ ...f, flexibleDates: e.target.checked }))} />
        <label className="form-check-label" htmlFor="inquiry-flexible">My dates are flexible</label>
      </div>
      <Field label="Preferred contact method">
        <select value={form.preferredContactMethod} onChange={set('preferredContactMethod')}>
          <option value="email">Email</option>
          <option value="phone">Phone</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
      </Field>
      <Field label="Contact phone" error={errors.customerPhone} hint={phoneHint(profile, form.preferredContactMethod)}>
        <input type="tel" value={form.customerPhone} onChange={set('customerPhone')} />
      </Field>
      <Field label="Additional requirements">
        <textarea rows={3} maxLength={1000} value={form.additionalRequirements} onChange={set('additionalRequirements')} />
      </Field>
      <p className="small muted">We&rsquo;ll contact you as {profile.name} at {profile.email}.</p>
      <button type="submit" className="btn btn-primary" disabled={submitting}>
        {submitting ? 'Sending…' : <><Send size={16} aria-hidden="true" /> Submit Travel Inquiry</>}
      </button>
    </form>
  );
}

// Supplier-enquiry form — mirrors BookingInquiryForm's shape and safeguards exactly, for a Supplier instead of a Package.
function SupplierEnquiryForm({ supplier, sourceTripId, sourceDestinationSlug, onSent }) {
  const { profile, notify } = useApp();
  const [form, setForm] = useState({
    startDate: '', endDate: '', travelerCount: 2, flexibleDates: false,
    customerPhone: '', preferredContactMethod: 'email', serviceRequirements: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const idempotencyKeyRef = useRef(supplierEnquiriesApi.newIdempotencyKey());

  if (!profile.signedIn) {
    return (
      <div className="callout">
        <Send size={18} aria-hidden="true" />
        <div>
          <strong>Send an enquiry</strong>
          <p><InkText>Sign in to send an enquiry to this supplier — we’ll use your account name and verified email to follow up.</InkText></p>
          <Link to="/account" className="btn btn-primary btn-sm">Sign in to continue</Link>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div className="callout">
        <CheckCircle2 size={18} aria-hidden="true" />
        <div>
          <strong>Enquiry sent — reference {result.enquiryNumber}</strong>
          <p><InkText>This is not a confirmed booking. Explore Pakistan doesn’t take bookings or payments on a supplier’s behalf — we’ll pass this along and keep you updated.</InkText></p>
          <Link to="/account" className="btn btn-sm btn-primary">View my enquiries</Link>
        </div>
      </div>
    );
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (!form.startDate) err.startDate = 'Choose a start date.';
    else if (form.startDate < todayIso()) err.startDate = 'That date has passed. Choose one from today on.';
    if (!form.endDate) err.endDate = 'Choose an end date.';
    if (form.startDate && form.endDate && form.startDate > form.endDate) err.endDate = 'End date must be on or after the start date.';
    if (!Number(form.travelerCount) || Number(form.travelerCount) < 1) err.travelerCount = 'Enter at least 1 traveler.';
    if (form.preferredContactMethod !== 'email' && !form.customerPhone.trim()) err.customerPhone = 'A phone number is required for this contact method.';
    if (!form.serviceRequirements.trim()) err.serviceRequirements = 'Describe what you need from this supplier.';
    setErrors(err);
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      const created = await supplierEnquiriesApi.createSupplierEnquiry(
        {
          supplierId: supplier._id,
          startDate: form.startDate,
          endDate: form.endDate,
          travelerCount: Number(form.travelerCount),
          flexibleDates: form.flexibleDates,
          customerPhone: form.customerPhone.trim(),
          preferredContactMethod: form.preferredContactMethod,
          serviceRequirements: form.serviceRequirements.trim(),
          ...(sourceTripId ? { tripId: sourceTripId } : {}),
          ...(sourceDestinationSlug ? { destinationSlug: sourceDestinationSlug } : {}),
        },
        { idempotencyKey: idempotencyKeyRef.current },
      );
      setResult(created);
      notify('Enquiry sent.');
      onSent?.(created);
    } catch (err2) {
      notify(err2 instanceof ApiError ? err2.message : 'Could not send your enquiry. Please try again.', { tone: 'warn' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="booking-inquiry-form" onSubmit={submit} noValidate>
      <h4>Send an enquiry to {supplier.canonicalName}</h4>
      <p className="small muted">
        This sends your enquiry to Explore Pakistan to review and pass along — not an instant booking.
        Explore Pakistan does not take bookings or payments on this supplier&rsquo;s behalf.
      </p>
      <div className="row g-2">
        <div className="col-sm-6">
          <Field label="Start date" error={errors.startDate}>
            <input type="date" value={form.startDate} onChange={set('startDate')} />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="End date" error={errors.endDate}>
            <input type="date" value={form.endDate} onChange={set('endDate')} />
          </Field>
        </div>
      </div>
      <PlaceCalendar placeIds={sourceDestinationSlug ? [sourceDestinationSlug] : []} length={0} start={form.startDate} end={form.endDate} onChange={({ start, end }) => { setForm((f) => ({ ...f, startDate: start, endDate: end })); setErrors(({ startDate, endDate, ...others }) => others); }} />
      <Field label="Number of travelers" error={errors.travelerCount}>
        <input type="number" min={1} max={50} value={form.travelerCount} onChange={set('travelerCount')} />
      </Field>
      <div className="form-check mb-3">
        <input type="checkbox" className="form-check-input" id="enquiry-flexible" checked={form.flexibleDates} onChange={(e) => setForm((f) => ({ ...f, flexibleDates: e.target.checked }))} />
        <label className="form-check-label" htmlFor="enquiry-flexible">My dates are flexible</label>
      </div>
      <Field label="Preferred contact method">
        <select value={form.preferredContactMethod} onChange={set('preferredContactMethod')}>
          <option value="email">Email</option>
          <option value="phone">Phone</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
      </Field>
      <Field label="Contact phone" error={errors.customerPhone} hint={phoneHint(profile, form.preferredContactMethod)}>
        <input type="tel" value={form.customerPhone} onChange={set('customerPhone')} />
      </Field>
      <Field label="What do you need from this supplier?" error={errors.serviceRequirements}>
        <textarea rows={3} maxLength={1000} value={form.serviceRequirements} onChange={set('serviceRequirements')} placeholder="e.g. A 3-day guided trek for 2 people, with a local driver." />
      </Field>
      <p className="small muted">We&rsquo;ll contact you as {profile.name} at {profile.email}.</p>
      <button type="submit" className="btn btn-primary" disabled={submitting}>
        {submitting ? 'Sending…' : <><Send size={16} aria-hidden="true" /> Send enquiry</>}
      </button>
    </form>
  );
}

// Hero media
function HeroMedia() {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 900], [0, reduce ? 0 : 90]);
  return (
    <div className="hero__media">
      <motion.div className="hero__parallax" style={{ y }}>
        {HERO_MEDIA.poster && (
          <picture>
            {HERO_MEDIA.posterMobile && <source media={COMPACT_QUERY} srcSet={HERO_MEDIA.posterMobile} />}
          <img
            src={HERO_MEDIA.poster}
            srcSet={HERO_MEDIA.posterThumb ? `${HERO_MEDIA.posterThumb} ${HERO_MEDIA.posterThumbWidth}w, ${HERO_MEDIA.poster} ${HERO_MEDIA.posterWidth}w` : undefined}
            sizes="100vw"
            width={HERO_MEDIA.posterWidth}
            height={HERO_MEDIA.posterHeight}
            alt={HERO_MEDIA.posterAlt}
            className="hero__poster"
            fetchpriority="high"
            onLoad={(e) => { e.currentTarget.style.display = ''; }}
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
          </picture>
        )}
      </motion.div>
      <ContourArt className="hero__contours" tone="dark" />
    </div>
  );
}

const INDUS_SEGMENTS = buildTimeline(INDUS_LINE);
// Phones and tablets ride too; only a screen too small to frame the board gets the still.
const RIDE_QUERY = '(min-width: 320px) and (min-height: 280px)';
const formatHeight = (m) => Math.round(m).toLocaleString('en-PK');
const clamp01 = (x) => Math.min(1, Math.max(0, x));
// The dive through the O: the whole station board scales out from the O's centre
const diveOpen = (dive) => Math.pow(clamp01(dive / DIVE_OPEN), 1.15);
const diveScale = (dive, sMax) => Math.exp(Math.log(sMax) * diveOpen(dive));
// While the O is small the 3D camera centres on it, so the coast is framed in the window
const diveAperture = (dive) => { const x = clamp01((diveOpen(dive) - 0.3) / 0.6); return 1 - x * x * (3 - 2 * x); };

function canRenderWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

/** The Indus ride runs wherever motion is welcome and data is not being saved; everyone else gets the still board. */
function useIndusGate() {
  const fits = useMediaQuery(RIDE_QUERY);
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const saveData = useSaveData();
  // Once aboard you stay aboard: turning the phone, or its keyboard opening, never tears the ride down mid-way.
  const aboard = useRef(fits);
  if (fits) aboard.current = true;
  return aboard.current && !reduce && !saveData;
}

function stationTarget(stop) {
  const d = stop.destinationId ? getDestination(stop.destinationId) : null;
  if (d) return { to: `/destinations/${d.id}`, label: `Open ${d.name}`, d };
  if (stop.id === 'khunjerab') return { to: stop.to, label: 'Open Hunza Valley', d: null };
  return { to: stop.to, label: 'Explore Sindh', d: null };
}

const legName = (stop) => (stop.leg === 'road' ? 'by road' : 'by rail');

/** The plate of the station you are standing at. It stays mounted, so arriving and leaving can interrupt each other. */
function StationCaption({ stop, here, visit, catalogReady, onBoard }) {
  const { to, label, d } = stationTarget(stop);
  const price = catalogReady && d ? lowestPrice(d.id) : null;
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.inert = !here; }, [here]); // a plate on its way out takes no focus or taps
  const say = onBoard ? `Sign in to ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;
  const go = <><span className="station-caption__go-long">{say}</span><span className="station-caption__go-short" aria-hidden="true">Open</span> <ArrowRight size={16} aria-hidden="true" /></>;
  return (
    <article className={cx('station-caption', here && 'is-here')} ref={ref} aria-hidden={here ? undefined : true}>
      <p className="station-caption__urdu" lang="ur" dir="rtl" aria-hidden="true">{stop.urdu}</p>
      {/* The name turns up letter by letter, as on a split-flap departures board, each time you arrive. */}
      <p className="station-caption__name">
        <span className="visually-hidden">{stop.name}</span>
        <span className="station-caption__flaps" aria-hidden="true" key={visit}>
          {stop.name.split(' ').map((word, w, all) => (
            <span className="station-caption__word" key={`${word}${w}`}>
              {[...word].map((ch, i) => <i key={i} style={{ '--i': i + all.slice(0, w).join(' ').length }}>{ch}</i>)}
            </span>
          ))}
        </span>
      </p>
      <div className="station-caption__body">
        <p className="station-caption__height"><strong>{formatHeight(stop.heightM)} m</strong> above mean sea level · {legName(stop)}</p>
        <p className="station-caption__note">{d ? d.tagline : stop.note}</p>
        {price != null && <p className="station-caption__fare">Tours from <strong>{formatPkr(price)}</strong> <span>source-linked rate</span></p>}
      </div>
      {onBoard
        ? <button type="button" className="btn btn-board station-caption__go" onClick={() => onBoard('signin')}>{go}</button>
        : <Link to={to} className="btn btn-board station-caption__go">{go}</Link>}
    </article>
  );
}

/** Between two stations: the next stop, as on the display inside a train, and how much of the hop is behind you. */
function NextStop({ stop, over, on, legRef }) {
  return (
    <p className={cx('ride-next', on && 'is-on')} aria-hidden={on ? undefined : true} ref={legRef}>
      <span className="ride-next__text" key={over || stop.id}>
        <span className="ride-next__label">{over ? 'Flying over' : `Next stop · ${legName(stop)}`}</span>
        <strong className="ride-next__name">{over || stop.name}</strong>
      </span>
      <span className="ride-next__track" aria-hidden="true"><i /></span>
    </p>
  );
}

/** The part of the stage the overlay leaves free (stage px), or null where the plates stand clear beside the view. */
const COMPACT_RIDE_QUERY = '(max-width: 1099.98px) and (orientation: portrait), (max-width: 899.98px), (max-height: 559.98px)';
function clearArea(stage) {
  if (!window.matchMedia?.(COMPACT_RIDE_QUERY).matches) return null;
  const s = stage.getBoundingClientRect();
  const top = stage.querySelector('.station__readout-col')?.getBoundingClientRect();
  const plates = stage.querySelector('.ride-plates')?.getBoundingClientRect();
  if (!top || !plates || !s.width) return null;
  const beside = plates.top < top.bottom; // the plate hangs on the right, or lies across the bottom
  const hud = stage.querySelector('.station__hud').getBoundingClientRect();
  return beside
    ? { left: 0, right: plates.left - s.left, top: 12, bottom: hud.bottom - s.top }
    : { left: 0, right: s.width, top: top.bottom - s.top, bottom: plates.top - s.top };
}

function Hero({ catalogReady, onBoard }) {
  const landing = typeof onBoard === 'function';
  const navigate = useNavigate();
  const { setConciergeOpen, ambientSound, toggleAmbient } = useApp();
  const [q, setQ] = useState('');
  const gate = useIndusGate();
  // Known before the first paint, so the poster never flashes in behind a ride that will cover it.
  const [webglOk] = useState(canRenderWebGL);
  const [ride, setRide] = useState(() => gate && webglOk);
  // Which plate shows: `at` is the station you are standing at, or null between two while `next` is ahead.
  const [plate, setPlate] = useState({ at: null, next: null, stop: 0, ahead: 1, visit: 0 });
  const active = plate.at ?? (plate.next != null ? plate.next - 1 : plate.stop); // in the air: the stop just left
  const plateKeyRef = useRef('');
  const plateTimer = useRef(0);
  const lineRef = useRef(null);
  const legRef = useRef(null);
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const sceneRef = useRef(null);
  const oRef = useRef(null);
  const signRef = useRef(null);
  const heightRef = useRef(null);
  const platformRef = useRef(null);
  const windowRef = useRef(null);
  const ringRef = useRef(null);
  // The O's centre on the stage, and how far the board must scale before its window covers the stage.
  const geoRef = useRef({ ox: 0, oy: 0, sMax: 24 });
  const measureCtx = useRef(null);
  const diveRef = useRef(0);
  const clearRef = useRef(null);
  const sceneApiRef = useRef(null);
  // The "keep scrolling" cue: loading progress until the scene is ready, then whether the window has opened.
  const [boarding, setBoardingState] = useState(0);
  // Boarding progress is also broadcast, for the entrance splash that waits for the ride to be ready.
  const setBoarding = useCallback((pct) => {
    setBoardingState(pct);
    window.__epBoarding = pct;
    window.dispatchEvent(new CustomEvent('ep:boarding', { detail: pct }));
  }, []);
  const cueRef = useRef(null);
  const cueInsideRef = useRef(false);
  // The window is pure scenery: nothing inside it may take focus.
  useEffect(() => { if (windowRef.current) windowRef.current.inert = true; }, []);
  const submit = (e) => {
    e.preventDefault();
    navigate(q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : '/explore');
  };
  const quick = [
    { label: 'Hunza in spring', to: '/destinations/hunza' },
    { label: 'Lahore food', to: '/stories/lahore-walled-city-after-dark' },
    { label: 'Hidden gems', to: '/explore?hidden=1' },
    { label: 'Winter in Sindh', to: '/explore?region=sindh&season=winter' },
  ];

  // The window through the "O": measured from the glyph itself so it survives font swaps and resizes.
  useEffect(() => {
    const stage = stageRef.current;
    const o = oRef.current;
    const sign = signRef.current;
    if (!stage || !o || !sign) return undefined;
    const measure = () => {
      sign.style.scale = '1';
      const s = stage.getBoundingClientRect();
      const b = o.getBoundingClientRect();
      const g = sign.getBoundingClientRect();
      const board = sign.querySelector('.station__board')?.getBoundingClientRect() || g;
      sign.style.scale = '';
      if (!b.width) return;
      // The O itself, from the font's own metrics: its ink box and the weight of a stem, so the window is drawn as the letter
      const cs = getComputedStyle(o);
      const ctx = (measureCtx.current ||= document.createElement('canvas').getContext('2d'));
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const mO = ctx.measureText('O'); const mI = ctx.measureText('I');
      const baseline = b.top + mO.fontBoundingBoxAscent; // an inline box starts the font's ascent above its baseline
      const inkL = b.left - mO.actualBoundingBoxLeft; const inkR = b.left + mO.actualBoundingBoxRight;
      const inkT = baseline - mO.actualBoundingBoxAscent; const inkB = baseline + mO.actualBoundingBoxDescent;
      const okInk = inkR - inkL > 2 && inkB - inkT > 2;
      const hw = okInk ? (inkR - inkL) / 2 : b.width * 0.4;
      const hh = okInk ? (inkB - inkT) / 2 : b.height * 0.36;
      const ox = (okInk ? (inkL + inkR) / 2 : b.left + b.width / 2) - s.left;
      const oy = (okInk ? (inkT + inkB) / 2 : b.top + b.height * 0.54) - s.top;
      const stem = Math.min(hw * 0.6, Math.max(4, (mI.actualBoundingBoxLeft + mI.actualBoundingBoxRight) || hw * 0.42));
      const sx = stem; const sy = stem * 0.86; // the bowl's top and bottom run a little lighter than its sides
      stage.style.setProperty('--ox', `${ox}px`);
      stage.style.setProperty('--oy', `${oy}px`);
      stage.style.setProperty('--ohw', `${hw}px`);
      stage.style.setProperty('--ohh', `${hh}px`);
      stage.style.setProperty('--osx', `${sx}px`);
      stage.style.setProperty('--osy', `${sy}px`);
      // The window reaches halfway under the stroke, so the ring always covers its edge.
      stage.style.setProperty('--whw', `${hw - sx / 2}px`);
      stage.style.setProperty('--whh', `${hh - sy / 2}px`);
      stage.style.setProperty('--sox', `${ox - (g.left - s.left)}px`);
      stage.style.setProperty('--soy', `${oy - (g.top - s.top)}px`);
      // The cue hangs on the board's bottom edge, and once inside sits just above the station line.
      const boardEl = sign.querySelector('.station__board');
      const rim = boardEl ? parseFloat(getComputedStyle(boardEl).borderBottomWidth) || 0 : 0;
      const lineEl = stage.querySelector('.station-line');
      let low = 28;
      if (lineEl) {
        const lcs = getComputedStyle(lineEl);
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        low = lineEl.offsetHeight - parseFloat(lcs.paddingTop) - parseFloat(lcs.paddingBottom) + rem * 1.5 + 18;
      }
      stage.style.setProperty('--cue-x', `${board.left - s.left + board.width / 2}px`);
      stage.style.setProperty('--cue-y', `${board.bottom - s.top - rim}px`);
      stage.style.setProperty('--cue-low', `${low}px`);
      // Far enough that the ring's inner edge clears the farthest corner of the stage: the smallest such scale
      const dx = Math.max(ox, s.width - ox); const dy = Math.max(oy, s.height - oy);
      const ihw = Math.max(2, hw - sx); const ihh = Math.max(ihw, hh - sy);
      const covers = (k) => {
        const a = ihw * k; const straight = (ihh - ihw) * k;
        if (dx > a) return false;
        return dy <= straight || (dy - straight) ** 2 + dx * dx <= a * a;
      };
      let lo = 1; let hi = 4000;
      for (let i = 0; i < 40; i += 1) { const mid = (lo + hi) / 2; if (covers(mid)) hi = mid; else lo = mid; }
      const geo = geoRef.current;
      geo.ox = ox; geo.oy = oy;
      geo.sMax = Math.max(4, hi * 1.04);
      stage.style.setProperty('--s', diveScale(diveRef.current, geo.sMax).toFixed(4));
      sceneApiRef.current?.setAperture(ox, oy, diveAperture(diveRef.current));
      // On a small screen the plates and the rail take real room: tell the camera what is left, and it frames each place there.
      const free = clearArea(stage);
      stage.classList.toggle('is-compact', Boolean(free));
      clearRef.current = free;
      sceneApiRef.current?.setClear(free);
    };
    measure();
    document.fonts?.ready?.then(measure).catch(() => {});
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [ride]);

  // Until the 3D world is ready, the page holds still on the board, so a quick scroll never lands on a half-built ride.
  const boardingLock = ride && boarding < 100;
  useEffect(() => {
    if (!boardingLock) return undefined;
    const html = document.documentElement;
    html.classList.add('is-boarding');
    window.__lenis?.stop();
    return () => { html.classList.remove('is-boarding'); window.__lenis?.start(); };
  }, [boardingLock]);
  // A scroll while boarding is answered, not ignored: the cue nudges and says why the page is holding.
  const [nudged, setNudged] = useState(false);
  useEffect(() => {
    if (!boardingLock) return undefined;
    let t = 0;
    const nudge = (e) => {
      if (e.type === 'keydown' && !['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) return;
      setNudged(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setNudged(false), 1800);
    };
    window.addEventListener('wheel', nudge, { passive: true });
    window.addEventListener('touchmove', nudge, { passive: true });
    window.addEventListener('keydown', nudge);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('wheel', nudge);
      window.removeEventListener('touchmove', nudge);
      window.removeEventListener('keydown', nudge);
      setNudged(false);
    };
  }, [boardingLock]);
  useEffect(() => {
    if (!boardingLock) return undefined;
    const giveUp = window.setTimeout(() => setBoarding(100), 30000); // 30 s without progress
    return () => window.clearTimeout(giveUp);
  }, [boardingLock, boarding, setBoarding]);

  useEffect(() => {
    if (!gate || !webglOk) { setRide(false); setBoarding(100); return undefined; }
    setRide(true);
    let disposed = false;
    let scene = null;
    let trigger = null;
    const building = new AbortController();
    const stage = stageRef.current;
    // While the ride fills the screen the site header slides away (it returns past the line's end).
    const riding = (on) => document.documentElement.classList.toggle('is-riding', on);
    // Turning a phone makes the page shorter or taller, which would throw the traveller to another part of the line:
    // the ride remembers how far along it was at this width, and goes back there.
    const seat = { p: 0, w: window.innerWidth };
    const keepSeat = () => {
      if (window.innerWidth === seat.w) return;
      seat.w = window.innerWidth;
      const root = rootRef.current;
      if (!root || !trigger || seat.p <= 0.004 || seat.p >= 1) return;
      const y = root.getBoundingClientRect().top + window.scrollY + seat.p * (root.offsetHeight - window.innerHeight);
      window.__lenis?.resize?.();
      if (window.__lenis) window.__lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
      ScrollTriggerRef?.refresh();
    };
    let ScrollTriggerRef = null;
    window.addEventListener('resize', keepSeat);
    const apply = (p) => {
      if (window.innerWidth === seat.w) seat.p = p;
      const s = sampleTimeline(INDUS_SEGMENTS, INDUS_LINE, p);
      scene?.setProgress(p);
      if (heightRef.current) heightRef.current.textContent = formatHeight(s.heightM);
      const dive = s.phase === 'intro' ? s.f : 1;
      diveRef.current = dive;
      const geo = geoRef.current;
      stage.style.setProperty('--dive', dive.toFixed(4));
      stage.style.setProperty('--s', diveScale(dive, geo.sMax).toFixed(4));
      scene?.setAperture(geo.ox, geo.oy, diveAperture(dive));
      const phase = p < 0.004 ? 'board' : s.phase === 'intro' ? 'dive' : s.phase === 'outro' ? 'end' : 'ride';
      if (stage.dataset.phase !== phase) {
        stage.dataset.phase = phase;
        if (platformRef.current) platformRef.current.inert = phase !== 'board';
        riding(phase !== 'board' && (!trigger || trigger.isActive));
      }
      const on = plateAt(s);
      const key = `${on.at}|${on.next}|${on.over || ''}`;
      if (key !== plateKeyRef.current) {
        plateKeyRef.current = key;
        window.clearTimeout(plateTimer.current);
        const show = () => setPlate((was) => ({
          at: on.at, next: on.next, over: on.next == null ? was.over : on.over,
          stop: on.at ?? was.stop, ahead: on.next ?? was.ahead,
          visit: on.at != null && on.at !== was.at ? was.visit + 1 : was.visit,
        }));
        // Leaving is immediate; arriving waits a beat for the camera to catch up, so gliding past a stop never flashes its plate.
        if (on.at == null) show(); else plateTimer.current = window.setTimeout(show, 160);
      }
      lineRef.current?.style.setProperty('--at', railAt(s).toFixed(4));
      legRef.current?.style.setProperty('--leg', on.leg.toFixed(4));
      rideSound.update({ phase: p < 0.004 ? 'board' : s.phase, index: s.index, f: s.f, heightM: s.heightM, p, leg: INDUS_LINE[Math.min(INDUS_LINE.length - 1, s.index + 1)].leg });
      // The cue goes "inside" once the window is about half open, and fades away as the line reaches its end.
      const cue = cueRef.current;
      if (cue) {
        const inside = p > 0.004 && (s.phase !== 'intro' || s.f > DIVE_OPEN * 0.45);
        if (inside !== cueInsideRef.current) { cueInsideRef.current = inside; cue.classList.toggle('is-inside', inside); }
        // While the board scales out through the O, the cue steps aside, and comes back at the platform edge once inside.
        const aside = !inside && p > 0.004 && s.phase === 'intro' ? clamp01(1 - s.f / (DIVE_OPEN * 0.045)) : 1;
        const a = Math.min(aside, clamp01((0.982 - p) / 0.03));
        cue.style.opacity = a < 1 ? a.toFixed(3) : '';
        cue.style.visibility = a <= 0 ? 'hidden' : '';
      }
    };
    const start = () => Promise.all([
      import('./components/indusScene.js'),
      import('gsap'),
      import('gsap/ScrollTrigger'),
    ]).then(async ([m, { gsap }, { ScrollTrigger }]) => {
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      ScrollTriggerRef = ScrollTrigger;
      trigger = ScrollTrigger.create({
        trigger: rootRef.current, start: 'top top', end: 'bottom bottom',
        onUpdate: (self) => apply(self.progress),
        onToggle: (self) => riding(self.isActive && stage.dataset.phase !== 'board'),
      });
      apply(trigger.progress);
      try {
        // Loading progress for the cue: monotonic, and held under 100 until the scene is mounted and has everything.
        let frac = 0; let shown = 0; let mountedYet = false;
        const report = () => {
          const pct = mountedYet && frac >= 1 ? 100 : Math.min(99, Math.floor(frac * 100));
          if (pct > shown && !disposed) { shown = pct; setBoarding(pct); }
        };
        const mounted = await m.mountIndusScene({
          container: sceneRef.current,
          stops: INDUS_LINE,
          onProgress: (f) => { frac = f; report(); },
          signal: building.signal,
        });
        if (disposed) { mounted.dispose(); return; }
        scene = mounted;
        sceneApiRef.current = mounted;
        scene.setAperture(geoRef.current.ox, geoRef.current.oy, diveAperture(diveRef.current));
        scene.setClear(clearRef.current);
        scene.setProgress(trigger.progress, { jump: true });
        sceneRef.current?.classList.add('is-ready');
        mountedYet = true;
        report();
        rideSound.arm();
        window.setTimeout(() => { frac = 1; report(); }, 6000);
      } catch (err) {
        if (err?.name === 'AbortError' || disposed) return; // left before it was built: nothing to show
        // No WebGL after all: the photo stays in the window and the board (and its cue) still work.
        console.error('[indus] the scene could not start; showing the still instead.', err);
        setBoarding(100);
      }
    }).catch(() => {});
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 900 }) : window.setTimeout(start, 250);
    return () => {
      disposed = true;
      // The journey sound belongs to the ride: leaving it lets the sound go quiet rather than hiss on under other pages.
      rideSound.update(null);
      rideSound.stop();
      building.abort();
      window.removeEventListener('resize', keepSeat);
      window.clearTimeout(plateTimer.current);
      plateKeyRef.current = '';
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else window.clearTimeout(idle);
      trigger?.kill();
      scene?.dispose();
      sceneApiRef.current = null;
      setBoardingState(0);
      window.__epBoarding = 0;
      riding(false);
      cueInsideRef.current = false;
      delete stage.dataset.phase;
      if (platformRef.current) platformRef.current.inert = false;
    };
  }, [gate, setBoarding]);

  const jump = (i) => {
    const root = rootRef.current;
    if (!root) return;
    const top = root.getBoundingClientRect().top + window.scrollY;
    const y = top + progressForStop(INDUS_SEGMENTS, i) * (root.offsetHeight - window.innerHeight);
    if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1.6 });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };
  // The cue's press: glide on to the next stop on the line
  const nextStop = () => {
    const root = rootRef.current;
    if (!root) return;
    const top = root.getBoundingClientRect().top + window.scrollY;
    const span = root.offsetHeight - window.innerHeight;
    const here = window.scrollY - top;
    const next = INDUS_LINE.map((_, i) => progressForStop(INDUS_SEGMENTS, i) * span).find((y) => y > here + 8);
    const y = top + (next ?? root.offsetHeight);
    const easing = (a) => (a < 0.5 ? 2 * a * a : 1 - ((2 - 2 * a) ** 2) / 2);
    if (window.__lenis) window.__lenis.scrollTo(y, { duration: 2.4, easing });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };

  return (
    <section className={cx('hero station', ride && 'station--ride')} aria-labelledby="hero-title" ref={rootRef}>
      <div className="station__stage" ref={stageRef}>
        <div className="station__window" aria-hidden="true" ref={windowRef}>
          <HeroMedia />
          {ride && <div className="station__scene" ref={sceneRef} />}
        </div>
        <span className="station__ring" aria-hidden="true" ref={ringRef} />
        <div className="station__signpost" ref={signRef}>
          <div className="station__board">
            <p className="station__urdu" lang="ur" dir="rtl" aria-hidden="true">ایکسپلور پاکستان</p>
            <h1 id="hero-title" className="station__title">Expl<span className="station__o" ref={oRef}>o</span>re Pakistan</h1>
            <p className="station__height">Height above mean sea level <strong>0 m</strong></p>
          </div>
          <span className="station__leg station__leg--l" aria-hidden="true" />
          <span className="station__leg station__leg--r" aria-hidden="true" />
        </div>
        {ride && (
          <button
            type="button"
            ref={cueRef}
            className={cx('ride-cue', boarding >= 100 && 'is-ready', cueInsideRef.current && 'is-inside', nudged && boarding < 100 && 'is-nudged')}
            disabled={boarding < 100}
            onClick={nextStop}
          >
            <span className="ride-cue__first" role="status">{boarding < 100 ? (nudged ? `Laying the line · ${boarding}%` : `Boarding ${boarding}%`) : 'Scroll to fly in'}</span>
            <span className="ride-cue__next">Keep scrolling</span>
            <i aria-hidden="true">
              {/* A station-sign arrow: a solid shaft and a solid head, square-cut like the boards. */}
              <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M9.75 3h4.5v9h5.25L12 20.5 4.5 12h5.25z" /></svg>
            </i>
          </button>
        )}
        <div className="station__platform" ref={platformRef}>
          <div className="station__intro">
            <p className="hero__lead">Ride the Indus from the Arabian Sea to the Khunjerab Pass. Every stop shows its real height and what tours there honestly cost, with the source.</p>
            {!ride && HERO_MEDIA.poster && HERO_MEDIA.posterCaption && (
              <p className="hero__coords"><MapPin size={14} aria-hidden="true" /> {HERO_MEDIA.posterCaption}</p>
            )}
            <div className="hero__ctas">
              {landing ? <>
                <button type="button" className="btn btn-board" onClick={() => onBoard('signin')}>Sign in to board <ArrowRight size={16} aria-hidden="true" /></button>
                <button type="button" className="btn btn-platform" onClick={() => onBoard('register')}>Create an account</button>
              </> : <>
                <Link to="/explore" className="btn btn-board">Explore destinations <ArrowRight size={16} aria-hidden="true" /></Link>
                <button type="button" className="btn btn-platform" disabled={!catalogReady} onClick={() => setConciergeOpen(true)}><Compass size={16} aria-hidden="true" /> Plan with the concierge</button>
              </>}
            </div>
          </div>
          {!landing && <div className="station__counter">
            <form className="hero-search" role="search" onSubmit={submit}>
              <label htmlFor="hero-q" className="visually-hidden">Search destinations</label>
              <Search size={20} aria-hidden="true" />
              <input id="hero-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where to? Try “lakes” or “Lahore”" autoComplete="off" />
              <button type="submit" className="btn btn-board">Explore</button>
            </form>
            <ul className="hero__quick" aria-label="Popular searches">
              {quick.map((x) => <li key={x.label}><Link to={x.to}>{x.label}</Link></li>)}
            </ul>
          </div>}
        </div>
        {ride && (
          <div className="station__hud">
            <div className="station__readout-col">
              <div className="station__readout">
                <span>Height above mean sea level</span>
                <strong><span ref={heightRef}>0</span> m</strong>
              </div>
              <button type="button" className={cx('ride-sound', ambientSound === 'on' && 'is-on', ambientSound === 'armed' && 'is-armed')} onClick={toggleAmbient} aria-pressed={ambientSound === 'on'}>
                {ambientSound === 'off' ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
                <span className="ride-sound__long">{ambientSound === 'on' ? 'Journey sound on' : ambientSound === 'armed' ? 'Tap for journey sound' : 'Journey sound off'}</span>
                <span className="ride-sound__short">{ambientSound === 'on' ? 'Sound on' : ambientSound === 'armed' ? 'Tap for sound' : 'Sound off'}</span>
              </button>
            </div>
            <div className="ride-plates">
              <StationCaption stop={INDUS_LINE[plate.stop]} here={plate.at != null} visit={plate.visit} catalogReady={catalogReady} onBoard={onBoard} />
              <NextStop stop={INDUS_LINE[plate.ahead]} over={plate.over} on={plate.next != null} legRef={legRef} />
            </div>
          </div>
        )}
        <ol className="station-line" ref={lineRef} aria-label="Stations on the Indus line, from the sea to Khunjerab">
          {INDUS_LINE.map((s, i) => {
            const inner = <><span className="station-line__dot" aria-hidden="true" /><span className="station-line__name">{s.name}</span><span className="station-line__height">{formatHeight(s.heightM)} m</span></>;
            return (
              <li key={s.id} className={cx(ride && i === active && 'is-here', ride && i < active && 'is-passed')}>
                {ride
                  ? <button type="button" onClick={() => jump(i)} aria-current={i === active ? 'location' : undefined}>{inner}</button>
                  : <Link to={stationTarget(s).to}>{inner}</Link>}
              </li>
            );
          })}
          {/* The train itself: it slides along the line as you scroll, and rests on the station you are at. */}
          {ride && <li className="station-line__train" aria-hidden="true"><i /></li>}
        </ol>
        <p className="station__footnote">Heights are approximate, in metres above mean sea level.</p>
      </div>
    </section>
  );
}

// The atlas teaser: Pakistan's border drawn in light, the Indus, and the lines between destinations
const ATLAS_W = 400;
const ATLAS_H = 300;
const ATLAS_K = Math.cos((30.3 * Math.PI) / 180);
const ATLAS_B = { minLng: 60.6, maxLng: 78.1, minLat: 23.4, maxLat: 37.3 };
const ATLAS_S = Math.min((ATLAS_W - 36) / ((ATLAS_B.maxLng - ATLAS_B.minLng) * ATLAS_K), (ATLAS_H - 24) / (ATLAS_B.maxLat - ATLAS_B.minLat));
const ATLAS_OX = (ATLAS_W - (ATLAS_B.maxLng - ATLAS_B.minLng) * ATLAS_K * ATLAS_S) / 2;
const ATLAS_OY = (ATLAS_H - (ATLAS_B.maxLat - ATLAS_B.minLat) * ATLAS_S) / 2;
const atlasXY = (lng, lat) => [ATLAS_OX + (lng - ATLAS_B.minLng) * ATLAS_K * ATLAS_S, ATLAS_OY + (ATLAS_B.maxLat - lat) * ATLAS_S];
const atlasPath = (pts, close = false) => pts.map(([lng, lat], i) => { const [x, y] = atlasXY(lng, lat); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(' ') + (close ? ' Z' : '');
const ATLAS_BORDER_D = atlasPath(PAKISTAN_BORDER, true);
// The Indus from its delta to Ladakh, through the towns it passes (approximate, for drawing only).
const ATLAS_INDUS_D = atlasPath([[67.35, 23.95], [67.9, 24.75], [68.37, 25.4], [67.87, 26.42], [68.85, 27.7], [70.37, 28.95], [70.9, 31.83], [71.55, 32.97], [72.25, 33.9], [72.7, 34.08], [72.87, 34.93], [73.29, 35.29], [74.1, 35.42], [74.62, 35.75], [75.6, 35.3], [76.6, 34.9]]);
// The spine runs from the sea to the north, the direction the lamp travels; the rest are branches.
const ATLAS_CORRIDORS = [
  ['makli-thatta', 'mohenjo-daro', 'derawar-cholistan', 'lahore', 'islamabad', 'murree-galiyat', 'naran-kaghan', 'fairy-meadows', 'hunza'],
  ['makli-thatta', 'hingol'],
  ['fairy-meadows', 'skardu', 'deosai'],
  ['naran-kaghan', 'neelum'],
  ['islamabad', 'swat-kalam', 'kumrat', 'kalash'],
];
const ATLAS_TOUR = ['makli-thatta', 'mohenjo-daro', 'lahore', 'islamabad', 'fairy-meadows', 'skardu', 'hunza'];
const ATLAS_SPINE_MS = 9000;

function SchematicMap({ highlight, stops = null }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  const [tour, setTour] = useState(0);
  const [pointed, setPointed] = useState(null);
  const own = stops?.length ? stops : null;
  const corridors = own ? [own] : ATLAS_CORRIDORS;
  const tourIds = own || ATLAS_TOUR;
  const canTravel = corridors[0].length > 1;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') { setInView(true); return undefined; }
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // The readout steps through the line's main stops while the board is on screen and nothing is pointed at.
  useEffect(() => {
    if (reduce || !inView || pointed) return undefined;
    const id = setInterval(() => setTour((t) => t + 1), 2400);
    return () => clearInterval(id);
  }, [reduce, inView, pointed]);
  const byId = (id) => DESTINATIONS.find((d) => d.id === id);
  const corridorD = (ids) => atlasPath(ids.map(byId).filter(Boolean).map((d) => [d.coords.lng, d.coords.lat]));
  const activeId = highlight || pointed || tourIds[tour % tourIds.length];
  const stopNo = own ? own.indexOf(activeId) + 1 : 0;
  const active = byId(activeId);
  return (
    <div ref={ref} className={cx('schematic-map', 'atlas', own && 'atlas--trip', inView && 'is-drawn', reduce && 'is-still')} role="group" aria-label={own ? 'Your trip on a map of Pakistan' : 'Destinations on a map of Pakistan'}>
      <svg className="schematic-map__route-svg atlas__svg" viewBox={`0 0 ${ATLAS_W} ${ATLAS_H}`} aria-hidden="true" focusable="false">
        <g className="atlas__grid">
          {[24, 26, 28, 30, 32, 34, 36].map((lat) => { const [, y] = atlasXY(ATLAS_B.minLng, lat); return <line key={lat} x1="0" x2={ATLAS_W} y1={y} y2={y} />; })}
          {[62, 64, 66, 68, 70, 72, 74, 76].map((lng) => { const [x] = atlasXY(lng, ATLAS_B.minLat); return <line key={lng} y1="0" y2={ATLAS_H} x1={x} x2={x} />; })}
        </g>
        <g className="atlas__ticks">
          {[24, 28, 32, 36].map((lat) => { const [, y] = atlasXY(ATLAS_B.minLng, lat); return <text key={lat} x="8" y={y - 3}>{lat}° N</text>; })}
        </g>
        <text className="atlas__sea" x={atlasXY(62.4, 23.9)[0]} y={atlasXY(62.4, 23.9)[1]}>Arabian Sea</text>
        <path className="atlas__land" d={ATLAS_BORDER_D} />
        <path className="atlas__border atlas__border--halo" d={ATLAS_BORDER_D} />
        <path className="atlas__border" d={ATLAS_BORDER_D} pathLength="1" />
        <path className="atlas__indus" d={ATLAS_INDUS_D} pathLength="1" />
        <text className="atlas__river-name" x={atlasXY(70.15, 30.2)[0]} y={atlasXY(70.15, 30.2)[1]}>Indus</text>
        {corridors.map((ids, i) => <path key={`h${i}`} className="atlas__route-halo" d={corridorD(ids)} />)}
        {corridors.map((ids, i) => <path key={ids.join('-')} id={i === 0 ? 'atlas-spine' : undefined} className={cx('schematic-map__route-line', 'atlas__route', i === 0 && 'atlas__route--spine')} d={corridorD(ids)} style={{ '--i': i }} />)}
        {!reduce && inView && canTravel && (
          <g className="atlas__lamp" key={corridors[0].join('-')}>
            <path className="atlas__trail" d={corridorD(corridors[0])} pathLength="100" strokeDasharray="9 91">
              <animate attributeName="stroke-dashoffset" from="109" to="9" dur={`${ATLAS_SPINE_MS}ms`} repeatCount="indefinite" />
            </path>
            <circle className="atlas__lamp-halo" r="7">
              <animateMotion dur={`${ATLAS_SPINE_MS}ms`} repeatCount="indefinite"><mpath href="#atlas-spine" /></animateMotion>
            </circle>
            <circle className="atlas__lamp-core" r="2.6">
              <animateMotion dur={`${ATLAS_SPINE_MS}ms`} repeatCount="indefinite"><mpath href="#atlas-spine" /></animateMotion>
            </circle>
          </g>
        )}
      </svg>
      {active && (
        <div className="atlas__readout" aria-hidden="true">
          <span className="atlas__readout-k">{stopNo ? `Stop ${stopNo} of ${own.length}` : 'Now showing'}</span>
          <strong key={active.id} className="atlas__readout-name">{active.name}</strong>
          <span className="atlas__readout-meta">{regionName(active.region)} · <span className="coord">{formatCoords(active.coords)}</span></span>
        </div>
      )}
      {DESTINATIONS.map((d, i) => {
        const [x, y] = atlasXY(d.coords.lng, d.coords.lat);
        return (
          <Link
            key={d.id}
            to={`/destinations/${d.id}`}
            className={cx('schematic-map__dot', d.id === activeId && 'is-on', own && !own.includes(d.id) && 'is-elsewhere')}
            style={{ left: `${(x / ATLAS_W) * 100}%`, top: `${(y / ATLAS_H) * 100}%`, '--i': i }}
            onPointerEnter={() => setPointed(d.id)}
            onPointerLeave={() => setPointed(null)}
            onFocus={() => setPointed(d.id)}
            onBlur={() => setPointed(null)}
          >
            <span className="visually-hidden">{d.name}</span>
            <span className="schematic-map__label" aria-hidden="true">{d.name}</span>
          </Link>
        );
      })}
    </div>
  );
}

// U2:BEGIN
const ALBUM_SETTLE_MS = 350;
const SWIPE_MIN_PX = 48;
const SWIPE_AXIS_RATIO = 1.5;
const SWIPE_CLICK_GUARD_MS = 400;
const U2_FOCUSABLE = 'a[href], button:not([disabled])';


function albumFlagOn() {
  const v = String(import.meta.env.VITE_FLAG_ALBUM ?? '').trim().toLowerCase();
  return v === '' || v === '1' || v === 'true'; // unset is on; 0/false and unknown values stay off
}
/** 1 = next, -1 = previous, 0 = not a deliberate horizontal swipe (vertical pans never navigate). */
function swipeIntent(dx, dy) {
  const ax = Math.abs(dx);
  return ax >= SWIPE_MIN_PX && ax > Math.abs(dy) * SWIPE_AXIS_RATIO ? (dx < 0 ? 1 : -1) : 0;
}

/** Any render error falls back to the existing featured grid; the album is never the only path. */
class FeaturedAlbumBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { if (import.meta.env.DEV) console.warn('[album] fell back to grid', error); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// The album is a deck: neighbours rest fanned out behind the front card, and a step deals the next one forward.
const albumPose = (side, compact) => {
  const k = side === 'next' ? 1 : -1;
  return compact ? { x: `${9 * k}%`, y: '4%', rotate: 5 * k, scale: 0.92, opacity: 1 } : { x: `${13 * k}%`, y: '5%', rotate: 7 * k, scale: 0.91, opacity: 1 };
};
const ALBUM_FRONT = { x: '0%', y: '0%', rotate: 0, scale: 1, opacity: 1 };
const ALBUM_SPRING = { type: 'spring', stiffness: 210, damping: 27, mass: 0.95 };

/** Decorative neighbour: aria-hidden, no focusables, thumb only, none under saveData. */
function AlbumPeek({ destination, side, thumbs, dir, reduce, compact }) {
  const thumb = thumbs ? destinationMedia(destination.id)?.hero?.thumb : null;
  const rest = albumPose(side, compact);
  // The card that just left the front falls back into this slot; a card new to the deck slides in from further out.
  const fromFront = (side === 'prev' && dir > 0) || (side === 'next' && dir < 0);
  const far = { ...rest, x: `${parseFloat(rest.x) * 2}%`, rotate: rest.rotate * 1.8, scale: 0.84, opacity: 0 };
  return (
    <motion.div
      className={cx('u2-album__peek', `u2-album__peek--${side}`)}
      aria-hidden="true"
      initial={dir && !reduce ? (fromFront ? ALBUM_FRONT : far) : false}
      animate={rest}
      transition={reduce ? { duration: 0 } : ALBUM_SPRING}
    >
      {thumb && <img src={thumb} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
    </motion.div>
  );
}

function FeaturedAlbum({ items, renderCard }) {
  const list = useMemo(() => (Array.isArray(items) ? items.filter((d) => d && d.id) : []), [items]);
  const count = list.length;
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const compact = useMediaQuery('(max-width: 767.98px), (max-height: 500px)');
  const saveData = useSaveData();
  const cardRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [nav, setNav] = useState(0);
  const [announce, setAnnounce] = useState('');
  const stageRef = useRef(null);
  const dirRef = useRef(0);
  const gestureRef = useRef(null);
  const guardRef = useRef(0);
  const focusRef = useRef(-1);
  const at = Math.min(Math.max(index, 0), Math.max(count - 1, 0));
  const current = list[at];
  const snap = useRef({ current, at, count });
  snap.current = { current, at, count };

  const go = useCallback((delta) => {
    focusRef.current = -1;
    const stage = stageRef.current;
    const active = document.activeElement;
    if (stage && active && stage.contains(active)) focusRef.current = [...stage.querySelectorAll(U2_FOCUSABLE)].indexOf(active);
    dirRef.current = delta > 0 ? 1 : -1;
    setIndex((i) => Math.min(Math.max(i + delta, 0), count - 1)); // functional: rapid input never skips or overshoots
    setNav((n) => n + 1); // counts every input, including presses at either end
  }, [count]);

  // Keep keyboard focus on the equivalent control after the keyed card swaps.
  useEffect(() => {
    const k = focusRef.current;
    if (k < 0) return;
    focusRef.current = -1;
    const nodes = stageRef.current?.querySelectorAll(U2_FOCUSABLE);
    nodes?.[Math.min(k, nodes.length - 1)]?.focus({ preventScroll: true });
  }, [current?.id]);

  // Settled announcement: clear on every input, fill 350ms after the last one. Never on mount.
  useEffect(() => {
    if (!nav) return undefined;
    setAnnounce('');
    const t = window.setTimeout(() => {
      const { current: c, at: a, count: n } = snap.current;
      if (!c) return;
      const edge = a === 0 ? ' First destination.' : a === n - 1 ? ' Last destination.' : '';
      setAnnounce(`${c.name}, ${regionName(c.region)}. ${a + 1} of ${n}.${edge}`);
    }, ALBUM_SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [nav]);
  useEffect(() => () => window.clearTimeout(guardRef.current), []);

  if (!current) return null; // 0 records: the caller renders the grid instead

  const multi = count > 1;
  const prev = list[at - 1];
  const next = list[at + 1];

  const onPointerDown = (e) => {
    window.clearTimeout(guardRef.current); guardRef.current = 0;
    if (!multi || !e.isPrimary || e.pointerType === 'mouse') return;
    gestureRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  // While a finger drags, the front card follows it with a little resistance and tilt.
  const onPointerMove = (e) => {
    const g = gestureRef.current;
    const el = cardRef.current;
    if (!g || g.id !== e.pointerId || !el || reduce) return;
    const dx = e.clientX - g.x;
    if (Math.abs(dx) < Math.abs(e.clientY - g.y)) return;
    el.style.translate = `${dx * 0.55}px 0`;
    el.style.rotate = `${dx * 0.025}deg`;
  };
  const releaseDrag = () => {
    const el = cardRef.current;
    if (el) { el.style.translate = ''; el.style.rotate = ''; }
  };
  const onPointerUp = (e) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    releaseDrag();
    if (!g || g.id !== e.pointerId) return;
    const dir = swipeIntent(e.clientX - g.x, e.clientY - g.y);
    if (!dir) return;
    window.clearTimeout(guardRef.current);
    guardRef.current = window.setTimeout(() => { guardRef.current = 0; }, SWIPE_CLICK_GUARD_MS);
    go(dir);
  };
  const onPointerCancel = () => { gestureRef.current = null; releaseDrag(); }; // browser took over a vertical pan
  const onClickCapture = (e) => { // swallow ONLY the click a swipe generated, once
    if (!guardRef.current || e.detail === 0) return;
    window.clearTimeout(guardRef.current);
    guardRef.current = 0;
    e.preventDefault();
    e.stopPropagation();
  };
  const onBarKeyDown = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  };

  return (
    <div className="u2-album" role="group" aria-roledescription="carousel" aria-label="Featured destinations">
      <div className="u2-album__relief" aria-hidden="true"><ContourArt tone="light" /></div>
      <div ref={stageRef} className="u2-album__stage" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onClickCapture={onClickCapture}>
        <div className="u2-album__stack">
          {prev && <AlbumPeek key={prev.id} destination={prev} side="prev" thumbs={!saveData} dir={dirRef.current} reduce={reduce} compact={compact} />}
          {next && <AlbumPeek key={next.id} destination={next} side="next" thumbs={!saveData} dir={dirRef.current} reduce={reduce} compact={compact} />}
          <motion.div
            ref={cardRef}
            key={current.id}
            className="u2-album__card"
            role="group"
            aria-roledescription="slide"
            aria-label={`${at + 1} of ${count}`}
            initial={dirRef.current && !reduce ? { ...albumPose(dirRef.current > 0 ? 'next' : 'prev', compact), '--album-par': dirRef.current * 70 } : false}
            animate={{ ...ALBUM_FRONT, '--album-par': 0 }}
            transition={reduce ? { duration: 0 } : ALBUM_SPRING}
          >
            {renderCard ? renderCard(current, at) : <DestinationCard destination={current} variant="feature" index={at + 1} />}
          </motion.div>
        </div>
      </div>
      {multi && (
        <div className="u2-album__bar" onKeyDown={onBarKeyDown}>
          <p className="u2-album__count"><strong>{String(at + 1).padStart(2, '0')}</strong> / {String(count).padStart(2, '0')} <span>{regionName(current.region)}</span></p>
          <span className="u2-album__progress" aria-hidden="true"><span style={{ width: `${((at + 1) / count) * 100}%` }} /></span>
          <div className="u2-album__nav">
            <button type="button" className="u2-album__btn" aria-disabled={!prev} aria-label={prev ? `Previous destination: ${prev.name}` : 'Previous destination (first reached)'} onClick={() => go(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
            <button type="button" className="u2-album__btn" aria-disabled={!next} aria-label={next ? `Next destination: ${next.name}` : 'Next destination (last reached)'} onClick={() => go(1)}><ChevronRight size={20} aria-hidden="true" /></button>
          </div>
        </div>
      )}
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announce}</p>
    </div>
  );
}
export { FeaturedAlbum, FeaturedAlbumBoundary };
// U2:END

// Signed in, home is the concourse: the line is ridden once on the way in
function HomePage({ catalogReady, chromeReady, pending }) {
  useDocumentTitle('');
  const rest = catalogReady ? <HomeCatalog /> : <section id="featured" className="section container-wide" aria-label="Catalogue status">{pending(2)}</section>;
  return <>{authGateOn() ? <Concourse catalogReady={catalogReady} /> : <Hero catalogReady={chromeReady} />}{rest}</>;
}

// The concourse: a signed-in visitor's front page.
const CONCOURSE_DEPARTURES = ['hunza', 'skardu', 'lahore', 'makli-thatta', 'fairy-meadows', 'mohenjo-daro', 'neelum'];
const seasonOfMonth = (m) => (m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn');
function Concourse({ catalogReady }) {
  const { profile } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [clock] = useState(() => new Date());
  const [replay, setReplay] = useState({});
  const season = seasonOfMonth(clock.getMonth());
  const seasonLabel = SEASONS.find((x) => x.id === season)?.label || '';
  const art = extraMedia('home-hero');
  const first = (profile.name || '').trim().split(/\s+/)[0];
  const rows = CONCOURSE_DEPARTURES.map(getDestination).filter(Boolean)
    .map((d) => ({ d, now: (d.seasons || []).includes(season) }))
    .sort((a, b) => Number(b.now) - Number(a.now));
  const at = (mins) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(clock.getTime() + mins * 60000));
  const submit = (e) => { e.preventDefault(); navigate(q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : '/explore'); };
  return (
    <section className="concourse" aria-labelledby="concourse-title">
      {art && <div className="concourse__photo" aria-hidden="true"><img src={art.path} alt="" fetchpriority="high" decoding="async" /></div>}
      <div className="concourse__shade" aria-hidden="true" />
      <div className="container-wide concourse__inner">
        <div className="concourse__intro">
          <p className="concourse__hello"><SplitWords text={first ? `Salaam, ${first}.` : 'Salaam.'} /></p>
          <div className="concourse__sign">
            <div className="concourse__board">
              <p className="concourse__urdu" lang="ur" dir="rtl" aria-hidden="true">ایکسپلور پاکستان</p>
              <h1 id="concourse-title" className="concourse__title">Explore Pakistan</h1>
              <p className="concourse__platform">Concourse · {DESTINATIONS.length} destinations</p>
            </div>
            <span className="concourse__leg concourse__leg--l" aria-hidden="true" /><span className="concourse__leg concourse__leg--r" aria-hidden="true" />
          </div>
          <p className="concourse__lede">Pick a departure, plan the days in between, or ride the Indus line again from the Arabian Sea to the Khunjerab Pass.</p>
          <div className="concourse__ctas">
            <Link to="/ride" className="btn btn-board">Ride the Indus line <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link to="/plan" className="btn btn-platform">Plan a trip</Link>
          </div>
          <form className="hero-search concourse__search" role="search" onSubmit={submit}>
            <label htmlFor="concourse-q" className="visually-hidden">Search destinations</label>
            <Search size={20} aria-hidden="true" />
            <input id="concourse-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where to? Try “lakes” or “Lahore”" autoComplete="off" />
            <button type="submit" className="btn btn-board">Search</button>
          </form>
        </div>
        <div className="departures concourse__departures">
          <div className="departures__head">
            <span className="departures__urdu" lang="ur" dir="rtl" aria-hidden="true">روانگی</span>
            <p className="departures__title">Departures</p>
            <time className="departures__clock" dateTime={clock.toISOString()}>{at(0)}</time>
          </div>
          <div className="departures__cols departures__cols--fare" aria-hidden="true"><span>Time</span><span>Destination</span><span>Tours from</span><span>Status</span></div>
          <ol className="departures__rows">
            {rows.map(({ d, now }, i) => {
              const price = catalogReady ? lowestPrice(d.id) : null;
              return (
                <li key={d.id}>
                  <Link to={`/destinations/${d.id}`} className={cx('departures__row departures__row--fare', !now && 'is-off')} onMouseEnter={() => setReplay((r) => ({ ...r, [i]: (r[i] || 0) + 1 }))} onFocus={() => setReplay((r) => ({ ...r, [i]: (r[i] || 0) + 1 }))}>
                    <span className="departures__time" aria-hidden="true">{at(6 + i * 9)}</span>
                    <FlapText className="departures__name" text={d.name.replace(/ Valley$/, '')} delay={200 + i * 120} run={replay[i] || 0} />
                    <span className="departures__fare">{price != null ? formatPkr(price) : catalogReady ? 'Guide only' : '—'}</span>
                    <span className="departures__status">{now ? `In season` : `Best ${SEASONS.find((x) => x.id === d.seasons?.[0])?.label.toLowerCase() || 'later'}`}<ArrowRight size={15} aria-hidden="true" /></span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <p className="departures__foot">{seasonLabel} timetable · fares are operators’ published starting rates</p>
        </div>
      </div>
    </section>
  );
}

function RidePage({ catalogReady, chromeReady }) {
  useDocumentTitle('The Indus line');
  return (
    <>
      <Hero catalogReady={chromeReady} />
      <section className="ride-end" aria-labelledby="ride-end-title">
        <div className="container-wide ride-end__inner">
          <p className="ride-end__urdu" lang="ur" dir="rtl" aria-hidden="true">آخری اسٹیشن</p>
          <h2 id="ride-end-title" className="ride-end__title"><SplitWords text="End of the line. 4,693 metres." /></h2>
          <div className="ride-end__ctas">
            <Link to="/explore" className="btn btn-board">Explore every destination <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link to="/plan" className="btn btn-platform-ink">Plan a trip</Link>
            <Link to="/" className="link-arrow">Back to the concourse <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          {!catalogReady && <p className="visually-hidden" role="status">Loading live tour rates.</p>}
        </div>
      </section>
    </>
  );
}

function HomeCatalog() {
  const featured = ['hunza', 'fairy-meadows', 'lahore', 'makli-thatta', 'deosai'].map(getDestination).filter(Boolean);
  const albumOn = albumFlagOn();
  const featuredGrid = (
    <div className="featured-grid">
      {featured.map((d, i) => <Reveal key={d.id} className="featured-cell" delay={i * 0.06}><DestinationCard destination={d} variant={i === 0 ? 'feature' : 'grid'} index={i + 1} eager={i === 0} /></Reveal>)}
    </div>
  );
  const [season, setSeason] = useState('autumn');
  const homePackages = ['tt-hunza', 'tt-skardu', 'tt-naran', 'ptt-lahore'].map(getPackage);
  const homeStories = selectHomeStories(STORIES);
  return (
    <>
      <section id="featured" className="section container-wide" aria-labelledby="featured-title">
        <SectionHeading id="featured-title" eyebrow="Start here" title={featured.length === 5 ? 'Five places that change how you see Pakistan' : 'Places that change how you see Pakistan'} action={<Link to="/explore" className="link-arrow">All destinations <ArrowRight size={16} aria-hidden="true" /></Link>} />
        {albumOn && featured.length > 0
          ? <FeaturedAlbumBoundary fallback={featuredGrid}><FeaturedAlbum items={featured} /></FeaturedAlbumBoundary>
          : featuredGrid}
      </section>

      <section className="section section--stone" aria-labelledby="regions-title">
        <div className="container-wide">
          <SectionHeading id="regions-title" eyebrow="By region" title="Seven regions, very different journeys" />
          <ul className="region-list">
            {REGIONS.map((r) => {
              const list = DESTINATIONS.filter((d) => d.region === r.id);
              return (
                <li key={r.id}>
                  <Link to={`/explore?region=${r.id}`} className="region-row">
                    <span className="region-row__short">{r.short}</span>
                    <span className="region-row__name">{r.name}</span>
                    <span className="region-row__places">{list.map((d) => d.name).join(', ')}</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="section section--ink promo-quiz" aria-labelledby="quiz-promo-title">
        <ContourArt className="promo-quiz__contours" tone="dark" />
        <div className="container-wide promo-quiz__inner">
          <div>
            <Eyebrow tone="saffron">Not sure where to go?</Eyebrow>
            <h2 id="quiz-promo-title">Answer eight quick questions. Get a shortlist that explains itself.</h2>
            <p className="lead-soft">Tell us your days, season, budget, starting city and how much effort you’re up for. Each suggestion comes with the reasons it fits.</p>
            <Link to="/quiz" className="btn btn-accent">Quiz me</Link>
          </div>
          <ol className="quiz-preview" aria-label="Quiz steps">
            {QUIZ_QUESTIONS.slice(0, 4).map((q, i) => <li key={q.id}><span>{String(i + 1).padStart(2, '0')}</span>{q.title}</li>)}
            <li className="quiz-preview__more"><span>…</span>and four more</li>
          </ol>
        </div>
      </section>

      <section className="section container-wide promo-plan" aria-labelledby="plan-promo-title">
        <div className="row align-items-center g-4 g-lg-5">
          <div className="col-lg-5">
            <Eyebrow>Build your journey</Eyebrow>
            <h2 id="plan-promo-title">A day-by-day plan you can reorder, budget and print.</h2>
            <p>Drop places onto days, move them around, add notes and your own cost estimates. Sourced package rates sit beside your figures — never blended in.</p>
            <div className="d-flex gap-2 flex-wrap">
              <Link to="/plan" className="btn btn-primary">Start a trip plan</Link>
              <Link to="/toolkit" className="btn btn-ghost">Budget calculator</Link>
            </div>
          </div>
          <div className="col-lg-7">
            <JourneyLine stops={[['islamabad', 'Start in the capital'], ['naran-kaghan', 'Lakes of the Kaghan Valley'], ['fairy-meadows', 'Under Nanga Parbat'], ['hunza', 'Forts and orchards']]} />
          </div>
        </div>
      </section>

      <section className="section section--stone" aria-labelledby="season-title">
        <div className="container-wide">
          <SectionHeading id="season-title" eyebrow="When to go" title="Pick a season, see where it shines" />
          <div className="season-tabs" role="tablist" aria-label="Seasons">
            {SEASONS.map((s) => (
              <button key={s.id} type="button" role="tab" id={`tab-${s.id}`} aria-selected={season === s.id} aria-controls="season-panel" className={cx('season-tab', season === s.id && 'is-on')} onClick={() => setSeason(s.id)}>
                <s.icon size={16} aria-hidden="true" /> {s.label} <span className="muted">{s.months}</span>
              </button>
            ))}
          </div>
          <div id="season-panel" role="tabpanel" aria-labelledby={`tab-${season}`}>
            <p className="season-note">{SEASON_GUIDE[season].note}</p>
            <div className="rail">
              {SEASON_GUIDE[season].picks.map((id) => <DestinationCard key={id} destination={getDestination(id)} variant="compact" />)}
            </div>
          </div>
        </div>
      </section>

      <section className="section container-wide" aria-labelledby="pkg-title">
        <SectionHeading id="pkg-title" eyebrow="Published tour rates" title="What organised tours start from" lead={`Starting rates from named operators, each linked to its source and checked ${formatDate(PRICE_SNAPSHOT_DATE)}.`} action={<Link to="/packages" className="link-arrow">All rates <ArrowRight size={16} aria-hidden="true" /></Link>} />
        <div className="pkg-grid">{homePackages.map((p) => <PackageCard key={p.id} pkg={p} compact />)}</div>
      </section>

      <section className="section section--paper" aria-labelledby="stories-title">
        <div className="container-wide">
          <SectionHeading id="stories-title" eyebrow="Stories" title="Culture, food and the road between" action={<Link to="/stories" className="link-arrow">All stories <ArrowRight size={16} aria-hidden="true" /></Link>} />
          {homeStories.length ? <div className="story-mosaic">{homeStories.map((s, i) => <StoryCard key={s.id} story={s} variant={i === 0 ? 'tall' : 'wide'} />)}</div> : <p className="muted">New stories will appear here when published.</p>}
        </div>
      </section>

      <section className="section section--ink" aria-labelledby="map-teaser-title">
        <div className="container-wide">
          <div className="row g-4 g-lg-5 align-items-center">
            <div className="col-lg-4">
              <Eyebrow tone="saffron">The atlas</Eyebrow>
              <h2 id="map-teaser-title" className="map-teaser__title"><SplitWords text="Every place, from" /> <span className="map-teaser__span">24° to 37°</span> <SplitWords text="north." /></h2>
              <p className="lead-soft">See where each destination sits, open directions in Google Maps, and send stops straight to your trip.</p>
              <Link to="/map" className="btn btn-accent"><MapIcon size={16} aria-hidden="true" /> Open the map</Link>
            </div>
            <div className="col-lg-8"><SchematicMap /></div>
          </div>
        </div>
      </section>

      <section className="section container-wide" aria-labelledby="member-title">
        <SectionHeading id="member-title" eyebrow="Membership" title="Free to explore. More room to plan." lead="Explorer is free. Paid plans lift the limits on trips and collections and add proposed savings on selected packages." action={<Link to="/membership" className="link-arrow">Compare plans <ArrowRight size={16} aria-hidden="true" /></Link>} />
        <div className="plan-strip">
          {MEMBERSHIP_PLANS.map((p) => (
            <Link key={p.id} to="/membership" className={cx('plan-strip__item', `plan-strip__item--${p.id}`)}>
              <span className="plan-strip__stub" aria-hidden="true">{PLAN_TICKETS[p.id]?.kind || 'Ticket'}</span>
              <span className="plan-strip__name">{p.name}</span>
              <span className="plan-strip__price">{p.pricePkr ? `${formatPkr(p.pricePkr)} / year` : 'Free'}</span>
              <span className="muted">{p.summary}</span>
            </Link>
          ))}
        </div>
      </section>

    </>
  );
}

/* ---------- Explore ---------- */
function FilterGroup({ legend, options, selected, onToggle }) {
  return (
    <fieldset className="filter-group">
      <legend>{legend}</legend>
      <div className="filter-group__chips">
        {options.map((o) => <ToggleChip key={o.id} pressed={selected.includes(o.id)} onClick={() => onToggle(o.id)}>{o.label || o.name}</ToggleChip>)}
      </div>
    </fieldset>
  );
}

function FilterPanel({ filters, setFilters, resultCount }) {
  const toggle = (key) => (id) => setFilters((f) => ({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }));
  return (
    <div className='filter-panel filter-panel--u3'>
      <FilterGroup legend='Region' options={REGIONS} selected={filters.region} onToggle={toggle('region')} />
      <FilterGroup legend='Category' options={CATEGORIES} selected={filters.category} onToggle={toggle('category')} />
      <FilterGroup legend='Season' options={SEASONS} selected={filters.season} onToggle={toggle('season')} />
      <FilterGroup legend='Trip length' options={DURATIONS} selected={filters.duration} onToggle={toggle('duration')} />
      <FilterGroup legend='Budget' options={BUDGETS} selected={filters.budget} onToggle={toggle('budget')} />
      <FilterGroup legend='Travel style' options={STYLES} selected={filters.style} onToggle={toggle('style')} />
      <FilterGroup legend='Travelling as' options={COMPANIONS} selected={filters.companions} onToggle={toggle('companions')} />
      <FilterGroup legend='Effort' options={DIFFICULTIES} selected={filters.difficulty} onToggle={toggle('difficulty')} />
      <fieldset className='filter-group filter-group--discovery'>
        <legend>Discovery</legend>
        <ToggleChip pressed={filters.hidden} onClick={() => setFilters((f) => ({ ...f, hidden: !f.hidden }))} icon={Gem}>Hidden gems only</ToggleChip>
      </fieldset>
      <p className='filter-panel__count' aria-live='polite'>{resultCount} place{resultCount === 1 ? '' : 's'} match</p>
    </div>
  );
}

function activeFilterChips(filters) {
  const chips = [];
  const lookup = { region: REGIONS, category: CATEGORIES, season: SEASONS, duration: DURATIONS, budget: BUDGETS, style: STYLES, companions: COMPANIONS, difficulty: DIFFICULTIES };
  FILTER_KEYS.forEach((k) => filters[k].forEach((id) => {
    const item = lookup[k].find((x) => x.id === id);
    chips.push({ key: k, id, label: item?.label || item?.name || id });
  }));
  if (filters.hidden) chips.push({ key: 'hidden', id: 'hidden', label: 'Hidden gems' });
  if (filters.q) chips.push({ key: 'q', id: 'q', label: `“${filters.q}”` });
  return chips;
}

// Search suggestions
function DestinationAutocomplete({ value, onChange, onPick }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const suggestions = value.trim() ? DESTINATIONS.filter((d) => matchesQuery(d, value)).slice(0, 6) : [];
  const show = open && suggestions.length > 0;
  return (
    <div className="autocomplete">
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        className="form-control"
        placeholder="Search by place, region or activity"
        value={value}
        aria-label="Search destinations"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(suggestions.length - 1, a + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
          if (e.key === 'Enter' && active >= 0) { e.preventDefault(); onPick(suggestions[active]); setOpen(false); }
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {show && (
        <ul className="autocomplete__list" id={listId} role="listbox">
          {suggestions.map((d, i) => (
            <li key={d.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={cx(i === active && 'is-active')} onMouseDown={(e) => { e.preventDefault(); onPick(d); setOpen(false); }}>
              <strong>{d.name}</strong> <span className="muted">{regionName(d.region)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ExplorePage() {
  useDocumentTitle('Explore destinations');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const sort = params.get('sort') || 'relevance';
  const view = params.get('view') || 'grid';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState(null);

  // Filters live in the URL so results can be bookmarked and shared.
  const setFilters = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(filtersFromParams(params)) : updater;
    setParams(filtersToParams(next, { sort: sort !== 'relevance' && sort, view: view !== 'grid' && view }), { replace: true });
  }, [params, setParams, sort, view]);
  const setOption = (key, value) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value); else p.delete(key);
    setParams(p, { replace: true });
  };

  const results = useMemo(() => sortDestinations(filterDestinations(DESTINATIONS, filters), sort), [filters, sort]);
  const chips = activeFilterChips(filters);
  const removeChip = (c) => setFilters((f) => {
    if (c.key === 'hidden') return { ...f, hidden: false };
    if (c.key === 'q') return { ...f, q: '' };
    return { ...f, [c.key]: f[c.key].filter((x) => x !== c.id) };
  });
  const clearAll = () => setFilters(EMPTY_FILTERS);

  return (
    <div className='page page--explore'>
      <header className='page-head page-head--u3 container-wide'>
        <Eyebrow urdu="دریافت">Explore</Eyebrow>
        <h1>Find your place in Pakistan</h1>
        <div className='explore-search'>
          <DestinationAutocomplete value={filters.q} onChange={(q) => setFilters((f) => ({ ...f, q }))} onPick={(d) => navigate(`/destinations/${d.id}`)} />
        </div>
      </header>
      <div className='container-wide explore-layout'>
        <aside className='explore-sidebar d-none d-lg-block' aria-label='Filters'>
          <div className='explore-sidebar__head'>
            <h2 className='h-sm'>Filters</h2>
            {chips.length > 0 && <button type='button' className='btn-link-plain' onClick={clearAll}>Clear all</button>}
          </div>
          <FilterPanel filters={filters} setFilters={setFilters} resultCount={results.length} />
        </aside>
        <section className='explore-results' aria-label='Results'>
          <div className='toolbar toolbar--u3'>
            <button type='button' className='btn btn-ghost d-lg-none toolbar__filters' onClick={() => setDrawerOpen(true)}>
              <SlidersHorizontal size={16} aria-hidden='true' /> Filters{chips.length ? ` (${chips.length})` : ''}
            </button>
            <p className='toolbar__count' aria-live='polite'><strong>{results.length}</strong> of {DESTINATIONS.length} places</p>
            <label className='toolbar__sort'>
              <span className='visually-hidden'>Sort by</span>
              <select className='form-select form-select-sm' value={sort} onChange={(e) => setOption('sort', e.target.value === 'relevance' ? '' : e.target.value)}>
                <option value='relevance'>Sort: Recommended</option>
                <option value='price'>Sort: Lowest tour rate</option>
                <option value='name'>Sort: Name A–Z</option>
              </select>
            </label>
            <div className='segmented' role='group' aria-label='View'>
              {[{ id: 'grid', icon: LayoutGrid, label: 'Grid view' }, { id: 'list', icon: List, label: 'List view' }, { id: 'map', icon: MapIcon, label: 'Map and list view' }].map((v) => (
                <button key={v.id} type='button' aria-pressed={view === v.id} className={cx(view === v.id && 'is-on')} onClick={() => setOption('view', v.id === 'grid' ? '' : v.id)} aria-label={v.label}>
                  <v.icon size={18} aria-hidden='true' />
                </button>
              ))}
            </div>
          </div>
          {chips.length > 0 && (
            <div className='active-chips' aria-label='Active filters'>
              {chips.map((c) => (
                <button key={`${c.key}-${c.id}`} type='button' className='active-chip' onClick={() => removeChip(c)} aria-label={`Remove filter ${c.label}`}>
                  {c.label} <X size={14} aria-hidden='true' />
                </button>
              ))}
              <button type='button' className='btn-link-plain' onClick={clearAll}>Clear all</button>
            </div>
          )}
          {sort === 'price' && <p className='note'><Info size={14} aria-hidden='true' /> Sorted by the lowest sourced tour rate. Places without a sourced rate are listed last.</p>}
          {results.length === 0 ? (
            <EmptyState icon={Compass} title='No places match all of those filters' actions={
              <>
                <button type='button' className='btn btn-primary' onClick={clearAll}>Clear filters</button>
                <Link to='/quiz' className='btn btn-ghost'>Take the quiz instead</Link>
              </>
            }>
              Try removing a filter — for example the season or trip length — or browse a broader category like {['Heritage', 'Valleys', 'Lakes'].join(', ')}.
            </EmptyState>
          ) : view === 'map' ? (
            <div className='split-view'>
              <ul className='split-view__list'>
                {results.map((d) => (
                  <li key={d.id}>
                    <button type='button' className={cx('split-item', selected === d.id && 'is-on')} onClick={() => setSelected(d.id)} aria-pressed={selected === d.id}>
                      <DestinationImage destination={d} className='split-item__img' />
                      <span><strong>{d.name}</strong><span className='muted'>{regionName(d.region)}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              <MapPanel destinations={results} selectedId={selected} onSelect={setSelected} />
            </div>
          ) : (
            <div className={cx(view === 'list' ? 'result-list' : 'result-grid')}>
              {results.map((d) => <DestinationCard key={d.id} destination={d} variant={view === 'list' ? 'list' : 'grid'} />)}
            </div>
          )}
        </section>
      </div>
      <Modal open={drawerOpen} onClose={() => setDrawerOpen(false)} title='Filters' variant='sheet' className='filter-sheet' footer={
        <>
          <button type='button' className='btn btn-ghost' onClick={clearAll}>Clear</button>
          <button type='button' className='btn btn-primary' onClick={() => setDrawerOpen(false)}>Show {results.length} place{results.length === 1 ? '' : 's'}</button>
        </>
      }>
        <FilterPanel filters={filters} setFilters={setFilters} resultCount={results.length} />
      </Modal>
    </div>
  );
}

// Destination & Package Views

// Destination gallery
const useGallery = (d) => (d ? destinationMedia(d.id).gallery : []);

function Lightbox({ images, index, onClose, onIndex, title }) {
  const open = index != null;
  const img = open ? images[index] : null;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') onIndex((index + 1) % images.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + images.length) % images.length);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, index, images.length, onIndex]);
  return (
    <Modal open={open} onClose={onClose} title={`${title} — photo ${index != null ? index + 1 : ''} of ${images.length}`} variant="full" className="lightbox">
      <AnimatePresence mode="wait">
        {img && (
          <motion.figure key={img.id} className="lightbox__figure" initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: MOTION.base, ease: MOTION.ease }}>
            <MediaImage image={img} className="lightbox__img" eager sizes="100vw" />
            <figcaption>
              <span className="lightbox__caption">{img.caption || img.title}{(img.isIllustration || img.isGenerated) && <span className="tag-illustration">Illustration</span>}</span>
              <MediaCredit image={img} />
            </figcaption>
          </motion.figure>
        )}
      </AnimatePresence>
      {images.length > 1 && (
        <div className="lightbox__nav">
          <button type="button" className="icon-btn icon-btn--lg" onClick={() => onIndex((index - 1 + images.length) % images.length)} aria-label="Previous photo"><ChevronLeft size={24} aria-hidden="true" /></button>
          <button type="button" className="icon-btn icon-btn--lg" onClick={() => onIndex((index + 1) % images.length)} aria-label="Next photo"><ChevronRight size={24} aria-hidden="true" /></button>
        </div>
      )}
    </Modal>
  );
}

async function shareOrCopy(title, url, notify) {
  try {
    if (navigator.share) { await navigator.share({ title, url }); return; }
    await navigator.clipboard.writeText(url);
    notify('Link copied to your clipboard');
  } catch (err) {
    if (err?.name !== 'AbortError') notify('Couldn’t share automatically — copy the address from your browser bar.', { tone: 'warn' });
  }
}

// Voice narration
function Narration({ id, title, text }) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const { notify } = useApp();
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { if (supported) window.speechSynthesis.cancel(); }, [id, supported]);
  useEffect(() => { setSpeaking(false); }, [id]);
  if (!supported) return null;
  const start = () => {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = (e) => {
      setSpeaking(false);
      // "interrupted"/"canceled" are our own Stop; anything else means the device has no usable voice.
      if (!['interrupted', 'canceled'].includes(e.error)) notify('Your device couldn’t read this aloud. The full text is on this page.', { tone: 'warn' });
    };
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  };
  const stop = () => { window.speechSynthesis.cancel(); setSpeaking(false); };
  return (
    <>
      <button type="button" className={cx('btn btn-ghost', speaking && 'is-on')} aria-pressed={speaking} onClick={speaking ? stop : start}>
        {speaking ? <Square size={15} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />} {speaking ? 'Stop reading' : 'Listen'}
      </button>
      <AnimatePresence>
        {speaking && (
          <motion.div className="narration" role="region" aria-label={`Transcript: ${title}`} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: MOTION.base }}>
            <p className="narration__note"><Volume2 size={14} aria-hidden="true" /> Reading aloud with your device’s voice</p>
            <p className="narration__text">{text}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// Destination reviews — customer-facing review experience, built on the Phase 9C/9D backend.

const REVIEW_STATUS_LABELS = { pending: 'Awaiting approval', published: 'Published', rejected: 'Not approved' };

function StarRatingDisplay({ rating, size = 16 }) {
  return (
    <span className="star-rating" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} aria-hidden="true" className={cx('star-rating__star', n <= rating && 'is-filled')} fill={n <= rating ? 'currentColor' : 'none'} />
      ))}
    </span>
  );
}

// A plain button group, not native radio inputs, so the existing visual star styling is easy to apply
function StarRatingInput({ value, onChange }) {
  const [hoverValue, setHoverValue] = useState(0);
  const display = hoverValue || value;
  return (
    <div className="star-rating-input" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`Rate ${n} out of 5`}
          className={cx('star-rating-input__star', n <= display && 'is-filled')}
          onMouseEnter={() => setHoverValue(n)}
          onMouseLeave={() => setHoverValue(0)}
          onFocus={() => setHoverValue(n)}
          onBlur={() => setHoverValue(0)}
          onClick={() => onChange(n)}
        >
          <Star size={26} aria-hidden="true" fill={n <= display ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}

// The distribution bar widths are purely decorative — the actual count next to each bar is what a screen reader
function RatingDistribution({ distribution, count }) {
  return (
    <ul className="rating-distribution" aria-label="Rating distribution">
      {[5, 4, 3, 2, 1].map((star) => {
        const n = distribution?.[star] || 0;
        const pct = count > 0 ? Math.round((n / count) * 100) : 0;
        return (
          <li key={star}>
            <span className="rating-distribution__label">{star} star{star === 1 ? '' : 's'}</span>
            <span className="rating-distribution__bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
            <span className="rating-distribution__count">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ReviewSummary({ summary }) {
  if (!summary || summary.count === 0) {
    return (
      <div className="review-summary review-summary--empty">
        <p className="review-summary__title">No reviews yet</p>
        <p className="muted small mb-0">Be the first to share your experience at this destination.</p>
      </div>
    );
  }
  return (
    <div className="review-summary">
      <div className="review-summary__score">
        <strong>{summary.average.toFixed(1)}</strong><span className="muted"> / 5</span>
        <div><StarRatingDisplay rating={Math.round(summary.average)} /></div>
        <p className="muted small mb-0">Based on {summary.count} published review{summary.count === 1 ? '' : 's'}</p>
      </div>
      <RatingDistribution distribution={summary.distribution} count={summary.count} />
    </div>
  );
}

function ReviewCard({ review }) {
  return (
    <li className="review-card">
      <div className="review-card__head">
        <strong>{review.authorName}</strong>
        <StarRatingDisplay rating={review.rating} size={14} />
      </div>
      {review.title && <h4 className="review-card__title">{review.title}</h4>}
      {review.body && <p className="review-card__body">{review.body}</p>}
      <p className="muted small mb-0">
        {formatDate(review.createdAt)}
        {review.updatedAt && review.updatedAt !== review.createdAt ? ' · edited' : ''}
      </p>
    </li>
  );
}

// The authenticated author's own review — rendered on both the destination page and the Account page's My Reviews panel
function OwnReviewCard({ review, onEdit, onDeleted, destinationLink }) {
  const { notify } = useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const del = async () => {
    setDeleting(true);
    try {
      await reviewsApi.deleteReview(review.id);
      notify('Review deleted.');
      onDeleted();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete your review. Please try again.', { tone: 'warn' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="review-card review-card--own">
      <div className="review-card__head">
        {destinationLink ? <Link to={destinationLink.to}><strong>{destinationLink.label}</strong></Link> : <strong>Your review</strong>}
        <span className={cx('review-status-badge', `review-status-badge--${review.status}`)}>{REVIEW_STATUS_LABELS[review.status] || review.status}</span>
      </div>
      <StarRatingDisplay rating={review.rating} size={14} />
      {review.title && <h4 className="review-card__title">{review.title}</h4>}
      {review.body && <p className="review-card__body">{review.body}</p>}
      {review.status === 'pending' && <p className="muted small">Your review has been submitted and is awaiting administrator approval.</p>}
      {review.status === 'rejected' && review.rejectionReason && (
        <p className="small review-rejection-reason" role="alert"><AlertCircle size={14} aria-hidden="true" /> {review.rejectionReason}</p>
      )}
      <p className="muted small mb-0">{formatDate(review.createdAt)}</p>
      <div className="d-flex gap-2 mt-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Edit</button>
        <button type="button" className="btn btn-ghost btn-sm text-danger-soft" onClick={() => setConfirmOpen(true)}><Trash2 size={14} aria-hidden="true" /> Delete</button>
      </div>
      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Delete this review?" confirmLabel={deleting ? 'Deleting…' : 'Delete review'} danger onConfirm={del}>
        This permanently deletes your review. This can&rsquo;t be undone.
      </ConfirmDialog>
    </div>
  );
}

// Shared create/edit form.
function ReviewForm({ destinationSlug, existingReview, onCancelEdit, onSaved }) {
  const { notify } = useApp();
  const [rating, setRating] = useState(existingReview?.rating || 0);
  const [title, setTitle] = useState(existingReview?.title || '');
  const [body, setBody] = useState(existingReview?.body || '');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (!rating) err.rating = 'Choose a star rating.';
    if (title.length > 120) err.title = 'Keep the title to 120 characters or fewer.';
    if (body.length > 2000) err.body = 'Keep the review to 2,000 characters or fewer.';
    setErrors(err);
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      if (existingReview) {
        await reviewsApi.updateReview(existingReview.id, { rating, title: title.trim(), body: body.trim() });
        notify('Review updated and is awaiting administrator approval.');
      } else {
        await reviewsApi.createReview({ destinationSlug, rating, title: title.trim(), body: body.trim() });
        notify('Your review has been submitted and is awaiting administrator approval.');
        setRating(0); setTitle(''); setBody(''); // only the create path clears — a failed/edit form keeps what the user typed
      }
      onSaved();
    } catch (err2) {
      notify(err2 instanceof ApiError ? err2.message : 'Could not save your review. Please try again.', { tone: 'warn' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="review-form" onSubmit={submit} noValidate>
      {!existingReview && <p className="small muted">A rating alone is enough — a title and review text are optional.</p>}
      {existingReview && <p className="small muted">Saving your changes sends this review for administrator approval again.</p>}
      <fieldset className={cx('field', errors.rating && 'has-error')}>
        <legend>Your rating</legend>
        <StarRatingInput value={rating} onChange={(n) => setRating(n)} />
        {errors.rating && <p className="field__error" role="alert"><AlertCircle size={14} aria-hidden="true" /> {errors.rating}</p>}
      </fieldset>
      <Field label="Title (optional)" error={errors.title} hint={`${title.length}/120`}>
        <input className="form-control" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Your review (optional)" error={errors.body} hint={`${body.length}/2000`}>
        <textarea className="form-control" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : existingReview ? 'Save changes' : 'Submit review'}
        </button>
        {existingReview && <button type="button" className="btn btn-ghost" onClick={onCancelEdit} disabled={submitting}>Cancel</button>}
      </div>
    </form>
  );
}

const REVIEW_SORT_OPTIONS = [
  { id: 'newest', label: 'Newest' },
  { id: 'highest', label: 'Highest rated' },
  { id: 'lowest', label: 'Lowest rated' },
];
const REVIEWS_PAGE_SIZE = 10;

function ReviewsSection({ destinationSlug, destinationName }) {
  const { profile } = useApp();
  const [sort, setSort] = useState('newest');
  const [listStatus, setListStatus] = useState('loading'); // loading | ready | error
  const [moreStatus, setMoreStatus] = useState('idle'); // idle | loading | error
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);

  // The lookup must belong to this traveler and destination before a form is shown.
  const ownKey = profile.signedIn ? JSON.stringify([destinationSlug, profile.email]) : null;
  const [ownLookup, setOwnLookup] = useState({ key: null, status: 'idle', review: null });
  const [ownReloadToken, setOwnReloadToken] = useState(0);
  const [editingOwn, setEditingOwn] = useState(false);
  const ownStatus = ownKey !== null && ownLookup.key === ownKey ? ownLookup.status : 'idle';
  const ownReview = ownStatus === 'ready' ? ownLookup.review : null;

  // Resets and refetches whenever the destination or the chosen sort changes
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setListStatus('loading');
    setPage(1);
    reviewsApi.fetchDestinationReviews(destinationSlug, { page: 1, limit: REVIEWS_PAGE_SIZE, sort }, { signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setPagination(data.pagination);
        setSummary(data.summary);
        setListStatus('ready');
      })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        setListStatus('error');
      });
    return () => { active = false; controller.abort(); };
  }, [destinationSlug, sort]);

  useEffect(() => {
    setEditingOwn(false);
    if (ownKey === null) {
      setOwnLookup({ key: null, status: 'idle', review: null });
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setOwnLookup({ key: ownKey, status: 'loading', review: null });
    reviewsApi.findMyReviewForDestination(destinationSlug, { signal: controller.signal })
      .then((review) => { if (active) setOwnLookup({ key: ownKey, status: 'ready', review }); })
      .catch((err) => {
        if (active && err?.name !== 'AbortError') setOwnLookup({ key: ownKey, status: 'error', review: null });
      });
    return () => { active = false; controller.abort(); };
  }, [destinationSlug, ownKey, ownReloadToken]);

  const reloadOwnReview = () => {
    setEditingOwn(false);
    setOwnLookup({ key: ownKey, status: 'loading', review: null });
    setOwnReloadToken((token) => token + 1);
  };

  const refreshList = useCallback(() => {
    setListStatus('loading');
    reviewsApi.fetchDestinationReviews(destinationSlug, { page: 1, limit: REVIEWS_PAGE_SIZE, sort })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setSummary(data.summary); setPage(1); setListStatus('ready'); })
      .catch(() => setListStatus('error'));
  }, [destinationSlug, sort]);

  const loadMore = () => {
    if (!pagination || page >= pagination.totalPages) return;
    const nextPage = page + 1;
    setMoreStatus('loading');
    reviewsApi.fetchDestinationReviews(destinationSlug, { page: nextPage, limit: REVIEWS_PAGE_SIZE, sort })
      .then((data) => {
        // De-duplicates in case a slow "load more" lands after a refresh already reset the list back to page 1.
        setItems((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...data.items.filter((r) => !seen.has(r.id))];
        });
        setPagination(data.pagination);
        setPage(nextPage);
        setMoreStatus('idle');
      })
      .catch(() => setMoreStatus('error'));
  };

  // A create/edit/delete can change whether this review is published
  const handleOwnReviewChanged = () => {
    setEditingOwn(false);
    reloadOwnReview();
    refreshList();
  };

  const signInNext = encodeURIComponent(`destinations/${destinationSlug}`);

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="review-section">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
        <SectionHeading id="reviews-title" eyebrow="Traveler reviews" title="What travelers say" />
        {items.length > 0 && (
          <label className="small muted d-flex align-items-center gap-2">
            Sort by
            <select className="form-select form-select-sm w-auto" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort reviews">
              {REVIEW_SORT_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        )}
      </div>

      {listStatus === 'loading' && <EmptyState level={4} icon={Loader2} title="Loading reviews…" />}
      {listStatus === 'error' && (
        <EmptyState level={4} icon={AlertCircle} title="Couldn’t load reviews" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={refreshList}>Try again</button>} />
      )}
      {listStatus === 'ready' && (
        <>
          <ReviewSummary summary={summary} />
          {items.length > 0 && (
            <ul className="plain-list review-list">{items.map((r) => <ReviewCard key={r.id} review={r} />)}</ul>
          )}
          {pagination && page < pagination.totalPages && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadMore} disabled={moreStatus === 'loading'}>
              {moreStatus === 'loading' ? 'Loading…' : 'Load more reviews'}
            </button>
          )}
          {moreStatus === 'error' && <p className="small text-danger-soft">Couldn&rsquo;t load more reviews. <button type="button" className="btn-link-plain" onClick={loadMore}>Try again</button></p>}
        </>
      )}

      <div className="review-own-area">
        {!profile.signedIn && (
          <div className="callout callout--plain">
            <Pencil size={18} aria-hidden="true" />
            <div>
              <strong>Share your experience</strong>
              <p><InkText>{`Sign in to write a review for ${destinationName}.`}</InkText></p>
              <Link to={`/account?next=${signInNext}`} className="btn btn-primary btn-sm">Sign in to write a review</Link>
            </div>
          </div>
        )}
        {profile.signedIn && (ownStatus === 'idle' || ownStatus === 'loading') && <p className="muted small" role="status">Checking for your review…</p>}
        {profile.signedIn && ownStatus === 'error' && (
          <EmptyState level={4} icon={AlertCircle} title="Couldn’t check your review" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={reloadOwnReview}>Try again</button>} />
        )}
        {profile.signedIn && ownStatus === 'ready' && (
          ownReview && !editingOwn ? (
            <OwnReviewCard review={ownReview} onEdit={() => setEditingOwn(true)} onDeleted={handleOwnReviewChanged} />
          ) : ownReview && editingOwn ? (
            <ReviewForm destinationSlug={destinationSlug} existingReview={ownReview} onCancelEdit={() => setEditingOwn(false)} onSaved={handleOwnReviewChanged} />
          ) : (
            <ReviewForm destinationSlug={destinationSlug} onSaved={handleOwnReviewChanged} />
          )
        )}
      </div>
    </section>
  );
}

// Account-page notifications panel.
function NotificationsPanel() {
  const { notify, profile } = useApp();
  const who = profile.ownerKey;
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [allPending, setAllPending] = useState(false);
  const mounted = useRef(false);
  const load = useCallback(() => {
    setStatus('loading');
    const waiting = phase14WaitNoteMutations(who);
    const request = waiting ? waiting.then(() => mounted.current ? phase14NotesLoad(who, 2000) : null) : phase14NotesLoad(who, 2000);
    request.then((data) => { if (mounted.current && data) { setItems(data.items); setUnreadCount(data.unreadCount); setStatus('ready'); } })
      .catch(() => { if (mounted.current) setStatus('error'); });
  }, [who]);
  useEffect(() => { mounted.current = true; load(); return () => { mounted.current = false; }; }, [load]);

  const markRead = async (id) => {
    if (!items.some((n) => n._id === id && !n.readAt)) return;
    const finish = phase14BeginNoteMutation(who, id);
    if (!finish) return;
    setPendingIds((ids) => new Set([...ids, id]));
    try {
      const updated = await notificationsApi.markNotificationRead(id);
      if (mounted.current) { setItems((list) => list.map((n) => (n._id === id ? updated : n))); setUnreadCount((c) => Math.max(0, c - 1)); }
      phase14NotesInvalidate(who, (count) => Math.max(0, count - 1));
    } catch (err) {
      if (mounted.current) notify(err instanceof ApiError ? err.message : 'Could not update this notification.', { tone: 'warn' });
    } finally {
      finish();
      if (mounted.current) setPendingIds((ids) => { const next = new Set(ids); next.delete(id); return next; });
    }
  };

  const markAllRead = async () => {
    const finish = phase14BeginNoteMutation(who, PHASE14_ALL_NOTES);
    if (!finish) return;
    setAllPending(true);
    try {
      await notificationsApi.markAllNotificationsRead();
      const now = new Date().toISOString();
      if (mounted.current) { setItems((list) => list.map((n) => (n.readAt ? n : { ...n, readAt: now }))); setUnreadCount(0); }
      phase14NotesInvalidate(who, () => 0);
      if (mounted.current) notify('All notifications marked read.');
    } catch (err) {
      if (mounted.current) notify(err instanceof ApiError ? err.message : 'Could not mark all notifications read.', { tone: 'warn' });
    } finally {
      finish();
      if (mounted.current) setAllPending(false);
    }
  };

  if (status === 'loading') return <EmptyState level={4} icon={Loader2} title="Loading notifications…" />;
  if (status === 'error') {
    return <EmptyState level={4} icon={AlertCircle} title="Couldn’t load notifications" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={load}>Try again</button>} />;
  }
  if (!items.length) {
    return <p className="muted small">You don&rsquo;t have any notifications yet.</p>;
  }

  return (
    <>
      {unreadCount > 0 && (
        <div className="d-flex justify-content-between align-items-center mb-2">
          <span className="small muted">{unreadCount} unread</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={allPending || pendingIds.size > 0} onClick={markAllRead}>Mark all read</button>
        </div>
      )}
      <ul className="plain-list notifications-list">
        {items.map((n) => (
          <li key={n._id} className={cx('notification-item', !n.readAt && 'notification-item--unread')}>
            <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
              <div>
                <strong>{n.title}</strong>
                <p className="mb-1">{n.message}</p>
                {/* A real route+hash — correct whether this panel is ever reached from the Account page itself or, later */}
                {n.resourceType === 'Review' && <Link to="/account#my-reviews" className="btn-link-plain">View in My Reviews</Link>}
                {n.resourceType === 'BookingRequest' && typeof n.resourceId === 'string' && n.resourceId && <Link to={`/account/inquiries/${encodeURIComponent(n.resourceId)}`} className="btn-link-plain">View inquiry summary</Link>}
                <div className="small muted">{formatDate(n.createdAt)}</div>
              </div>
              {!n.readAt && <button type="button" className="btn btn-ghost btn-sm" disabled={allPending || pendingIds.has(n._id)} onClick={() => markRead(n._id)}>Mark read</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

// "My Reviews" on the Account page — reuses OwnReviewCard and ReviewForm exactly as the destination page does
function MyReviewsPanel() {
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState(null);

  const load = useCallback((targetPage = 1) => {
    setStatus('loading');
    reviewsApi.listMyReviews({ page: targetPage, limit: 20 })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setPage(targetPage); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, []);
  useEffect(() => { load(1); }, [load]);

  const handleChanged = () => { setEditingId(null); load(page); };

  if (status === 'loading') return <EmptyState level={4} icon={Loader2} title="Loading your reviews…" />;
  if (status === 'error') {
    return <EmptyState level={4} icon={AlertCircle} title="Couldn’t load your reviews" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => load(page)}>Try again</button>} />;
  }
  if (!items.length) {
    return (
      <EmptyState level={4} icon={Star} title="You haven’t written any reviews yet" actions={<Link to="/explore" className="btn btn-primary btn-sm">Explore destinations</Link>}>
        Visit a destination page to share your experience.
      </EmptyState>
    );
  }

  return (
    <>
      <ul className="plain-list my-reviews-list">
        {items.map((r) => (
          <li key={r.id} className="my-reviews-list__item">
            {editingId === r.id ? (
              <ReviewForm destinationSlug={r.destination?.slug} existingReview={r} onCancelEdit={() => setEditingId(null)} onSaved={handleChanged} />
            ) : (
              <OwnReviewCard
                review={r}
                onEdit={() => setEditingId(r.id)}
                onDeleted={handleChanged}
                destinationLink={r.destination ? { to: `/destinations/${r.destination.slug}`, label: r.destination.name } : null}
              />
            )}
          </li>
        ))}
      </ul>
      {pagination && pagination.totalPages > 1 && (
        <nav className="pagination-row d-flex align-items-center gap-2" aria-label="My reviews pages">
          <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => load(page - 1)}>Previous</button>
          <span className="small muted">Page {page} of {pagination.totalPages}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page >= pagination.totalPages} onClick={() => load(page + 1)}>Next</button>
        </nav>
      )}
    </>
  );
}

// Native disclosure: secondary actions stay in the flow and remain ordinary buttons.
function DestinationActionMore({ visited, children }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const panel = useRef(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const inside = (node) => !!(node && (toggle.current?.contains(node) || panel.current?.contains(node)));
    const dismissOutside = (event) => { if (!inside(event.target)) setOpen(false); };
    const dismissEscape = (event) => {
      if (event.key === 'Escape' && inside(document.activeElement)) {
        toggle.current?.focus({ preventScroll: true });
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissEscape);
    };
  }, [open]);
  const onAction = (event) => {
    if (!event.target.closest?.('button')) return;
    // Return focus before the existing action runs so a newly opened dialog can take focus and later restore it to this
    toggle.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  return (
    <div className="detail-more">
      <button type="button" ref={toggle} className="btn btn-ghost detail-more__toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        More <ChevronDown size={15} className="detail-more__chev" aria-hidden="true" />
        {visited && <><span className="detail-more__dot" aria-hidden="true" /><span className="visually-hidden">, marked visited</span></>}
      </button>
      <div id={panelId} ref={panel} className="detail-more__panel" hidden={!open} onClickCapture={onAction}>
        {children}
      </div>
    </div>
  );
}

function DestinationPage() {
  const { id } = useParams();
  const d = getDestination(id);
  const app = useApp();
  const { recordView } = app;
  const gallery = useGallery(d);
  const [lightbox, setLightbox] = useState(null);
  useDocumentTitle(d ? d.name : 'Destination not found');
  useEffect(() => { if (d) recordView(d.id); }, [d, recordView]);
  if (!d) return <NotFoundPage />;

  const pkgs = packagesFor(d.id);
  const related = d.relatedIds.map(getDestination).filter(Boolean);
  const stories = STORIES.filter((s) => s.destinationIds.includes(d.id));
  const routes = CURATED_ROUTES.filter((r) => r.stops.includes(d.id));
  const fav = app.favorites.includes(d.id);
  const inCompare = app.comparison.includes(d.id);
  const visited = app.visited.includes(d.id);

  return (
    <article className="page page--detail">
      <header className="detail-hero">
        <DestinationImage destination={d} className="detail-hero__img" eager />
        <div className="detail-hero__shade" aria-hidden="true" />
        <div className="container-wide detail-hero__content">
          <nav aria-label="Breadcrumb" className="breadcrumb-trail">
            <Link to="/explore">Explore</Link> <ChevronRight size={14} aria-hidden="true" />
            <Link to={`/explore?region=${d.region}`}>{regionName(d.region)}</Link> <ChevronRight size={14} aria-hidden="true" />
            <span aria-current="page">{d.name}</span>
          </nav>
          <p className="detail-hero__coords"><MapPin size={14} aria-hidden="true" /> {d.area} <span className="coord">{formatCoords(d.coords)}</span></p>
          <h1>{d.name}</h1>
          <p className="detail-hero__tagline">{d.tagline}</p>
        </div>
      </header>

      <div className="detail-actions container-wide no-print" role="group" aria-label="Destination actions">
        <button type="button" className={cx('btn btn-ghost', fav && 'is-on')} aria-pressed={fav} onClick={() => app.toggleFavorite(d.id)}><Heart size={16} aria-hidden="true" fill={fav ? 'currentColor' : 'none'} /> {fav ? 'Saved' : 'Save'}</button>
        <button type="button" className={cx('btn btn-ghost', inCompare && 'is-on')} aria-pressed={inCompare} onClick={() => app.toggleCompare(d.id)}><Scale size={16} aria-hidden="true" /> {inCompare ? 'In comparison' : 'Compare'}</button>
        <Narration id={d.id} title={d.name} text={[d.name, d.tagline, ...d.overview].join(' ')} />
        <button type="button" className="btn btn-accent detail-actions__trip ms-lg-auto" onClick={() => app.requestAddToTrip(d.id)}><Plus size={16} aria-hidden="true" /> Add to trip</button>
        <DestinationActionMore key={d.id} visited={visited}>
          <button type="button" className="btn btn-ghost" onClick={() => app.setCollectionPicker(d.id)}><Bookmark size={16} aria-hidden="true" /> Add to collection</button>
          <button type="button" className={cx('btn btn-ghost', visited && 'is-on')} aria-pressed={visited} onClick={() => app.toggleVisited(d.id)}><BadgeCheck size={16} aria-hidden="true" /> {visited ? 'Visited' : 'Mark visited'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => shareOrCopy(d.name, window.location.href, app.notify)}><Share2 size={16} aria-hidden="true" /> Share</button>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print</button>
        </DestinationActionMore>
      </div>

      <div className="container-wide detail-grid">
        <aside className="detail-side" aria-label="Key facts">
          <div className="fact-card">
            <h2 className="h-sub fact-card__title">At a glance</h2>
            <dl>
              <div><dt><Calendar size={16} aria-hidden="true" /> Best time</dt><dd>{d.bestMonths}</dd></div>
              <div><dt><Clock size={16} aria-hidden="true" /> Suggested stay</dt><dd>{durationLabel(d.durationDays)}</dd></div>
              <div><dt><Footprints size={16} aria-hidden="true" /> Effort</dt><dd>{labelOf(DIFFICULTIES, d.difficulty)}</dd></div>
              <div><dt><Wallet size={16} aria-hidden="true" /> Budget feel</dt><dd>{labelOf(BUDGETS, d.budget)}</dd></div>
              <div><dt><Users size={16} aria-hidden="true" /> Good for</dt><dd>{d.companions.map((c) => labelOf(COMPANIONS, c)).join(', ')}</dd></div>
              <div><dt><Compass size={16} aria-hidden="true" /> Style</dt><dd>{d.styles.map((s) => labelOf(STYLES, s)).join(', ')}</dd></div>
            </dl>
            <div className="fact-card__chips">{d.categories.map((c) => <Link key={c} to={`/explore?category=${c}`} className="chip chip--link">{labelOf(CATEGORIES, c)}</Link>)}</div>
            <div className="fact-card__map">
              <ExternalA href={mapsSearchUrl(d.coords)} className="btn btn-ghost btn-sm w-100">Open in Google Maps</ExternalA>
              <ExternalA href={mapsDirectionsUrl(d.coords)} className="btn btn-ghost btn-sm w-100">Get directions</ExternalA>
              <Link to={`/map?focus=${d.id}`} className="btn btn-ghost btn-sm w-100"><MapIcon size={16} aria-hidden="true" /> See on our map</Link>
            </div>
          </div>
          {routes.length > 0 && (
            <div className="side-block">
              <h2 className="h-sub"><RouteIcon size={18} aria-hidden="true" /> On these routes</h2>
              <ul className="plain-list">{routes.map((r) => <li key={r.id}><Link to="/toolkit#routes">{r.title}</Link> <span className="muted small">{r.days}</span></li>)}</ul>
            </div>
          )}
        </aside>

        <div className="detail-main">
          <section aria-labelledby="overview-title">
            <h2 id="overview-title" className="h-section">Overview</h2>
            {d.overview.map((p) => <p key={p.slice(0, 24)} className="detail-lead">{p}</p>)}
          </section>

          {d.id === 'hunza' && /^(1|true)$/i.test(String(import.meta.env.VITE_FLAG_TERRAIN ?? '').trim()) && <AtlasPreview destination={d} />}

          {gallery.length === 0 && import.meta.env.DEV && (
            <p className="dev-note">Development note: {d.name} has no approved local photos yet. Run <code>npm run photos:fetch</code>, review in media-review.html, then <code>npm run photos:validate</code>.</p>
          )}
          {gallery.length > 0 && (
            <section aria-labelledby="gallery-title" className="no-print">
              <h2 id="gallery-title" className="h-section">Gallery</h2>
              <ul className="gallery">
                {gallery.map((img, i) => (
                  <li key={img.id} className={cx(i === 0 && 'gallery__wide')}>
                    <button type="button" className="gallery__btn" onClick={() => setLightbox(i)} aria-label={`Open photo: ${img.alt}`}>
                      <MediaImage image={img} sizes={i === 0 ? '(max-width: 768px) 100vw, 50vw' : '(max-width: 768px) 50vw, 25vw'} />
                    </button>
                  </li>
                ))}
              </ul>
              <Lightbox images={gallery} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} title={d.name} />
            </section>
          )}

          <section aria-labelledby="highlights-title">
            <h2 id="highlights-title" className="h-section">Highlights</h2>
            <ul className="marker-list">{d.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
          </section>

          <div className="row g-4">
            <section className="col-md-6" aria-labelledby="culture-title">
              <h2 id="culture-title" className="h-sub"><Users size={18} aria-hidden="true" /> Culture</h2>
              <p>{d.culture}</p>
            </section>
            <section className="col-md-6" aria-labelledby="food-title">
              <h2 id="food-title" className="h-sub"><Utensils size={18} aria-hidden="true" /> Food</h2>
              <p>{d.food}</p>
            </section>
          </div>

          <section aria-labelledby="prep-title" className="prep-box">
            <h2 id="prep-title" className="h-sub"><Shield size={18} aria-hidden="true" /> Before you go</h2>
            <ul className="tick-list">{d.prep.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="muted small">Road and weather conditions change. Check with local authorities or your operator close to your dates.</p>
          </section>

          <section aria-labelledby="pkgs-title">
            <h2 id="pkgs-title" className="h-section">Tours and published rates</h2>
            {pkgs.length ? (
              <div className="pkg-grid pkg-grid--two">{pkgs.map((p) => <PackageCard key={p.id} pkg={p} />)}</div>
            ) : (
              <div className="callout callout--plain">
                <Info size={18} aria-hidden="true" />
                <div>
                  <strong>No sourced tour rate yet</strong>
                  <p><InkText>We only show prices we can link to an operator’s own page. Plan this one yourself and add your own cost estimates in the trip planner.</InkText></p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => app.requestAddToTrip(d.id)}>Plan it myself</button>
                </div>
              </div>
            )}
          </section>

          <ReviewsSection destinationSlug={d.id} destinationName={d.name} />
        </div>

      </div>

      {stories.length > 0 && (
        <section className="section section--paper no-print" aria-labelledby="dest-stories">
          <div className="container-wide">
            <SectionHeading id="dest-stories" eyebrow="Read" title={`Stories from ${d.name}`} />
            <div className="story-row">{stories.map((s) => <StoryCard key={s.id} story={s} />)}</div>
          </div>
        </section>
      )}

      <section className="section container-wide no-print" aria-labelledby="related-title">
        <SectionHeading id="related-title" eyebrow="Nearby and related" title="Pair it with" />
        <div className="result-grid">{related.map((r) => <DestinationCard key={r.id} destination={r} />)}</div>
      </section>
    </article>
  );
}

function PackagesPage() {
  useDocumentTitle('Published tour rates');
  const [region, setRegion] = useState('');
  const list = TOUR_PACKAGES.filter((p) => !region || p.destinationIds.some((id) => getDestination(id)?.region === region));
  return (
    <div className='page container-wide page--packages'>
      <header className='page-head page-head--plain packages-head'>
        <Eyebrow urdu="سفری نرخ">Tour rates</Eyebrow>
        <h1>Published starting rates</h1>
        <p className='page-lead'>Each rate comes from a named operator’s own website, checked on {formatDate(PRICE_SNAPSHOT_DATE)}. They are starting points for comparison — not quotes, and not a guarantee of availability.</p>
      </header>
      <div className='callout callout--plain packages-note mb-4'>
        <Info size={18} aria-hidden='true' />
        <div>
          <strong>How to read these prices</strong>
          <p><InkText>“From” means an advertised starting rate. We show the price basis exactly as the operator states it — and say so when it isn’t stated. Inclusions, dates and final prices are set by the operator.</InkText></p>
        </div>
      </div>
      <div className='packages-filter d-flex flex-wrap gap-2 mb-3' role='group' aria-label='Filter by region'>
        <ToggleChip pressed={!region} onClick={() => setRegion('')}>All regions</ToggleChip>
        {REGIONS.filter((r) => TOUR_PACKAGES.some((p) => p.destinationIds.some((id) => getDestination(id)?.region === r.id))).map((r) => (
          <ToggleChip key={r.id} pressed={region === r.id} onClick={() => setRegion(r.id)}>{r.name}</ToggleChip>
        ))}
      </div>
      <p className='packages-count' aria-live='polite'>{list.length} published rate{list.length === 1 ? '' : 's'}{region ? ` in ${regionName(region)}` : ''}</p>
      <div className='pkg-grid'>{list.map((p) => <PackageCard key={p.id} pkg={p} />)}</div>
    </div>
  );
}

// Map & Trip Planner Views

// Google Maps loader
let mapsPromise = null;
let mapsAuthFailed = false;
function loadGoogleMaps(key) {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), 12000);
    window.__explorePakistanMapsReady = () => { window.clearTimeout(timer); resolve(window.google.maps); };
    // Google calls this global when the key is invalid or not authorised for this site.
    window.gm_authFailure = () => {
      mapsAuthFailed = true;
      window.clearTimeout(timer);
      reject(new Error('auth'));
      window.dispatchEvent(new Event('explore-pakistan-maps-auth'));
    };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=__explorePakistanMapsReady`;
    script.async = true;
    script.onerror = () => { window.clearTimeout(timer); reject(new Error('network')); };
    document.head.appendChild(script);
  }).catch((err) => { mapsPromise = null; throw err; });
  return mapsPromise;
}

function useGoogleMaps() {
  const [state, setState] = useState(() => (!MAPS_KEY ? 'unavailable' : mapsAuthFailed ? 'error' : window.google?.maps?.Map ? 'ready' : 'loading'));
  useEffect(() => {
    if (!MAPS_KEY) {
      if (import.meta.env.DEV) console.info('[Explore Pakistan] Set VITE_GOOGLE_MAPS_API_KEY in .env.local to enable the interactive map.');
      return undefined;
    }
    let alive = true;
    loadGoogleMaps(MAPS_KEY).then(() => alive && !mapsAuthFailed && setState('ready')).catch(() => alive && setState('error'));
    const onAuth = () => alive && setState('error');
    window.addEventListener('explore-pakistan-maps-auth', onAuth);
    return () => { alive = false; window.removeEventListener('explore-pakistan-maps-auth', onAuth); };
  }, []);
  return state;
}

const MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#efe7d6' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#4a5a5c' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9dcd8' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

// Map fallback
function MapFallback({ destinations, state, ordered = false }) {
  return (
    <div className="map-fallback" role="region" aria-label="Map unavailable — destination list">
      {state !== 'loading' && <SchematicMap stops={ordered ? destinations.map((d) => d.id) : null} />}
      <div className="map-fallback__head">
        <MapPinned size={22} aria-hidden="true" />
        <div>
          <strong>{state === 'loading' ? 'Loading the map…' : 'Every stop on the line, in Google Maps'}</strong>
          <p>{state === 'loading' ? 'This usually takes a moment.' : 'The interactive map isn’t available right now, so the atlas above shows where each place sits. Each one below opens in Google Maps, with directions from where you are.'}</p>
        </div>
      </div>
      {state !== 'loading' && (
        <ul className="map-fallback__list">
          {destinations.map((d) => (
            <li key={d.id}>
              <span><Link to={`/destinations/${d.id}`}>{d.name}</Link><span className="muted small">{regionName(d.region)} · {formatCoords(d.coords)}</span></span>
              <span className="map-fallback__links">
                <ExternalA href={mapsSearchUrl(d.coords)}>Open in Google Maps</ExternalA>
                <ExternalA href={mapsDirectionsUrl(d.coords)}>Directions</ExternalA>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Sensible, non-extreme defaults for the optional 3D perspective
const DEFAULT_3D_TILT = 45;
const DEFAULT_3D_HEADING = 0;

// The four base map types Google's Maps JavaScript API supports via mapTypeId/setMapTypeId
const BASE_MAP_TYPES = [
  { id: 'roadmap', label: 'Roadmap', swatch: 'roadmap' },
  { id: 'satellite', label: 'Satellite', swatch: 'satellite' },
  { id: 'hybrid', label: 'Hybrid', swatch: 'hybrid' },
  { id: 'terrain', label: 'Terrain', swatch: 'terrain' },
];

// Independent live overlays — each a standard Google layer type
const OVERLAY_TYPES = [
  { id: 'traffic', label: 'Traffic', icon: Car },
  { id: 'transit', label: 'Transit', icon: TrainFront },
  { id: 'bicycling', label: 'Bicycling', icon: Bike },
];

// Compact base-map + overlay selector.
function MapLayersControl({ mapType, onMapType, overlays, onToggleOverlay }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const radioRefs = useRef({});
  const triggerId = useId();
  const panelId = useId();

  useEffect(() => {
    if (open) radioRefs.current[mapType]?.focus();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined;
    const onDocPointer = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onDocPointer);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const onFocusOut = (e) => {
    const next = e.relatedTarget;
    if (open && next && rootRef.current && !rootRef.current.contains(next)) setOpen(false);
  };

  const onRadioKeyDown = (e, index) => {
    const last = BASE_MAP_TYPES.length - 1;
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index === last ? 0 : index + 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index === 0 ? last : index - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    if (next === null) return;
    e.preventDefault();
    const id = BASE_MAP_TYPES[next].id;
    onMapType(id);
    radioRefs.current[id]?.focus();
  };

  return (
    <div className='map-layers' ref={rootRef} onBlur={onFocusOut}>
      <button
        type='button'
        ref={triggerRef}
        className={cx('btn btn-light-solid btn-sm map-layers__trigger', open && 'is-on')}
        id={triggerId}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <Layers size={14} aria-hidden='true' /> Layers
      </button>
      {open && (
        <div className='map-layers__panel' id={panelId} role='dialog' aria-label='Map layers'>
          <div className='map-layers__section'>
            <h4 className='map-layers__heading'>Base map</h4>
            <div className='map-layers__grid' role='radiogroup' aria-label='Base map type'>
              {BASE_MAP_TYPES.map((t, i) => {
                const checked = mapType === t.id;
                return (
                  <button
                    key={t.id}
                    type='button'
                    role='radio'
                    ref={(node) => { radioRefs.current[t.id] = node; }}
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    className={cx('map-layers__option', checked && 'is-active')}
                    onClick={() => onMapType(t.id)}
                    onKeyDown={(e) => onRadioKeyDown(e, i)}
                  >
                    <span className={cx('map-layers__swatch', `map-layers__swatch--${t.swatch}`)} aria-hidden='true'>
                      {checked && <Check size={14} aria-hidden='true' />}
                    </span>
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className='map-layers__section'>
            <h4 className='map-layers__heading'>Live overlays</h4>
            <div className='map-layers__overlays'>
              {OVERLAY_TYPES.map((o) => {
                const Icon = o.icon;
                const on = !!overlays[o.id];
                return (
                  <button
                    key={o.id}
                    type='button'
                    role='switch'
                    aria-checked={on}
                    className={cx('map-layers__overlay-btn', on && 'is-on')}
                    onClick={() => onToggleOverlay(o.id)}
                  >
                    <Icon size={15} aria-hidden='true' />
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Google Maps panel
function MapPanel({ destinations, selectedId, onSelect, ordered = false, className }) {
  const state = useGoogleMaps();
  const [mapEl, setMapEl] = useState(null);
  const mapRef = useRef(null);
  const mapElRef = useRef(null);
  const markersRef = useRef(new Map());
  const toolbarRef = useRef(null);
  const previewTitleId = useId();
  const { requestAddToTrip } = useApp();
  // 'unknown' until the map reports back. Only a live 'vector' report unlocks 3D and reset.
  const [renderingType, setRenderingType] = useState('unknown');
  const [is3D, setIs3D] = useState(false);
  // Single source of truth for the base map, shared by the Terrain toggle and the Layers panel.
  const [mapType, setMapType] = useState('roadmap');
  const [overlays, setOverlays] = useState({ traffic: false, transit: false, bicycling: false });
  const overlayLayersRef = useRef({});
  const is3DRef = useRef(false);
  const renderingRef = useRef('unknown');
  const mountedRef = useRef(false);
  const onSelectRef = useRef(onSelect);
  const pendingFitRef = useRef(null);
  const perspectiveTokenRef = useRef(0);
  const perspectiveHandleRef = useRef(null);
  useEffect(() => { is3DRef.current = is3D; }, [is3D]);
  useEffect(() => { onSelectRef.current = onSelect; });

  // Invalidates any pending post-fit perspective restore.
  const cancelPerspective = useCallback(() => {
    perspectiveTokenRef.current += 1;
    const handle = perspectiveHandleRef.current;
    perspectiveHandleRef.current = null;
    handle?.remove?.();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingFitRef.current = null;
      cancelPerspective();
    };
  }, [cancelPerspective]);

  // Strict Mode safe: the map is reused while its canvas element is unchanged
  useEffect(() => {
    if (state !== 'ready' || !mapEl) return undefined;
    const g = window.google.maps;
    let map = mapRef.current;
    if (!map || mapElRef.current !== mapEl) {
      map = new g.Map(mapEl, {
        center: { lat: 30.4, lng: 69.3 }, zoom: 5,
        mapTypeId: 'roadmap',
        // Legacy styles are never passed up front: a vector map rejects them.
        ...(MAPS_MAP_ID ? { mapId: MAPS_MAP_ID } : {}),
        mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false,
        renderingType: g.RenderingType.VECTOR,
        tiltInteractionEnabled: true,
        headingInteractionEnabled: true,
      });
      mapRef.current = map;
      mapElRef.current = mapEl;
    }
    // The requested type is not a guarantee; getRenderingType() is the authority.
    const reportRenderingType = () => {
      const next = String(map.getRenderingType()).toLowerCase();
      renderingRef.current = next;
      setRenderingType(next);
    };
    reportRenderingType();
    const handle = map.addListener('renderingtype_changed', reportRenderingType);
    return () => {
      pendingFitRef.current = null;
      cancelPerspective();
      handle?.remove?.();
      g.event.clearInstanceListeners(map);
    };
  }, [state, mapEl, cancelPerspective]);

  // Raster only, and never with a Map ID. Unresolved types (unknown, uninitialized) change nothing.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapEl || MAPS_MAP_ID) return;
    if (renderingType === 'raster') map.setOptions({ styles: MAP_STYLES });
    else if (renderingType === 'vector') map.setOptions({ styles: null });
  }, [renderingType, mapEl]);

  // Re-apply the chosen 3D perspective once vector is confirmed again; drop pending restores otherwise.
  useEffect(() => {
    if (renderingType !== 'vector' || renderingRef.current !== 'vector') { cancelPerspective(); return; }
    if (is3DRef.current && mapRef.current) {
      mapRef.current.moveCamera({ tilt: DEFAULT_3D_TILT, heading: DEFAULT_3D_HEADING });
    }
  }, [renderingType, mapEl, cancelPerspective]);

  const icon = useCallback((selected, label) => ({
    path: window.google.maps.SymbolPath.CIRCLE,
    scale: selected ? 11 : label ? 10 : 7,
    fillColor: selected ? '#C79638' : '#96431F',
    fillOpacity: 1,
    strokeColor: '#19110C',
    strokeWeight: selected ? 3 : 2,
  }), []);

  // fitBounds resets tilt and heading, so restore them once the camera is idle.
  const restorePerspective = useCallback((map) => {
    cancelPerspective();
    if (!map || !is3DRef.current || renderingRef.current !== 'vector') return;
    const token = perspectiveTokenRef.current;
    perspectiveHandleRef.current = window.google.maps.event.addListenerOnce(map, 'idle', () => {
      if (token !== perspectiveTokenRef.current) return;
      perspectiveHandleRef.current = null;
      if (!mountedRef.current || mapRef.current !== map || !is3DRef.current || renderingRef.current !== 'vector') return;
      map.moveCamera({ tilt: DEFAULT_3D_TILT, heading: DEFAULT_3D_HEADING });
    });
  }, [cancelPerspective]);

  // One latest camera intent, separate from an already-executed fit's idle restoration.
  const scheduleCamera = useCallback((map, kind, fn) => {
    const el = mapElRef.current;
    if (!map || !el) return;
    const run = () => {
      if (!mountedRef.current || mapRef.current !== map || mapElRef.current !== el) return;
      if (kind === 'fit') cancelPerspective();
      fn();
    };
    const hasLayout = (el.ownerDocument.documentElement.clientWidth || 0) > 0;
    const hidden = hasLayout && typeof ResizeObserver !== 'undefined' && (el.clientWidth === 0 || el.clientHeight === 0);
    if (hidden) { pendingFitRef.current = { kind, run }; return; }
    pendingFitRef.current = null;
    run();
  }, [cancelPerspective]);

  useEffect(() => {
    if (!mapEl || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (mapEl.clientWidth === 0 || mapEl.clientHeight === 0) return;
      if (mapElRef.current !== mapEl) return;
      const pending = pendingFitRef.current;
      if (!pending) return;
      pendingFitRef.current = null;
      pending.run();
    });
    observer.observe(mapEl);
    return () => observer.disconnect();
  }, [mapEl]);

  const ids = destinations.map((d) => d.id).join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (state !== 'ready' || !mapEl || !map) return undefined;
    const g = window.google.maps;
    const markers = markersRef.current;
    markers.forEach((m) => { g.event.clearInstanceListeners(m); m.setMap(null); });
    markers.clear();
    const bounds = new g.LatLngBounds();
    destinations.forEach((d, i) => {
      const label = ordered ? { text: String(i + 1), color: '#ffffff', fontSize: '11px', fontWeight: '700' } : undefined;
      const m = new g.Marker({ position: d.coords, map, title: d.name, icon: icon(d.id === selectedId, label), label });
      m.addListener('click', () => onSelectRef.current?.(d.id));
      markers.set(d.id, m);
      bounds.extend(d.coords);
    });
    if (destinations.length > 1) {
      scheduleCamera(map, 'fit', () => { map.fitBounds(bounds, 48); restorePerspective(map); });
    } else if (destinations.length === 1) {
      scheduleCamera(map, 'fit', () => { map.setCenter(destinations[0].coords); map.setZoom(9); restorePerspective(map); });
    }
    return () => {
      markers.forEach((m) => { g.event.clearInstanceListeners(m); m.setMap(null); });
      markers.clear();
      // Filter changes invalidate queued geometry, not an already-executed fit's idle restoration.
      pendingFitRef.current = null;
    };
  }, [state, ids, ordered, mapEl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state !== 'ready') return;
    markersRef.current.forEach((m, id) => m.setIcon(icon(id === selectedId, ordered ? m.getLabel() : undefined)));
    const sel = getDestination(selectedId);
    const map = mapRef.current;
    // Selection is a newer camera intent than a queued filter fit.
    if (sel && map) scheduleCamera(map, 'selection', () => map.panTo(sel.coords));
    else if (pendingFitRef.current?.kind === 'selection') pendingFitRef.current = null;
  }, [selectedId, state, icon, ordered, mapEl, ids, scheduleCamera]);

  const fitAll = () => {
    const map = mapRef.current;
    if (!map || !destinations.length) return;
    const b = new window.google.maps.LatLngBounds();
    destinations.forEach((d) => b.extend(d.coords));
    scheduleCamera(map, 'fit', () => { map.fitBounds(b, 48); restorePerspective(map); });
  };

  const vectorConfirmed = renderingType === 'vector';

  const toggle3D = () => {
    const next = !is3D;
    is3DRef.current = next;
    cancelPerspective();
    setIs3D(next);
    mapRef.current?.moveCamera({ tilt: next ? DEFAULT_3D_TILT : 0, heading: next ? DEFAULT_3D_HEADING : 0 });
  };

  const resetOrientation = () => {
    mapRef.current?.moveCamera({ tilt: is3D ? DEFAULT_3D_TILT : 0, heading: is3D ? DEFAULT_3D_HEADING : 0 });
  };

  const applyMapType = useCallback((id) => {
    setMapType(id);
    mapRef.current?.setMapTypeId(id);
  }, []);

  const toggleTerrain = () => applyMapType(mapType === 'terrain' ? 'roadmap' : 'terrain');

  const toggleOverlay = useCallback((kind) => {
    setOverlays((prev) => ({ ...prev, [kind]: !prev[kind] }));
  }, []);

  // Each overlay is created once, then only attached or detached with setMap.
  useEffect(() => {
    if (state !== 'ready' || !mapEl || !mapRef.current) return undefined;
    const g = window.google.maps;
    const refs = overlayLayersRef.current;
    ['traffic', 'transit', 'bicycling'].forEach((kind) => {
      const wantOn = overlays[kind];
      if (wantOn && !refs[kind]) {
        refs[kind] = kind === 'traffic' ? new g.TrafficLayer()
          : kind === 'transit' ? new g.TransitLayer()
          : new g.BicyclingLayer();
      }
      refs[kind]?.setMap(wantOn ? mapRef.current : null);
    });
    return undefined;
  }, [state, overlays, mapEl]);

  useEffect(() => () => {
    Object.values(overlayLayersRef.current).forEach((layer) => layer?.setMap(null));
    overlayLayersRef.current = {};
  }, []);

  const closePreview = () => {
    onSelect?.(null);
    toolbarRef.current?.querySelector('button')?.focus();
  };

  const selected = getDestination(selectedId);
  if (state !== 'ready') return <div className={cx('map-panel', className)}><MapFallback destinations={destinations} state={state} ordered={ordered} /></div>;
  return (
    <div className={cx('map-panel', className)}>
      <div ref={setMapEl} className='map-panel__canvas' role='region' aria-label='Interactive map of destinations' />
      <div className='map-panel__toolbar' role='group' aria-label='Map controls' ref={toolbarRef}>
        <button type='button' className='btn btn-light-solid btn-sm' onClick={fitAll}><MapIcon size={14} aria-hidden='true' /> Fit all</button>
        <MapLayersControl mapType={mapType} onMapType={applyMapType} overlays={overlays} onToggleOverlay={toggleOverlay} />
        <button type='button' className={cx('btn btn-light-solid btn-sm', mapType === 'terrain' && 'is-on')} aria-pressed={mapType === 'terrain'} onClick={toggleTerrain}><Mountain size={14} aria-hidden='true' /> Terrain</button>
        {vectorConfirmed && (
          <>
            <button type='button' className={cx('btn btn-light-solid btn-sm', is3D && 'is-on')} aria-label={is3D ? 'Switch to 2D view' : 'Switch to 3D view'} title='Tilted vector view' onClick={toggle3D}>{is3D ? '2D' : '3D'}</button>
            <button type='button' className='btn btn-light-solid btn-sm' onClick={resetOrientation}><RotateCcw size={14} aria-hidden='true' /> Reset view</button>
          </>
        )}
      </div>
      {selected && (
        <div className='map-preview' role='region' aria-labelledby={previewTitleId}>
          <DestinationImage destination={selected} className='map-preview__img' />
          <div className='map-preview__body'>
            <p className='muted small'>{regionName(selected.region)}</p>
            <h3 id={previewTitleId}>{selected.name}</h3>
            <p className='small'>{selected.tagline}</p>
            <div className='map-preview__actions'>
              <Link to={`/destinations/${selected.id}`} className='btn btn-primary btn-sm'>View</Link>
              <ExternalA href={mapsDirectionsUrl(selected.coords)} className='btn btn-ghost btn-sm'>Directions</ExternalA>
              <button type='button' className='btn btn-ghost btn-sm' onClick={() => requestAddToTrip(selected.id)}><Plus size={14} aria-hidden='true' /> Trip</button>
            </div>
          </div>
          <button type='button' className='icon-btn icon-btn--sm map-preview__close' onClick={closePreview} aria-label='Close preview'><X size={16} aria-hidden='true' /></button>
        </div>
      )}
    </div>
  );
}

function MapPage() {
  useDocumentTitle('Map');
  const [params] = useSearchParams();
  const [region, setRegion] = useState('');
  const [selected, setSelected] = useState(() => {
    const focus = params.get('focus');
    return focus && getDestination(focus) ? focus : null;
  });
  const [mode, setMode] = useState('map');
  const mapButtonRef = useRef(null);
  const list = DESTINATIONS.filter((d) => !region || d.region === region);

  // Reconciled in the handler, not derived at render, so choosing All again cannot resurrect a cleared selection.
  const chooseRegion = (id) => {
    setRegion(id);
    setSelected((cur) => {
      if (!cur) return cur;
      const d = getDestination(cur);
      return d && (!id || d.region === id) ? cur : null;
    });
  };

  const selectFromList = (id) => {
    setSelected(id);
    setMode('map');
    // No-op when the segmented control is hidden at the desktop breakpoint.
    mapButtonRef.current?.focus();
  };

  return (
    <div className='page page--map'>
      <header className='page-head container-wide'>
        <Eyebrow urdu="نقشہ">The atlas</Eyebrow>
        <h1>Every destination on the map</h1>
        <p className='map-count' role='status' aria-live='polite'>{list.length} {list.length === 1 ? 'destination' : 'destinations'}</p>
        <div className='map-controls'>
          <div className='d-flex flex-wrap gap-2' role='group' aria-label='Filter by region'>
            <ToggleChip pressed={!region} onClick={() => chooseRegion('')}>All</ToggleChip>
            {REGIONS.map((r) => <ToggleChip key={r.id} pressed={region === r.id} onClick={() => chooseRegion(r.id)}>{r.name}</ToggleChip>)}
          </div>
          <div className='segmented d-lg-none' role='group' aria-label='Show'>
            <button type='button' ref={mapButtonRef} aria-pressed={mode === 'map'} className={cx(mode === 'map' && 'is-on')} onClick={() => setMode('map')}><MapIcon size={16} aria-hidden='true' /> Map</button>
            <button type='button' aria-pressed={mode === 'list'} className={cx(mode === 'list' && 'is-on')} onClick={() => setMode('list')}><List size={16} aria-hidden='true' /> List</button>
          </div>
        </div>
      </header>
      <div className='container-wide map-layout'>
        <ol className={cx('map-list', mode === 'map' && 'd-none d-lg-block')} aria-label='Destinations'>
          {list.map((d) => (
            <li key={d.id}>
              <button type='button' className={cx('map-list__item', selected === d.id && 'is-on')} aria-pressed={selected === d.id} onClick={() => selectFromList(d.id)}>
                <span className='map-list__name'>{d.name}{selected === d.id && <Check className='map-list__mark' size={14} aria-hidden='true' />}</span>
                <span className='muted small'>{regionName(d.region)}</span>
              </button>
              <span className='map-list__links'>
                <Link to={`/destinations/${d.id}`}>Details</Link>
                <ExternalA href={mapsDirectionsUrl(d.coords)}>Directions</ExternalA>
              </span>
            </li>
          ))}
        </ol>
        <MapPanel destinations={list} selectedId={selected} onSelect={setSelected} className={cx(mode === 'list' && 'd-none d-lg-block')} />
      </div>
    </div>
  );
}

// Trip planner
function PlannerPage() {
  const { tripId } = useParams();
  return tripId ? <TripEditor tripId={tripId} /> : <TripList />;
}

function TripList() {
  useDocumentTitle('Trip planner');
  const { trips, tripsStatus, createTrip, plan, notify, profile } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [startCity, setStartCity] = useState('Islamabad');
  const location = useLocation();
  const [proposal, setProposal] = useState(undefined);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  // Keep the draft only while this view is open: strip it from the history entry so Back or reload cannot bring it back.
  useEffect(() => {
    const incoming = location.state?.tripProposal;
    setProposal(incoming);
    if (incoming !== undefined) window.history.replaceState({ ...window.history.state, usr: null }, '');
  }, [location.key, location.state]);
  const draft = proposal === undefined ? null : checkTripDraft(proposal);
  const createFromProposal = async () => {
    if (!draft || creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    const t = await createTrip({
      name: draft.name,
      groupSize: draft.groupSize,
      notes: draft.notes,
      ...(draft.startCity ? { startCity: draft.startCity } : {}),
      days: draft.days.map((day) => ({ id: uid('day'), notes: day.notes, stops: day.stops.map((stop) => ({ id: uid('stop'), destinationId: stop.destinationId, note: stop.note })) })),
    });
    creatingRef.current = false;
    if (t) notify(`Created “${t.name}”`);
    if (!mountedRef.current) return;
    setCreating(false);
    if (t) {
      setProposal(undefined);
      navigate(`/plan/${t.id}`);
    }
  };
  const fromIds = (params.get('from') || '').split(',').filter((id) => getDestination(id));
  const create = async (e, overrides = {}) => {
    e?.preventDefault();
    const t = await createTrip({ name: name.trim() || 'My Pakistan trip', startCity, ...overrides });
    if (t) { notify(`Created “${t.name}”`); navigate(`/plan/${t.id}`); }
  };
  const createFromIds = () => create(null, {
    name: `${fromIds.map((id) => getDestination(id).name).join(' + ')} trip`,
    days: fromIds.flatMap((id) => {
      const d = getDestination(id);
      return Array.from({ length: d.durationDays[0] }, (_, i) => ({ id: uid('day'), notes: '', stops: i === 0 ? [{ id: uid('stop'), destinationId: id, note: '' }] : [] }));
    }),
  });
  return (
    <div className="page container-wide phase14-planner phase14-planner--list">
      <header className="page-head page-head--plain phase14-planner__hero">
        <Eyebrow urdu="سفر کا منصوبہ">Trip planner</Eyebrow>
        <h1>Your trips</h1>
        <p className="page-lead">Guest trips are saved in this browser. Signed-in trips are saved to your account. {Number.isFinite(plan.limits.trips) ? `Your ${plan.name} plan includes up to ${plan.limits.trips} trips.` : `Your ${plan.name} plan includes unlimited trips.`}</p>
      </header>
      {proposal !== undefined && (draft ? (
        <section className='panel mb-4 phase14-planner__proposal' aria-labelledby='proposal-heading'>
          <h2 className='h-sub' id='proposal-heading'>Review suggested trip</h2>
          <p>Nothing is saved until you choose “Create trip from suggestion”.</p>
          <p><strong dir='auto'>{draft.name}</strong></p>
          <p className='small'>{draft.days.length} day{draft.days.length === 1 ? '' : 's'} · {draft.groupSize} traveler{draft.groupSize === 1 ? '' : 's'} · {draft.startCity ? `from ${draft.startCity}` : 'starting city not given (planner default applies; you can change it)'}</p>
          <ol className='phase14-planner__proposal-days'>
            {draft.days.map((day, i) => (
              <li key={i}>
                <strong>Day {i + 1}</strong>
                {day.notes && <p dir='auto'>{day.notes}</p>}
                {day.stops.length > 0 && (
                  <ul>{day.stops.map((stop, j) => <li key={j} dir='auto'>{getDestination(stop.destinationId).name}{stop.note ? `: ${stop.note}` : ''}</li>)}</ul>
                )}
              </li>
            ))}
          </ol>
          {draft.notes && <p className='small' dir='auto'>Trip notes: {draft.notes}</p>}
          <p className='muted small'>The suggested budget is not copied. Check costs in the planner.</p>
          <div className='phase14-planner__proposal-actions'>
            <button type='button' className='btn btn-primary' onClick={createFromProposal} disabled={creating}>{creating ? 'Creating…' : 'Create trip from suggestion'}</button>
            <button type='button' className='btn btn-ghost' onClick={() => setProposal(undefined)} disabled={creating}>Discard suggestion</button>
            <Link to='/concierge'>Back to conversation</Link>
          </div>
        </section>
      ) : (
        <section className='panel mb-4 phase14-planner__proposal' role='alert'>
          <h2 className='h-sub'>Suggestion unavailable</h2>
          <p>This suggestion has details the planner can’t accept, so nothing was created. Ask the concierge for a revised plan, or use the New trip form.</p>
          <div className='phase14-planner__proposal-actions'>
            <Link to='/concierge' className='btn btn-primary'>Back to conversation</Link>
            <button type='button' className='btn btn-ghost' onClick={() => setProposal(undefined)}>Dismiss</button>
          </div>
        </section>
      ))}
      {fromIds.length > 0 && (
        <div className="callout mb-4 phase14-planner__callout">
          <RouteIcon size={18} aria-hidden="true" />
          <div>
            <strong>Start a trip with {fromIds.map((id) => getDestination(id).name).join(' and ')}?</strong>
            <p><InkText>We’ll add a day for each suggested night. You can rearrange everything afterwards.</InkText></p>
            <button type="button" className="btn btn-primary btn-sm" onClick={createFromIds}>Create this trip</button>
          </div>
        </div>
      )}
      <div className="row g-4 phase14-planner__layout">
        <div className="col-lg-4">
          <form className="panel phase14-planner__create" onSubmit={create}>
            <h2 className="h-sub">New trip</h2>
            <Field label="Trip name"><input className="form-control" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hunza in April" maxLength={80} /></Field>
            <Field label="Starting city">
              <select className="form-select" value={startCity} onChange={(e) => setStartCity(e.target.value)}>
                {CITIES.map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <button type="submit" className="btn btn-primary w-100"><Plus size={16} aria-hidden="true" /> Create trip</button>
            <p className="muted small mt-3">Or let the <Link to="/concierge">concierge</Link> draft one for you.</p>
          </form>
        </div>
        <div className="col-lg-8 phase14-planner__results">
          {profile.signedIn && tripsStatus === 'loading' ? (
            <div className="phase14-planner__empty">
              <EmptyState icon={Loader2} title="Loading your trips…" aria-busy="true">
                Fetching your saved trips from your account.
              </EmptyState>
            </div>
          ) : profile.signedIn && tripsStatus === 'error' ? (
            <div className="phase14-planner__empty">
              <EmptyState icon={RouteIcon} title="Could not load your trips" actions={<button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>}>
                Check your connection and refresh the page.
              </EmptyState>
            </div>
          ) : trips.length === 0 ? (
            <div className="phase14-planner__empty">
              <EmptyState icon={RouteIcon} title="No trips yet" actions={<><Link to="/quiz" className="btn btn-ghost">Find a destination</Link><Link to="/concierge" className="btn btn-primary">Ask the concierge</Link></>}>
                Create a trip using the form, or add places from any destination page with “Add to trip”.
              </EmptyState>
            </div>
          ) : (
            <ul className="trip-cards phase14-planner__cards">
              {trips.map((t) => {
                const ids = tripDestinationIds(t);
                const budget = tripBudget(t);
                return (
                  <li key={t.id}>
                    <Link to={`/plan/${t.id}`} className="trip-card phase14-planner__card">
                      <span className="trip-card__thumbs" aria-hidden="true">
                        {ids.slice(0, 3).map((id) => <DestinationImage key={id} destination={getDestination(id)} />)}
                        {!ids.length && <ContourArt />}
                      </span>
                      <span className="trip-card__body">
                        <strong className="phase14-planner__card-title">{t.name}</strong>
                        <span className="muted small phase14-planner__meta">{t.days.length} days · from {t.startCity} · {ids.length} place{ids.length === 1 ? '' : 's'}</span>
                        <span className="small phase14-planner__route">{ids.map((id) => getDestination(id).name).join(' → ') || 'No stops yet'}</span>
                        {budget.total > 0 && <span className="small phase14-planner__estimate">Estimated {formatPkr(budget.total)}</span>}
                      </span>
                      <ChevronRight size={20} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function AddStopDialog({ open, onClose, onAdd, dayLabel }) {
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  useEffect(() => { if (open) { setQ(''); setRegion(''); } }, [open]);
  const list = DESTINATIONS.filter((d) => matchesQuery(d, q) && (!region || d.region === region));
  return (
    <Modal open={open} onClose={onClose} title={`Add a stop to ${dayLabel}`} variant="side">
      <div className="row g-2 mb-3">
        <div className="col-7"><Field label="Search"><input className="form-control" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Place or activity" data-autofocus /></Field></div>
        <div className="col-5"><Field label="Region"><select className="form-select" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All</option>{REGIONS.map((r) => <option key={r.id} value={r.id}>{r.short}</option>)}</select></Field></div>
      </div>
      {list.length === 0 && <p className="muted">No places match. Try another word.</p>}
      <ul className="pick-list">
        {list.map((d) => (
          <li key={d.id}>
            <DestinationImage destination={d} className="pick-list__img" />
            <span><strong>{d.name}</strong><span className="muted small">{regionName(d.region)} · {durationLabel(d.durationDays)}</span></span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onAdd(d.id)}>Add</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onClose, danger }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose} data-autofocus>Cancel</button>
        <button type="button" className={cx('btn', danger ? 'btn-danger-soft' : 'btn-primary')} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
      </>
    }>
      <p>{children}</p>
    </Modal>
  );
}

// Road distance / fuel-cost estimator — lets the traveller turn their own itinerary into an estimated road distance
function TransportEstimator({ trip, onApply }) {
  const [mode, setMode] = useState('car');
  const modeConfig = getTransportMode(mode);
  const [fuelPrice, setFuelPrice] = useState('');
  const [consumption, setConsumption] = useState(modeConfig.defaultConsumptionLPer100Km ?? '');
  const [speed, setSpeed] = useState(modeConfig.defaultAvgSpeedKmh ?? '');

  const changeMode = (id) => {
    const next = getTransportMode(id);
    setMode(id);
    setConsumption(next.defaultConsumptionLPer100Km ?? '');
    setSpeed(next.defaultAvgSpeedKmh ?? '');
  };

  const points = useMemo(() => {
    const originCity = CITIES.find((c) => c.name === trip.startCity);
    const origin = originCity ? { id: originCity.id, label: originCity.name, lat: originCity.lat, lng: originCity.lng } : null;
    const stops = trip.days.flatMap((d) => d.stops.map((s) => {
      const dest = getDestination(s.destinationId);
      return dest ? { id: dest.id, label: dest.name, lat: dest.coords.lat, lng: dest.coords.lng } : { id: s.destinationId, label: 'Unknown stop' };
    }));
    return origin ? [origin, ...stops] : stops;
  }, [trip.startCity, trip.days]);

  const result = useMemo(() => estimateTripTransport(points, {
    mode,
    fuelPricePerLitre: toNumber(fuelPrice) || undefined,
    consumptionLPer100Km: toNumber(consumption) || undefined,
    avgSpeedKmh: toNumber(speed) || undefined,
  }), [points, mode, fuelPrice, consumption, speed]);

  if (points.length < 2) {
    return (
      <div className="transport-estimator mt-3">
        <h3 className="h-xs">Estimate transport cost</h3>
        <p className="muted small">Add a starting city and at least one stop to your itinerary to estimate road distance and fuel cost.</p>
      </div>
    );
  }

  return (
    <details className="transport-estimator mt-3">
      <summary><Car size={16} aria-hidden="true" /> Estimate transport cost from your itinerary</summary>
      <p className="muted small">
        Road distance is estimated from straight-line distance between stops, not a measured route — actual roads
        are longer and may be closed or seasonal. Enter your own fuel price; prices change often and this project
        never invents one. Check {' '}
        <ExternalA href="https://ogra.org.pk/price-publications" className="d-inline">OGRA's current price publications</ExternalA>.
      </p>
      {!modeConfig.supportsRoadEstimate && (
        <p className="status-pill status-pill--over">Road-distance estimation isn't available for flights — enter your own transport estimate above instead.</p>
      )}
      <div className="row g-2">
        <div className="col-6">
          <Field label="Transport mode">
            <select className="form-select" value={mode} onChange={(e) => changeMode(e.target.value)}>
              {TRANSPORT_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </Field>
        </div>
        <div className="col-6"><Field label="Fuel price (PKR / litre)" hint="Your own current rate"><NumberInput step={1} value={fuelPrice} onChange={setFuelPrice} /></Field></div>
        {modeConfig.supportsRoadEstimate && (
          <>
            <div className="col-6"><Field label="Consumption (L / 100km)" hint="Typical, adjust for your vehicle"><NumberInput step={0.5} value={consumption} onChange={setConsumption} /></Field></div>
            <div className="col-6"><Field label="Average speed (km/h)" hint="Typical, adjust for conditions"><NumberInput step={5} value={speed} onChange={setSpeed} /></Field></div>
          </>
        )}
      </div>
      {result.supported && (
        <>
          <ul className="transport-estimator__legs">
            {result.legs.map((leg, i) => (
              <li key={i}>
                {leg.from?.label || 'Unknown'} → {leg.to?.label || 'Unknown'}:{' '}
                {leg.unavailable ? <span className="muted">distance unavailable (no sourced coordinates)</span> : <>~{Math.round(leg.roadDistanceKm)} km (estimated)</>}
              </li>
            ))}
          </ul>
          <p>
            <strong>Estimated total: ~{Math.round(result.totalRoadDistanceKm)} km</strong>
            {result.totalTimeHours != null && <> · ~{result.totalTimeHours.toFixed(1)} hours driving</>}
            {result.totalFuelCost != null && <> · ~{formatPkr(Math.round(result.totalFuelCost))} fuel</>}
          </p>
          {result.hasUnavailableLegs && <p className="muted small">Some legs couldn't be estimated — a stop in this itinerary has no sourced coordinates.</p>}
          {result.totalFuelCost != null && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onApply(Math.round(result.totalFuelCost))}>
              Use {formatPkr(Math.round(result.totalFuelCost))} as transport total
            </button>
          )}
        </>
      )}
    </details>
  );
}

// Suppliers relevant to this trip's own itinerary — only ever published, approved suppliers
function TripSuppliersPanel({ trip, destinations }) {
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [suppliers, setSuppliers] = useState([]);
  const [enquiring, setEnquiring] = useState(null); // { supplier, destinationSlug }
  const slugs = useMemo(() => [...new Set(destinations.map((d) => d.id))], [destinations]);

  useEffect(() => {
    if (!slugs.length) { setSuppliers([]); setStatus('idle'); return; }
    let active = true;
    setStatus('loading');
    Promise.all(slugs.map((slug) => suppliersApi.listSuppliers({ destination: slug, limit: 5 }).then((r) => r.items.map((s) => ({ ...s, _matchedSlug: slug })))))
      .then((results) => {
        if (!active) return;
        const byId = new Map();
        results.flat().forEach((s) => { if (!byId.has(s._id)) byId.set(s._id, s); });
        setSuppliers([...byId.values()]);
        setStatus('ready');
      })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [slugs]);

  if (status === 'idle') return null;
  if (status === 'loading') return <section className="panel" aria-label="Suppliers for this trip"><p className="muted small">Looking for suppliers near your stops…</p></section>;
  if (status === 'error') return null; // non-critical — the trip planner works fine without this panel
  if (!suppliers.length) return null;

  return (
    <section className="panel" aria-labelledby="trip-suppliers-title">
      <h2 id="trip-suppliers-title" className="h-sub"><Briefcase size={18} aria-hidden="true" /> Suppliers near your stops</h2>
      <p className="muted small">From the public partners directory — not a guarantee of availability. <Link to="/partners">Browse all partners</Link>.</p>
      <ul className="plain-list">
        {suppliers.map((s) => (
          <li key={s._id} className="d-flex justify-content-between align-items-start gap-2 py-2" style={{ borderBottom: '1px solid var(--line)' }}>
            <div>
              <strong>{s.canonicalName}</strong>
              <div className="small muted">{PARTNER_BUSINESS_TYPE_LABEL[s.businessType] || s.businessType}</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEnquiring({ supplier: s, destinationSlug: s._matchedSlug })}>
              <Send size={14} aria-hidden="true" /> Enquire
            </button>
          </li>
        ))}
      </ul>
      <Modal open={!!enquiring} onClose={() => setEnquiring(null)} title={enquiring ? `Enquire — ${enquiring.supplier.canonicalName}` : ''} variant="side">
        {enquiring && (
          <SupplierEnquiryForm
            supplier={enquiring.supplier}
            // A guest trip's id is a local uid, not a real Mongo id — the backend only accepts a genuine ObjectId for tripId
            sourceTripId={/^[0-9a-fA-F]{24}$/.test(trip.id) ? trip.id : undefined}
            sourceDestinationSlug={enquiring.destinationSlug}
            onSent={() => setEnquiring(null)}
          />
        )}
      </Modal>
    </section>
  );
}

// Trip editor
function TripEditor({ tripId }) {
  const app = useApp();
  const navigate = useNavigate();
  const trip = app.trips.find((t) => t.id === tripId);
  const [addTo, setAddTo] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [selectedStop, setSelectedStop] = useState(null);
  const reducePlannerMotion = useReducedMotion();
  // Native Tab scrolling can leave a control behind the fixed header or floating actions.
  const keepPlannerFocusVisible = (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !event.currentTarget.contains(target) || !target.matches(':focus-visible')) return;
    requestAnimationFrame(() => {
      if (document.activeElement !== target || !target.isConnected) return;
      const rect = target.getBoundingClientRect();
      const headerBottom = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint?.(x, y);
      if (rect.top < headerBottom + 8 || rect.bottom > window.innerHeight - 8 || x < 0 || x >= window.innerWidth || !hit || !(hit === target || target.contains(hit))) {
        target.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
    });
  };
  useDocumentTitle(trip ? trip.name : 'Trip not found');
  if (!trip) {
    return (
      <div className="page container-wide phase14-planner phase14-planner--missing">
        <div className="phase14-planner__empty">
          <EmptyState level={1} icon={RouteIcon} title="We couldn’t find that trip" actions={<Link className="btn btn-primary" to="/plan">See your trips</Link>}>
            It may have been deleted, or it was created in a different browser.
          </EmptyState>
        </div>
      </div>
    );
  }
  const update = (patch) => app.updateTrip(trip.id, patch);
  const setDays = (fn) => app.updateTrip(trip.id, (t) => ({ days: fn(t.days) }));
  const setCost = (key, value) => app.updateTrip(trip.id, (t) => ({ costs: { ...t.costs, [key]: value } }));
  const budget = tripBudget(trip);
  const ids = tripDestinationIds(trip);
  const orderedStops = trip.days.flatMap((d) => d.stops.map((s) => getDestination(s.destinationId))).filter(Boolean);
  const uniqueOrdered = orderedStops.filter((d, i, arr) => arr.findIndex((x) => x.id === d.id) === i);
  const routeUrl = mapsRouteUrl(trip.startCity, uniqueOrdered.map((d) => d.coords));
  const target = toNumber(trip.budgetTarget);
  const suggestedPkgs = TOUR_PACKAGES.filter((p) => p.destinationIds.some((id) => ids.includes(id)));
  const otherPkgs = TOUR_PACKAGES.filter((p) => !suggestedPkgs.includes(p));

  const moveStop = (dayIdx, stopIdx, delta) => setDays((days) => days.map((d, i) => (i === dayIdx ? { ...d, stops: moveItem(d.stops, stopIdx, stopIdx + delta) } : d)));
  const moveStopToDay = (dayIdx, stopIdx, toDay) => setDays((days) => {
    const stop = days[dayIdx].stops[stopIdx];
    return days.map((d, i) => {
      if (i === dayIdx) return { ...d, stops: d.stops.filter((_, j) => j !== stopIdx) };
      if (i === toDay) return { ...d, stops: [...d.stops, stop] };
      return d;
    });
  });
  const removeStop = (dayIdx, stopIdx) => {
    const name = getDestination(trip.days[dayIdx].stops[stopIdx].destinationId)?.name;
    setDays((days) => days.map((d, i) => (i === dayIdx ? { ...d, stops: d.stops.filter((_, j) => j !== stopIdx) } : d)));
    app.notify(`Removed ${name} from day ${dayIdx + 1}`);
  };
  const updateStopNote = (dayIdx, stopIdx, note) => setDays((days) => days.map((d, i) => (i === dayIdx ? { ...d, stops: d.stops.map((s, j) => (j === stopIdx ? { ...s, note } : s)) } : d)));
  const addPackage = (packageId) => {
    if (!packageId || trip.packages.some((p) => p.packageId === packageId)) return;
    update((t) => ({ packages: [...t.packages, { packageId, quantity: t.groupSize || 1 }] }));
  };

  return (
    <div className="page container-wide trip-editor phase14-planner phase14-planner--editor" onFocusCapture={keepPlannerFocusVisible}>
      <div className="no-print">
        <nav aria-label="Breadcrumb" className="breadcrumb-trail breadcrumb-trail--dark phase14-planner__crumbs"><Link to="/plan">Your trips</Link> <ChevronRight size={14} aria-hidden="true" /> <span aria-current="page">{trip.name}</span></nav>
        <header className="trip-head phase14-planner__head">
          <div className="trip-head__title phase14-planner__title">
            <label htmlFor="trip-name" className="visually-hidden">Trip name</label>
            <div className="phase14-planner__name-wrap">
              <span className="trip-name-input phase14-planner__name-mirror" aria-hidden="true">{trip.name || ' '}</span>
              <textarea id="trip-name" className="trip-name-input" rows={1} value={trip.name} onChange={(e) => update({ name: e.target.value.replace(/[\r\n]+/g, ' ') })} maxLength={80} />
            </div>
            <p className="muted phase14-planner__facts">{trip.days.length} days · from {trip.startCity} · {trip.groupSize} traveller{trip.groupSize === 1 ? '' : 's'}{target > 0 && <> · target {formatPkr(target)} <span className={cx('status-pill', budget.total > target ? 'status-pill--over' : 'status-pill--ok')}>{budget.total > target ? `Over by ${formatPkr(budget.total - target)}` : 'Within target'}</span></>}</p>
          </div>
          <div className="trip-head__actions phase14-planner__actions">
            {routeUrl && <ExternalA href={routeUrl} className="btn btn-ghost btn-sm">Route in Google Maps</ExternalA>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const c = await app.duplicateTrip(trip.id); if (c) { app.notify(`Duplicated as “${c.name}”`); navigate(`/plan/${c.id}`); } }}><Copy size={16} aria-hidden="true" /> Duplicate</button>
            <button type="button" className="btn btn-ghost btn-sm text-danger-soft" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden="true" /> Delete</button>
          </div>
        </header>

        <details className="panel trip-details phase14-planner__details" open={!trip.days.some((d) => d.stops.length)}>
          <summary><Pencil size={16} aria-hidden="true" /> Trip details</summary>
          <div className="row g-3 mt-1">
            <div className="col-sm-6 col-lg-3"><Field label="Starting city"><select className="form-select" value={trip.startCity} onChange={(e) => update({ startCity: e.target.value })}>{CITIES.map((c) => <option key={c.id}>{c.name}</option>)}</select></Field></div>
            <div className="col-sm-6 col-lg-3"><Field label="Start date (optional)"><input type="date" className="form-control" value={trip.startDate} onChange={(e) => update({ startDate: e.target.value })} /></Field></div>
            <div className="col-sm-6 col-lg-3"><Field label="Season"><select className="form-select" value={trip.season} onChange={(e) => update({ season: e.target.value })}><option value="">Not set</option>{SEASONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field></div>
            <div className="col-sm-6 col-lg-3"><Field label="Travellers"><NumberInput min={1} value={trip.groupSize} onChange={(v) => update({ groupSize: v === '' ? 1 : v })} /></Field></div>
            <div className="col-sm-6 col-lg-3"><Field label="Budget target (PKR)" hint="Optional"><NumberInput step={500} value={trip.budgetTarget || ''} onChange={(v) => update({ budgetTarget: v })} /></Field></div>
            <div className="col-sm-6 col-lg-3"><Field label="Travel style"><select className="form-select" value={trip.style} onChange={(e) => update({ style: e.target.value })}><option value="">Not set</option>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field></div>
            <div className="col-lg-6">
              <fieldset className="filter-group"><legend>Interests</legend><div className="filter-group__chips">
                {CATEGORIES.slice(0, 9).map((c) => <ToggleChip key={c.id} pressed={trip.interests.includes(c.id)} onClick={() => update((t) => ({ interests: t.interests.includes(c.id) ? t.interests.filter((x) => x !== c.id) : [...t.interests, c.id] }))}>{c.label}</ToggleChip>)}
              </div></fieldset>
            </div>
            <div className="col-lg-6"><PlaceCalendar label="Trip start date" placeIds={tripDestinationIds(trip)} start={trip.startDate} length={trip.days.length} onChange={({ start }) => update({ startDate: start })} /></div>
            <div className="col-lg-6"><Field label="Trip notes"><textarea className="form-control" rows={6} value={trip.notes} onChange={(e) => update({ notes: e.target.value })} placeholder="Ideas, contacts, things to book…" /></Field></div>
          </div>
        </details>

        <div className="trip-grid phase14-planner__grid">
          <section className="phase14-planner__itinerary" aria-labelledby="itinerary-title">
            <div className="d-flex align-items-center justify-content-between mb-2 phase14-planner__section-head">
              <h2 id="itinerary-title" className="h-section mb-0">Itinerary</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDays((days) => [...days, newDay()])}><Plus size={16} aria-hidden="true" /> Add day</button>
            </div>
            <p className="muted small phase14-planner__caveat">Route order is a suggestion. It doesn’t account for live traffic, weather or road closures.</p>
            <ol className="day-timeline phase14-planner__timeline">
              <AnimatePresence initial={false}>
                {trip.days.map((day, di) => (
                  <motion.li key={day.id} className="day phase14-planner__day" layout={!reducePlannerMotion} initial={reducePlannerMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reducePlannerMotion ? undefined : { opacity: 0, height: 0 }} transition={{ duration: reducePlannerMotion ? 0 : 0.22 }}>
                    <div className="day__marker" aria-hidden="true">{String(di + 1).padStart(2, '0')}</div>
                    <div className="day__body">
                      <div className="day__head">
                        <h3>Day {di + 1}{trip.startDate && <span className="muted small"> · {formatDate(addDaysIso(trip.startDate, di))}</span>}</h3>
                        <div className="day__tools">
                          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setDays((d) => moveItem(d, di, di - 1))} disabled={di === 0} aria-label={`Move day ${di + 1} earlier`}><ArrowUp size={16} aria-hidden="true" /></button>
                          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setDays((d) => moveItem(d, di, di + 1))} disabled={di === trip.days.length - 1} aria-label={`Move day ${di + 1} later`}><ArrowDown size={16} aria-hidden="true" /></button>
                          <button type="button" className="icon-btn icon-btn--sm" onClick={() => { setDays((d) => d.filter((_, i) => i !== di)); app.notify(`Removed day ${di + 1}`); }} disabled={trip.days.length === 1} aria-label={`Remove day ${di + 1}`}><Trash2 size={16} aria-hidden="true" /></button>
                        </div>
                      </div>
                      {day.stops.length === 0 && <p className="day__empty">Free day — add a place or leave it for rest and travel.</p>}
                      <ul className="stops">
                        <AnimatePresence initial={false}>
                          {day.stops.map((stop, si) => {
                            const d = getDestination(stop.destinationId);
                            if (!d) return null;
                            return (
                              <motion.li key={stop.id} layout={!reducePlannerMotion} className={cx('stop', 'phase14-planner__stop', selectedStop === d.id && 'is-on')} initial={reducePlannerMotion ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={reducePlannerMotion ? undefined : { opacity: 0, x: 8 }} transition={{ duration: reducePlannerMotion ? 0 : 0.2 }}>
                                <DestinationImage destination={d} className="stop__img" />
                                <div className="stop__body">
                                  <button type="button" className="stop__name" onClick={() => setSelectedStop(d.id)}>{d.name}</button>
                                  <label className="visually-hidden" htmlFor={`note-${stop.id}`}>Note for {d.name}</label>
                                  <input id={`note-${stop.id}`} className="form-control form-control-sm" value={stop.note} onChange={(e) => updateStopNote(di, si, e.target.value)} placeholder="Add a note" maxLength={160} />
                                </div>
                                <div className="stop__tools">
                                  <button type="button" className="icon-btn icon-btn--sm" onClick={() => moveStop(di, si, -1)} disabled={si === 0} aria-label={`Move ${d.name} up`}><ArrowUp size={15} aria-hidden="true" /></button>
                                  <button type="button" className="icon-btn icon-btn--sm" onClick={() => moveStop(di, si, 1)} disabled={si === day.stops.length - 1} aria-label={`Move ${d.name} down`}><ArrowDown size={15} aria-hidden="true" /></button>
                                  <label className="visually-hidden" htmlFor={`move-${stop.id}`}>Move {d.name} to another day</label>
                                  <select id={`move-${stop.id}`} className="form-select form-select-sm stop__day" value={di} onChange={(e) => moveStopToDay(di, si, Number(e.target.value))}>
                                    {trip.days.map((x, i) => <option key={x.id} value={i}>Day {i + 1}</option>)}
                                  </select>
                                  <button type="button" className="icon-btn icon-btn--sm" onClick={() => removeStop(di, si)} aria-label={`Remove ${d.name}`}><X size={16} aria-hidden="true" /></button>
                                </div>
                              </motion.li>
                            );
                          })}
                        </AnimatePresence>
                      </ul>
                      <div className="day__foot">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddTo(di)}><Plus size={15} aria-hidden="true" /> Add stop</button>
                        <label className="visually-hidden" htmlFor={`daynote-${day.id}`}>Notes for day {di + 1}</label>
                        <textarea id={`daynote-${day.id}`} className="form-control form-control-sm day__notes" rows={1} value={day.notes} onChange={(e) => setDays((days) => days.map((x, i) => (i === di ? { ...x, notes: e.target.value } : x)))} placeholder="Day notes" />
                      </div>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </section>

          <aside className="trip-side phase14-planner__side" aria-label="Budget and map">
            <section className="panel phase14-planner__budget" aria-labelledby="budget-title">
              <h2 id="budget-title" className="h-sub"><Wallet size={18} aria-hidden="true" /> Budget</h2>
              <p className="muted small">Your estimates are labelled <em>estimate</em>. Package fees use operators’ published starting rates.</p>
              <div className="row g-2">
                <div className="col-6"><Field label="Room per night (estimate)"><NumberInput step={500} value={trip.costs.roomRate} onChange={(v) => setCost('roomRate', v)} /></Field></div>
                <div className="col-6"><Field label="Rooms"><NumberInput min={0} value={trip.costs.rooms} onChange={(v) => setCost('rooms', v)} /></Field></div>
                <div className="col-6"><Field label="Food / person / day (estimate)"><NumberInput step={100} value={trip.costs.foodPerPersonPerDay} onChange={(v) => setCost('foodPerPersonPerDay', v)} /></Field></div>
                <div className="col-6"><Field label="Transport total (estimate)"><NumberInput step={500} value={trip.costs.transport} onChange={(v) => setCost('transport', v)} /></Field></div>
                <div className="col-6"><Field label="Activities (estimate)"><NumberInput step={500} value={trip.costs.activities} onChange={(v) => setCost('activities', v)} /></Field></div>
                <div className="col-6"><Field label="Other (estimate)"><NumberInput step={500} value={trip.costs.other} onChange={(v) => setCost('other', v)} /></Field></div>
                <div className="col-6"><Field label="Contingency %"><NumberInput min={0} value={trip.costs.contingencyPct} onChange={(v) => setCost('contingencyPct', v)} /></Field></div>
              </div>
              <TransportEstimator trip={trip} onApply={(amount) => setCost('transport', amount)} />
              <h3 className="h-xs mt-3">Sourced package rates</h3>
              {trip.packages.length === 0 && <p className="muted small">None added. Add one below if you’re considering an organised tour.</p>}
              <ul className="pkg-lines">
                {trip.packages.map((p) => {
                  const pkg = getPackage(p.packageId);
                  if (!pkg) return null;
                  return (
                    <li key={p.packageId}>
                      <div>
                        <strong>{pkg.title}</strong>
                        <span className="muted small">{pkg.operatorName} · From {formatPkr(pkg.pricePkr)} {PRICE_BASIS_LABEL[pkg.priceBasis]} · <a href={pkg.sourceUrl} target="_blank" rel="noopener noreferrer">source</a></span>
                      </div>
                      <label className="visually-hidden" htmlFor={`qty-${p.packageId}`}>Quantity for {pkg.title}</label>
                      <NumberInput id={`qty-${p.packageId}`} min={0} value={p.quantity} onChange={(v) => update((t) => ({ packages: t.packages.map((x) => (x.packageId === p.packageId ? { ...x, quantity: v } : x)) }))} style={{ maxWidth: 76 }} />
                      <button type="button" className="icon-btn icon-btn--sm" onClick={() => update((t) => ({ packages: t.packages.filter((x) => x.packageId !== p.packageId) }))} aria-label={`Remove ${pkg.title}`}><X size={15} aria-hidden="true" /></button>
                    </li>
                  );
                })}
              </ul>
              <label className="visually-hidden" htmlFor="add-pkg">Add a sourced package</label>
              <select id="add-pkg" className="form-select form-select-sm" value="" onChange={(e) => addPackage(e.target.value)}>
                <option value="">+ Add a sourced package rate</option>
                {suggestedPkgs.length > 0 && <optgroup label="For places in this trip">{suggestedPkgs.map((p) => <option key={p.id} value={p.id}>{p.title} — from {formatPkr(p.pricePkr)}</option>)}</optgroup>}
                <optgroup label="Other packages">{otherPkgs.map((p) => <option key={p.id} value={p.id}>{p.title} — from {formatPkr(p.pricePkr)}</option>)}</optgroup>
              </select>
              {trip.packages.some((p) => getPackage(p.packageId)?.priceBasis === 'not-stated') && <p className="note small mt-2"><Info size={14} aria-hidden="true" /> Some operators don’t say whether their rate is per person. Set the quantity to match what they confirm.</p>}
              <div className="phase14-planner__summary">
                <BudgetSummary result={budget} />
              </div>
            </section>
            <section className="panel panel--flush phase14-planner__map" aria-label="Trip map">
              <MapPanel destinations={uniqueOrdered} selectedId={selectedStop} onSelect={setSelectedStop} ordered className="map-panel--short" />
            </section>
            <TripSuppliersPanel trip={trip} destinations={uniqueOrdered} />
          </aside>
        </div>
      </div>

      <TripPrintView trip={trip} budget={budget} />
      <AddStopDialog open={addTo != null} dayLabel={`day ${addTo + 1}`} onClose={() => setAddTo(null)} onAdd={(id) => { app.addStops(trip.id, addTo, [id]); app.notify(`Added ${getDestination(id).name} to day ${addTo + 1}`); }} />
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this trip?" confirmLabel="Delete trip" danger onConfirm={async () => { await app.deleteTrip(trip.id); app.notify(`Deleted “${trip.name}”`); navigate('/plan'); }}>
        “{trip.name}” and all its days, notes and costs will be removed from this browser. This can’t be undone.
      </ConfirmDialog>
    </div>
  );
}

function BudgetSummary({ result }) {
  return (
    <div className="budget-summary" aria-live="polite">
      <ul>
        {result.lines.filter((l) => l.amount > 0).map((l) => (
          <li key={l.id}><span><l.icon size={15} aria-hidden="true" /> {l.label}</span><span>{formatPkr(l.amount)}</span></li>
        ))}
        {result.contingency > 0 && <li><span><Shield size={15} aria-hidden="true" /> Contingency</span><span>{formatPkr(result.contingency)}</span></li>}
      </ul>
      <div className="budget-summary__total"><span>Total</span><strong>{formatPkr(result.total)}</strong></div>
      <div className="budget-summary__pp"><span>Per traveller ({result.travellers})</span><span>{formatPkr(result.perPerson)}</span></div>
      {result.total === 0 && <p className="muted small mb-0">Add your estimates to see a total.</p>}
    </div>
  );
}

// Print itinerary
function TripPrintView({ trip, budget }) {
  return (
    <section className="print-only print-trip" aria-hidden="true">
      <h1>{trip.name}</h1>
      <p>{trip.days.length} days from {trip.startCity}{trip.startDate ? `, starting ${formatDate(trip.startDate)}` : ''} · {trip.groupSize} traveller(s)</p>
      {trip.notes && <p><em>{trip.notes}</em></p>}
      <ol>
        {trip.days.map((d, i) => (
          <li key={d.id}>
            <strong>Day {i + 1}</strong>: {d.stops.map((s) => { const x = getDestination(s.destinationId); return x ? `${x.name}${s.note ? ` (${s.note})` : ''}` : ''; }).filter(Boolean).join(' → ') || 'Free day'}
            {d.notes && <div>{d.notes}</div>}
          </li>
        ))}
      </ol>
      <h2>Budget</h2>
      <ul>
        {budget.lines.filter((l) => l.amount > 0).map((l) => <li key={l.id}>{l.label}: {formatPkr(l.amount)}</li>)}
        {budget.contingency > 0 && <li>Contingency: {formatPkr(budget.contingency)}</li>}
        <li><strong>Total: {formatPkr(budget.total)} ({formatPkr(budget.perPerson)} per traveller)</strong></li>
      </ul>
      {trip.packages.length > 0 && (
        <>
          <h2>Package rate sources</h2>
          <ul>{trip.packages.map((p) => { const pkg = getPackage(p.packageId); return pkg ? <li key={p.packageId}>{pkg.title} — {pkg.operatorName}, from {formatPkr(pkg.pricePkr)} ({PRICE_BASIS_LABEL[pkg.priceBasis]}), checked {formatDate(pkg.sourceCheckedAt)}: {pkg.sourceUrl}</li> : null; })}</ul>
        </>
      )}
      <p>Estimates are your own. Route order is a suggestion and doesn’t reflect live road conditions.</p>
    </section>
  );
}

// Concierge & Quiz Views Phase 10F: ConciergeChat talks to the real

// Suggested prompts are example UI actions a visitor can tap to try the real assistant
const CONCIERGE_SUGGESTIONS = [
  'Plan a five-day trip to Hunza.',
  'Find peaceful mountain destinations.',
  'Suggest packages within my budget.',
  'Compare Hunza and Skardu.',
  'Build a relaxed, nature-focused itinerary.',
];

function ConciergePlaceCard({ destination: d, reasons, onNavigate, catalogReady }) {
  const { requestAddToTrip, toggleCompare, comparison, toggleFavorite, favorites } = useApp();
  const price = catalogReady ? lowestPrice(d.id) : null;
  return (
    <div className="mini-card">
      <DestinationImage destination={d} className="mini-card__img" />
      <div className="mini-card__body">
        <p className="muted small">{regionName(d.region)} · {durationLabel(d.durationDays)}{!catalogReady ? ' · tour rates updating' : price ? ` · tours from ${formatPkr(price)}` : ''}</p>
        <h4>{d.name}</h4>
        {reasons?.length > 0 && <ul className="mini-card__reasons">{reasons.slice(0, 2).map((r) => <li key={r}>{r}</li>)}</ul>}
        <div className="mini-card__actions">
          <Link to={`/destinations/${d.id}`} className="btn btn-primary btn-sm" onClick={onNavigate}>View</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => requestAddToTrip(d.id)}><Plus size={14} aria-hidden="true" /> Trip</button>
          <button type="button" className={cx('btn btn-ghost btn-sm', comparison.includes(d.id) && 'is-on')} aria-pressed={comparison.includes(d.id)} onClick={() => toggleCompare(d.id)}><Scale size={14} aria-hidden="true" /> Compare</button>
          <button type="button" className={cx('icon-btn icon-btn--sm', favorites.includes(d.id) && 'is-on')} aria-pressed={favorites.includes(d.id)} aria-label={`Save ${d.name}`} onClick={() => toggleFavorite(d.id)}><Heart size={15} aria-hidden="true" fill={favorites.includes(d.id) ? 'currentColor' : 'none'} /></button>
        </div>
      </div>
    </div>
  );
}

// Renders one day of a validated backend itinerary.
function ConciergeItineraryDay({ day, onNavigate }) {
  return (
    <li>
      <span className="reply__day-num">{day.dayNumber}</span>
      <span>
        <span className="d-block">{day.notes}</span>
        {day.stops?.length > 0 && (
          <span className="muted small d-block">
            {day.stops.map((stop, i) => {
              const dest = getDestination(stop.destinationSlug);
              return (
                <Fragment key={stop.id}>
                  {i > 0 && ' · '}
                  {/* Only a slug the backend itself validated is ever turned into a link — never an arbitrary model-generated id. */}
                  {dest ? <Link to={`/destinations/${stop.destinationSlug}`} onClick={onNavigate}>{dest.name}</Link> : stop.destinationSlug}
                  {stop.note ? `: ${stop.note}` : ''}
                </Fragment>
              );
            })}
          </span>
        )}
      </span>
    </li>
  );
}

// The structured itinerary proposal — a backend-validated object, never parsed from the assistant's own prose.
function checkTripDraft(draft) {
  const fits = (value, max) => typeof value === 'string' && value.length <= max;
  const name = typeof draft?.name === 'string' ? draft.name.trim() : '';
  if (!name || name.length > 80) return null;
  if (!Number.isInteger(draft.groupSize) || draft.groupSize < 1 || draft.groupSize > 50) return null;
  if (!fits(draft.startCity, 100) || !fits(draft.notes, 2000)) return null;
  if (!Array.isArray(draft.days) || draft.days.length < 1 || draft.days.length > 60) return null;
  const days = [];
  for (const day of draft.days) {
    if (!day || !fits(day.notes, 2000) || !Array.isArray(day.stops) || day.stops.length > 20) return null;
    const stops = [];
    for (const stop of day.stops) {
      if (!stop || typeof stop.destinationId !== 'string' || getDestination(stop.destinationId)?.id !== stop.destinationId || !fits(stop.note, 160)) return null;
      stops.push({ destinationId: stop.destinationId, note: stop.note });
    }
    days.push({ notes: day.notes, stops });
  }
  return { name, startCity: draft.startCity.trim(), groupSize: draft.groupSize, notes: draft.notes, days };
}

function draftFromItinerary(itinerary) {
  if (!Array.isArray(itinerary?.days)) return null;
  if (![].concat(itinerary.destinationSlugs || []).every((slug) => getDestination(slug))) return null;
  return checkTripDraft({
    name: itinerary.title,
    startCity: itinerary.origin ?? '',
    groupSize: itinerary.travelerCount,
    notes: itinerary.travelNotice ?? '',
    days: itinerary.days.map((day) => ({
      notes: day?.notes ?? '',
      stops: Array.isArray(day?.stops ?? [])
        ? (day?.stops ?? []).map((stop) => ({ destinationId: stop?.destinationSlug, note: stop?.note ?? '' }))
        : null,
    })),
  });
}

function ConciergeItineraryCard({ itinerary, onNavigate, catalogReady }) {
  if (!itinerary) return null;
  const tripProposal = draftFromItinerary(itinerary);
  const knownDestinations = (itinerary.destinationSlugs || []).map((slug) => getDestination(slug)).filter(Boolean);
  return (
    <div className="reply__block itinerary-proposal">
      <h4><RouteIcon size={15} aria-hidden="true" /> {itinerary.title}</h4>
      <p className="muted small itinerary-proposal__badge">Suggested itinerary — not yet saved to your trips.</p>
      <p className="small itinerary-proposal__meta">
        <span><Calendar size={13} aria-hidden="true" /> {itinerary.durationDays} day{itinerary.durationDays === 1 ? '' : 's'}</span>
        <span><Users size={13} aria-hidden="true" /> {itinerary.travelerCount} traveler{itinerary.travelerCount === 1 ? '' : 's'}</span>
        {itinerary.origin && <span><Navigation size={13} aria-hidden="true" /> From {itinerary.origin}</span>}
      </p>
      {knownDestinations.length > 0 && (
        <div className={cx('reply__cards')}>
          {knownDestinations.map((d) => <ConciergePlaceCard key={d.id} destination={d} onNavigate={onNavigate} catalogReady={catalogReady} />)}
        </div>
      )}
      <ol className="reply__days">
        {itinerary.days.map((day) => <ConciergeItineraryDay key={day.id} day={day} onNavigate={onNavigate} />)}
      </ol>
      {itinerary.travelNotice && (
        <p className="small itinerary-proposal__notice"><Info size={14} aria-hidden="true" /> {itinerary.travelNotice}</p>
      )}
      {itinerary.budget && (
        <div className="small itinerary-proposal__budget">
          <p className="mb-1"><Wallet size={14} aria-hidden="true" /> <strong>Estimated budget: </strong>
            {typeof itinerary.budget.amount === 'number'
              ? `${formatPkr(itinerary.budget.amount)}${itinerary.budget.isEstimate ? ' (a target, not a confirmed total)' : ''}`
              : 'Not yet known.'}
          </p>
          {itinerary.budget.assumptions?.length > 0 && (
            <ul className="tick-list small">{itinerary.budget.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          )}
        </div>
      )}
      {tripProposal ? (
        <Link to='/plan' state={{ tripProposal }} data-no-vt="" className='btn btn-ghost btn-sm itinerary-proposal__review' onClick={onNavigate}>
          <RouteIcon size={15} aria-hidden='true' /> Review in trip planner
        </Link>
      ) : (
        <p className='muted small itinerary-proposal__unavailable'>This suggestion can’t be moved to the trip planner as it is. Ask the concierge for a revised day-by-day plan.</p>
      )}
    </div>
  );
}

// Renders the assistant's natural-language reply as plain text — line breaks and paragraphs preserved, nothing else.
function renderInline(line, keyBase) {
  return line.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    const m = part.match(/^\*\*([^*]+)\*\*$/);
    return m ? <strong key={`${keyBase}-${i}`}>{m[1]}</strong> : <Fragment key={`${keyBase}-${i}`}>{part}</Fragment>;
  });
}
function renderReplyBlock(block, i) {
  const lines = block.split('\n');
  const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
  const isTableRule = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l);
  if (lines.length > 1 && lines.every(isTableRow)) {
    const toCells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const [head, ...rest] = lines.filter((l) => !isTableRule(l)).map(toCells);
    return (
      <div className="reply__table-wrap" key={i}>
        <table className="reply__table">
          <thead><tr>{head.map((c, j) => <th key={j}>{renderInline(c, `${i}-h${j}`)}</th>)}</tr></thead>
          <tbody>{rest.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{renderInline(c, `${i}-${j}-${k}`)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    );
  }
  const nonBlank = lines.filter((l) => l.trim());
  if (nonBlank.length && nonBlank.every((l) => /^\s*([-*]|\d+\.)\s+/.test(l))) {
    const Tag = /^\s*\d+\./.test(nonBlank[0]) ? 'ol' : 'ul';
    return <Tag className="reply__list" key={i}>{nonBlank.map((l, j) => <li key={j}>{renderInline(l.replace(/^\s*([-*]|\d+\.)\s+/, ''), `${i}-${j}`)}</li>)}</Tag>;
  }
  return (
    <p key={i}>
      {lines.map((line, j) => (
        <Fragment key={j}>
          {j > 0 && <br />}
          {renderInline(line, `${i}-${j}`)}
        </Fragment>
      ))}
    </p>
  );
}

function AssistantReply({ text, itinerary, mode, onNavigate, catalogReady }) {
  const paragraphs = (text || '').split(/\n{2,}/).filter(Boolean);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const { notify } = useApp();
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { if (canSpeak) window.speechSynthesis.cancel(); }, [canSpeak]);
  const toggleSpeak = () => {
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    window.speechSynthesis.cancel();
    const spoken = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^\s*\|.*\|\s*$/gm, '').replace(/^\s*[-*]\s+/gm, '');
    const u = new SpeechSynthesisUtterance(spoken);
    u.lang = 'en-GB';
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = (e) => {
      setSpeaking(false);
      if (!['interrupted', 'canceled'].includes(e.error)) notify('Your device couldn’t read this aloud.', { tone: 'warn' });
    };
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  };
  return (
    <div className="reply">
      {mode === 'catalogue' && <p className="reply__mode small"><BookOpen size={13} aria-hidden="true" /> Quick answer from our catalogue</p>}
      {(paragraphs.length ? paragraphs : ['']).map(renderReplyBlock)}
      {canSpeak && text && (
        <button type="button" className={cx('btn-link-plain small reply__listen', speaking && 'is-on')} aria-pressed={speaking} onClick={toggleSpeak}>
          {speaking ? <Square size={13} aria-hidden="true" /> : <Volume2 size={13} aria-hidden="true" />} {speaking ? 'Stop reading' : 'Listen'}
        </button>
      )}
      {itinerary && <ConciergeItineraryCard itinerary={itinerary} onNavigate={onNavigate} catalogReady={catalogReady} />}
    </div>
  );
}

// Concierge chat UI — Phase 10F: talks to the real backend endpoint instead of generating a reply locally.
function ConciergeChat({ compact, onNavigate, catalogReady = true }) {
  const { conversation, setConversation } = useApp();
  const reduce = useReducedMotion();
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  // The one in-flight-or-last-failed attempt, if any.
  const [pendingError, setPendingError] = useState(null); // { forMessageId, text, message } | null
  const scrollRef = useRef(null);
  const abortRef = useRef(null);
  // Bumped on every request, stop and new conversation so a late response is discarded.
  const generationRef = useRef(0);
  // Id of the user turn awaiting a reply. A ref, so duplicates are blocked before re-render.
  const inflightRef = useRef(null);
  const inputRef = useRef(null);
  const refocusRef = useRef(false);
  const nearBottomRef = useRef(true);
  const lastTopRef = useRef(0);
  const [away, setAway] = useState(false);
  const { messages } = conversation;
  // Voice typing: the words heard appear in the composer as they are spoken, after anything already typed
  const inputValueRef = useRef('');
  inputValueRef.current = input;
  const voiceBaseRef = useRef('');
  const [voiceLang, setVoiceLang] = useState('en-US');
  const [askVoice, setAskVoice] = useState(false);
  const [voiceLocal, setVoiceLocal] = useState(false);
  const voice = useVoiceTyping({
    onText: (heard, done) => {
      const base = voiceBaseRef.current;
      const words = heard.replace(/^\s+/, '');
      setInput(base && words ? `${base}${/\s$/.test(base) ? '' : ' '}${words}` : base || words);
      if (done) inputRef.current?.focus({ preventScroll: true });
    },
  });
  const listening = voice.status === 'listening';
  const startVoice = (lang = voiceLang) => { voiceBaseRef.current = inputValueRef.current; voice.start(lang); };
  const onMic = () => {
    if (listening) { voice.stop(); return; }
    voice.clearError();
    if (voiceConsent.given()) { startVoice(); return; }
    onDeviceAvailable(voiceLang).then(setVoiceLocal);
    setAskVoice(true);
  };
  const switchVoiceLang = (code) => { setVoiceLang(code); if (listening) startVoice(code); };

  // Unanswered turns are never sent back to the backend as history.
  const markUnanswered = (id) => setConversation((c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, unanswered: true } : m)) }));

  useEffect(() => {
    const el = scrollRef.current;
    // Nothing sent yet: leave the welcome screen at its natural top position.
    if (!el || messages.length === 0 || !nearBottomRef.current) return;
    const last = messages[messages.length - 1];
    const question = last.role === 'assistant' ? [...el.querySelectorAll('.msg--user')].pop() : null;
    // A reply taller than the view opens at the question that asked for it, so it reads from the top.
    if (question && el.scrollHeight - question.offsetTop > el.clientHeight) {
      el.scrollTop = Math.max(0, question.offsetTop - 12);
      nearBottomRef.current = false;
    } else el.scrollTop = el.scrollHeight;
    lastTopRef.current = el.scrollTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, sending]);

  // Restore focus only if it was lost with the composer or Stop, never from elsewhere.
  useEffect(() => {
    if (sending || !refocusRef.current) return;
    refocusRef.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) inputRef.current?.focus({ preventScroll: true });
  }, [sending]);

  // Abort any in-flight request when this view unmounts; a late result is dropped.
  useEffect(() => () => {
    const id = inflightRef.current;
    inflightRef.current = null;
    abortRef.current?.abort();
    if (id) {
      generationRef.current += 1;
      markUnanswered(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trackScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    // Only an upward move counts as leaving, so smooth autoscroll is not mistaken for reading.
    if (near || el.scrollTop < lastTopRef.current) {
      nearBottomRef.current = near;
      setAway(!near);
    }
    lastTopRef.current = el.scrollTop;
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    nearBottomRef.current = true;
    setAway(false);
    el.focus({ preventScroll: true });
    el.scrollTop = el.scrollHeight;
  };

  const stop = () => {
    const id = inflightRef.current;
    if (!id) return;
    inflightRef.current = null;
    generationRef.current += 1;
    abortRef.current?.abort();
    refocusRef.current = true;
    markUnanswered(id);
    setSending(false);
  };

  const clear = () => {
    abortRef.current?.abort();
    generationRef.current += 1;
    inflightRef.current = null;
    refocusRef.current = false;
    nearBottomRef.current = true;
    setAway(false);
    setPendingError(null);
    setSending(false);
    setInput('');
    setConversation({ messages: [], pendingSend: null });
  };

  const send = (text, retryMessageId) => {
    const clean = text.trim();
    if (!clean || inflightRef.current) return;
    if (/^start over$/i.test(clean)) { clear(); return; }

    // Only real prior user/assistant turns; the message about to be sent travels separately as `message`.
    const history = messages
      .filter((m) => m.id !== retryMessageId && !m.unanswered && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
      .map((m) => ({ role: m.role, content: m.text }));

    if (listening) voice.stop();
    const userMessageId = retryMessageId || uid('m');
    if (!retryMessageId) {
      setConversation((c) => ({ ...c, messages: [...c.messages, { id: userMessageId, role: 'user', text: clean }] }));
      setInput('');
    }
    setPendingError(null);
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;
    inflightRef.current = userMessageId;
    nearBottomRef.current = true;
    setAway(false);
    generationRef.current += 1;
    const myGeneration = generationRef.current;

    conciergeApi.sendConciergeMessage({ message: clean, history }, { signal: controller.signal })
      .then(({ reply, itinerary, mode }) => {
        if (generationRef.current !== myGeneration) return;
        setConversation((c) => ({ ...c, messages: [...c.messages.map((m) => (m.id === userMessageId && m.unanswered ? { ...m, unanswered: false } : m)), { id: uid('m'), role: 'assistant', text: reply, itinerary, mode }] }));
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || generationRef.current !== myGeneration) return;
        markUnanswered(userMessageId);
        setPendingError({
          forMessageId: userMessageId,
          text: clean,
          message: err instanceof ApiError ? err.message : 'Could not reach the travel assistant. Check your connection and try again.',
        });
      })
      .finally(() => {
        if (generationRef.current !== myGeneration) return;
        inflightRef.current = null;
        setSending(false);
      });
  };

  // Lets the quiz hand this chat one message to send once it is mounted.
  useEffect(() => {
    if (conversation.pendingSend) {
      const text = conversation.pendingSend;
      setConversation((c) => ({ ...c, pendingSend: null }));
      send(text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.pendingSend]);

  // An earlier unanswered question is asked again at the end, so its answer lands where the reader is.
  const askAgain = (m) => {
    if (inflightRef.current) return;
    setConversation((c) => ({ ...c, messages: c.messages.filter((x) => x.id !== m.id) }));
    send(m.text);
  };

  const retry = () => {
    if (!pendingError || sending) return;
    send(pendingError.text, pendingError.forMessageId);
  };

  const inputId = compact ? 'chat-input-compact' : 'chat-input';
  const keysId = compact ? 'chat-keys-compact' : 'chat-keys';

  const onComposerKeyDown = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!input.trim()) return;
    refocusRef.current = true;
    send(input);
  };

  return (
    <div className={cx('chat phase14-utility phase14-utility--chat', compact && 'chat--compact')}>
      {(messages.length > 0 || compact) && (
        <div className='chat__bar'>
          {messages.length > 0 && <button type='button' className='btn-link-plain small' onClick={clear}><RotateCcw size={13} aria-hidden='true' /> New conversation</button>}
          {compact && <Link to='/concierge' className='btn-link-plain small' onClick={onNavigate}><ExternalLink size={13} aria-hidden='true' /> Open full view</Link>}
        </div>
      )}
      <div className='chat__scroll' ref={scrollRef} onScroll={trackScroll} data-lenis-prevent='' role='region' aria-label='Chat messages' tabIndex={0} aria-live='polite' aria-busy={sending}>
        {messages.length === 0 ? (
          <div className='chat__welcome'>
            <span className='chat__mark' aria-hidden='true'><Compass size={22} /></span>
            <h3>Where would you like to go?</h3>
            <p>Ask about destinations, packages, a budget or a day-by-day plan. Answers come from Explore Pakistan’s published listings, not live weather or road reports.</p>
            <div className='suggestion-chips'>{CONCIERGE_SUGGESTIONS.map((s) => <button key={s} type='button' className='suggestion-chip' dir='auto' onClick={() => send(s)}>{s}</button>)}</div>
            <p className='chat__lang small'>{voice.supported ? 'Write or speak' : 'Write'} in English, <span lang='ur' dir='rtl'>اردو</span> or Roman Urdu, like <span lang='ur-Latn'>“Skardu ke liye 4 din ka plan banayein.”</span></p>
          </div>
        ) : (
          <ul className='chat__messages'>
            {messages.map((m) => (
              <motion.li key={m.id} className={cx('msg', `msg--${m.role}`)} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0 : 0.24 }}>
                {m.role === 'assistant' && <span className='msg__avatar' aria-hidden='true'><Compass size={16} /></span>}
                <div className='msg__bubble'>
                  <span className='visually-hidden'>{m.role === 'user' ? 'You said:' : 'Concierge:'}</span>
                  {m.role === 'user' ? <p dir='auto'>{m.text}</p> : <div dir='auto'><AssistantReply text={m.text} itinerary={m.itinerary} mode={m.mode} onNavigate={onNavigate} catalogReady={catalogReady} /></div>}
                </div>
                {pendingError?.forMessageId === m.id && (
                  <p className='msg__error small' role='alert' id={`concierge-error-${m.id}`}>
                    <AlertCircle size={14} aria-hidden='true' /> {pendingError.message}{' '}
                    <button type='button' className='btn-link-plain small' onClick={retry} disabled={sending}>Retry</button>
                  </p>
                )}
                {m.unanswered && !(sending && m.id === inflightRef.current) && pendingError?.forMessageId !== m.id && (
                  <p className='msg__stopped small'>
                    No reply: this request was stopped or did not finish.{' '}
                    <button type='button' className='btn-link-plain small' disabled={sending} onClick={() => (m.id === messages[messages.length - 1].id ? send(m.text, m.id) : askAgain(m))}>Retry</button>
                  </p>
                )}
              </motion.li>
            ))}
            {sending && (
              <li className='msg msg--assistant'>
                <span className='msg__avatar' aria-hidden='true'><Compass size={16} /></span>
                <div className='msg__bubble msg__typing' aria-label='The concierge is thinking' role='status'><span /><span /><span /></div>
              </li>
            )}
          </ul>
        )}
      </div>
      {away && messages.length > 0 && (
        <div className='chat__jump'>
          <button type='button' className='btn btn-ghost btn-sm' onClick={jumpToLatest}><ArrowDown size={15} aria-hidden='true' /> Jump to latest</button>
        </div>
      )}
      {sending && (
        <div className='chat__waiting'>
          <span className='muted small'>Waiting for the full reply. It appears all at once.</span>
          <button type='button' className='btn btn-ghost btn-sm' onClick={stop} onFocus={() => { refocusRef.current = true; }} aria-label='Stop waiting for reply'><Square size={14} aria-hidden='true' /> Stop</button>
        </div>
      )}
      {askVoice && (
        <div className='chat__consent' role='group' aria-labelledby='voice-consent-title'>
          <p id='voice-consent-title'><Mic size={15} aria-hidden='true' /> <strong>Type by voice</strong></p>
          <p className='small'>{voiceLocal
            ? 'Your browser turns your speech into text on this device. Nothing is recorded or kept.'
            : 'Your browser turns your speech into text with its own speech service (Google in Chrome, Microsoft in Edge, Apple in Safari), so your voice leaves this device while you speak. Explore Pakistan never receives the audio, only the words you choose to send.'}</p>
          <div className='chat__consent-actions'>
            <button type='button' className='btn btn-board btn-sm' onClick={() => { voiceConsent.give(); setAskVoice(false); startVoice(); }}>Start speaking</button>
            <button type='button' className='btn btn-ghost btn-sm' onClick={() => setAskVoice(false)}>Not now</button>
          </div>
        </div>
      )}
      {listening && (
        <div className='chat__listening' role='status'>
          <span className='chat__rec' aria-hidden='true' />
          <span className='chat__listening-label'>Listening{voice.onDevice ? ' · on this device' : ''}</span>
          <span className='chat__voice-langs' role='group' aria-label='Language you are speaking'>
            {VOICE_LANGS.map((l) => <button key={l.code} type='button' lang={l.lang} aria-pressed={voiceLang === l.code} onClick={() => switchVoiceLang(l.code)}>{l.label}</button>)}
          </span>
          <button type='button' className='btn btn-sm chat__listening-done' onClick={voice.stop}>Done</button>
        </div>
      )}
      {voice.error && !listening && (
        <p className='chat__voice-error small' role='alert'><AlertCircle size={14} aria-hidden='true' /> {voice.error} <button type='button' className='btn-link-plain small' onClick={voice.clearError}>Dismiss</button></p>
      )}
      <form className='chat__composer' onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <label htmlFor={inputId} className='visually-hidden'>Message the concierge</label>
        <textarea id={inputId} ref={inputRef} className='form-control' rows={1} dir='auto' value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onComposerKeyDown} placeholder={listening ? 'Speak now…' : 'Describe your trip…'} autoComplete='off' enterKeyHint='send' data-autofocus disabled={sending} aria-describedby={`concierge-input-hint ${keysId}`} />
        {voice.supported && (
          <button type='button' className={cx('btn chat__mic', listening && 'is-listening')} onClick={onMic} disabled={sending} aria-pressed={listening} aria-label={listening ? 'Stop voice typing' : 'Type by voice'} title={listening ? 'Stop voice typing' : 'Type by voice'}>
            <Mic size={18} aria-hidden='true' />
          </button>
        )}
        <button type='submit' className='btn btn-accent' disabled={!input.trim() || sending} aria-label='Send'>
          {sending ? <Loader2 size={18} aria-hidden='true' className='spin' /> : <Send size={18} aria-hidden='true' />}
        </button>
      </form>
      <span className='visually-hidden' id='concierge-input-hint'>Answers draw on Explore Pakistan’s real destinations and packages. Live weather and road conditions aren’t included.</span>
      <span className='visually-hidden' id={keysId}>Press Enter to send, Shift+Enter for a new line.</span>
    </div>
  );
}

/** The concierge's live ticket: fills in from the latest backend-validated itinerary, blank until then. */
function ConciergeTicket({ itinerary, destinations }) {
  const blank = '—';
  const from = itinerary?.origin || blank;
  const to = destinations.length ? destinations[destinations.length - 1].name : blank;
  const days = itinerary?.durationDays ? `${itinerary.durationDays} day${itinerary.durationDays === 1 ? '' : 's'}` : blank;
  const people = itinerary?.travelerCount ? String(itinerary.travelerCount) : blank;
  const budget = typeof itinerary?.budget?.amount === 'number' ? formatPkr(itinerary.budget.amount) : blank;
  return (
    <div className={cx('ticket', itinerary && 'is-printed')} key={itinerary?.title || 'blank'}>
      <div className='ticket__head'>
        <span className='ticket__urdu' lang='ur' dir='rtl'>انکوائری</span>
        <h2 className='ticket__title'>{itinerary ? itinerary.title : 'Your ticket'}</h2>
      </div>
      <dl className='ticket__fields'>
        <div><dt>From</dt><dd>{from}</dd></div>
        <div><dt>To</dt><dd>{to}</dd></div>
        <div><dt>Days</dt><dd>{days}</dd></div>
        <div><dt>Travellers</dt><dd>{people}</dd></div>
        <div className='ticket__wide'><dt>Budget{itinerary?.budget?.isEstimate ? ' (estimate)' : ''}</dt><dd>{budget}</dd></div>
      </dl>
      {destinations.length > 0 ? (
        <ol className='ticket__stops' aria-label='Stops on this plan'>
          {destinations.map((d) => (
            <li key={d.id}>
              <Link to={`/destinations/${d.id}`}>{d.name}</Link>
              <span>{regionName(d.region)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className='ticket__empty'>{itinerary ? 'This plan’s stops couldn’t be matched to the catalogue yet.' : 'Ask for a day-by-day plan and your ticket prints here, stop by stop.'}</p>
      )}
      {destinations.length > 0 && (
        <Link to={`/map?focus=${destinations[0].id}`} className='btn btn-platform-ink ticket__map'><MapIcon size={15} aria-hidden='true' /> See the route on the map</Link>
      )}
    </div>
  );
}

function ConciergePage() {
  useDocumentTitle('Travel concierge');
  const { conversation, comparison, trips } = useApp();
  const lastItineraryMsg = [...conversation.messages].reverse().find((m) => m.role === 'assistant' && m.itinerary);
  const lastItinerary = lastItineraryMsg?.itinerary;
  const lastItineraryDestinations = (lastItinerary?.destinationSlugs || []).map((slug) => getDestination(slug)).filter(Boolean);
  return (
    <div className='page container-wide page--concierge phase14-utility phase14-utility--concierge'>
      <header className='page-head page-head--plain phase14-utility__head concierge-head'>
        <h1>Plan out loud</h1>
        <p className='page-lead'>Describe the trip you have in mind. Your ticket fills in as the plan takes shape.</p>
      </header>
      <div className='concierge-layout'>
        <section className='panel panel--chat counter' aria-label='Conversation'>
          <div className='counter__bar' aria-hidden='true'>
            <span>Enquiry</span>
            <span className='counter__status'>Answers from published listings</span>
          </div>
          <ConciergeChat />
        </section>
        <aside className='concierge-side' aria-label='Trip context' data-lenis-prevent=''>
          <ConciergeTicket itinerary={lastItinerary} destinations={lastItineraryDestinations} />
          <nav className='concierge-next' aria-label='Keep going'>
            <Link to='/plan'>Your trips <strong>{trips.length}</strong></Link>
            <Link to='/compare'>Comparison <strong>{comparison.length}/3</strong></Link>
            <Link to='/quiz'>Take the quiz <ArrowRight size={15} aria-hidden='true' /></Link>
          </nav>
        </aside>
      </div>
    </div>
  );
}

// Quiz Me
const quizShort = (q, id) => q.options.find((o) => o.id === id)?.label.replace(/\s*\(.*\)$/, '').split(' — ')[0];
/** The traveller's ticket: each answer is printed on it as it is given. */
function QuizTicket({ answers }) {
  const said = (id) => {
    const q = QUIZ_QUESTIONS.find((x) => x.id === id);
    return answers[id] ? quizShort(q, answers[id]) : null;
  };
  const likes = answers.interests.map((id) => quizShort(QUIZ_QUESTIONS.find((x) => x.id === 'interests'), id));
  const fields = [
    ['Looking for', said('vibe'), true],
    ['From', said('from')], ['Days', said('days')],
    ['When', said('season')], ['Party', said('group')],
    ['Budget', said('budget')], ['Effort', said('effort')],
    ['Enjoys', likes.length ? `${likes.slice(0, 3).join(', ')}${likes.length > 3 ? ` + ${likes.length - 3}` : ''}` : null, true],
  ];
  return (
    <div className='ticket quiz-ticket'>
      <div className='ticket__head'>
        <span className='ticket__urdu' lang='ur' dir='rtl'>ٹکٹ</span>
        <h2 className='ticket__title'>Your ticket</h2>
      </div>
      <dl className='ticket__fields'>
        {fields.map(([label, value, wide]) => (
          <div key={label} className={cx(wide && 'ticket__wide')}><dt>{label}</dt><dd>{value ? <span key={value} className='quiz-ticket__print'>{value}</span> : '—'}</dd></div>
        ))}
      </dl>
    </div>
  );
}

const QUIZ_SLIDE = {
  enter: (dir) => ({ opacity: 0, x: 36 * dir }),
  here: { opacity: 1, x: 0 },
  leave: (dir) => ({ opacity: 0, x: -36 * dir }),
};
function QuizPage() {
  useDocumentTitle('Quiz me');
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({ interests: [] });
  const [done, setDone] = useState(false);
  const [dir, setDir] = useState(1); // which way the next question slides in from
  const app = useApp();
  const navigate = useNavigate();
  const q = QUIZ_QUESTIONS[step];
  const total = QUIZ_QUESTIONS.length;
  const results = useMemo(() => (done ? rankDestinations(answers) : []), [done, answers]);
  const answered = q && (q.type === 'multi' ? true : Boolean(answers[q.id]));

  const choose = (opt) => {
    if (q.type === 'multi') {
      setAnswers((a) => ({ ...a, [q.id]: a[q.id]?.includes(opt) ? a[q.id].filter((x) => x !== opt) : [...(a[q.id] || []), opt] }));
    } else setAnswers((a) => ({ ...a, [q.id]: opt }));
  };
  const next = () => { setDir(1); if (step < total - 1) setStep(step + 1); else setDone(true); };
  const back = () => { setDir(-1); setStep(step - 1); };
  const restart = () => { setAnswers({ interests: [] }); setStep(0); setDone(false); };
  const askConcierge = () => {
    const from = CITIES.find((c) => c.id === answers.from)?.name;
    const msg = [
      `${answers.days || 5} days`,
      answers.season && answers.season !== 'any' ? `in ${answers.season}` : '',
      from ? `from ${from}` : '',
      answers.group ? `for ${answers.group === 'family' ? 'a family' : answers.group}` : '',
      answers.interests?.length ? `— we like ${answers.interests.join(', ')}` : '',
      results[0] ? `, thinking about ${results[0].destination.name}` : '',
    ].filter(Boolean).join(' ');
    // Hand the message to ConciergeChat, which sends it once mounted on the concierge page.
    app.setConversation({ messages: [], pendingSend: msg });
    navigate('/concierge');
  };

  if (done) {
    return (
      <div className='page container-wide page--quiz phase14-utility phase14-utility--quiz phase14-utility--quiz-results'>
        <header className='page-head page-head--plain phase14-utility__head'>
          <Eyebrow urdu="آپ کا سفر">Your shortlist</Eyebrow>
          <h1>{results.length ? 'Places that fit what you told us' : 'No strong match — yet'}</h1>
          <p className='page-lead'>Matches are a simple scoring of your answers against each destination’s seasons, length, effort, interests and distance from your starting city. Labels describe fit, not a scientific score.</p>
        </header>
        {results.length === 0 ? (
          <EmptyState icon={Compass} title='Nothing fits every answer' actions={
            <>
              <button type='button' className='btn btn-primary' onClick={() => setAnswers((a) => ({ ...a, season: 'any', effort: 'challenging' }))}>Broaden season and effort</button>
              <button type='button' className='btn btn-ghost' onClick={() => { setDone(false); setStep(Math.min(2, total - 1)); }}>Change my answers</button>
            </>
          }>
            Your season, trip length and effort level rule out most places. Broaden one of them, or explore every place instead.
          </EmptyState>
        ) : (
          <ol className='quiz-results'>
            {results.map((r, i) => (
              <motion.li key={r.destination.id} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : i * 0.05, duration: reduce ? 0 : 0.3 }}>
                <DestinationCard destination={r.destination} variant='list' index={i + 1} extra={
                  <div className='fit-box'>
                    <span className={cx('fit-label', `fit-label--${r.fit.split(' ')[0].toLowerCase()}`)}>{r.fit}</span>
                    <ul>{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                } />
              </motion.li>
            ))}
          </ol>
        )}
        <div className='quiz-actions'>
          {results.length > 0 && <button type='button' className='btn btn-accent' onClick={askConcierge}><Compass size={16} aria-hidden='true' /> Get an itinerary from the concierge</button>}
          {results.length > 1 && <button type='button' className='btn btn-ghost' onClick={() => { app.setComparison(results.slice(0, 3).map((r) => r.destination.id)); navigate('/compare'); }}><Scale size={16} aria-hidden='true' /> Compare top {Math.min(3, results.length)}</button>}
          <button type='button' className='btn btn-ghost' onClick={() => { setDone(false); setStep(total - 1); }}><ChevronLeft size={16} aria-hidden='true' /> Edit answers</button>
          <button type='button' className='btn btn-ghost' onClick={restart}><RotateCcw size={16} aria-hidden='true' /> Start again</button>
        </div>
      </div>
    );
  }

  const picked = q.type === 'multi' ? (answers[q.id] || []).length : 0;

  return (
    <div className='page container-wide page--quiz phase14-utility phase14-utility--quiz'>
      <header className='quiz-head phase14-utility__head'>
        <Eyebrow urdu="آپ کا سفر">Quiz me</Eyebrow>
        <p className='quiz-progress-label' aria-live='polite'>Question {String(step + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</p>
        <div className='quiz-progress' role='progressbar' aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-label='Quiz progress'>
          <span className='quiz-progress__line' style={{ transform: `scaleX(${step / (total - 1)})` }} />
          {QUIZ_QUESTIONS.map((x, i) => <i key={x.id} className={cx(i < step && 'is-passed', i === step && 'is-here')} />)}
        </div>
      </header>
      <div className='quiz-desk'>
      <div className='quiz-window'>
      <AnimatePresence mode='wait' custom={dir} initial={false}>
        <motion.fieldset key={q.id} className='quiz-step' custom={dir} variants={QUIZ_SLIDE} initial={reduce ? false : 'enter'} animate='here' exit={reduce ? undefined : 'leave'} transition={{ duration: reduce ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}>
          <legend><h1 className='quiz-title'>{q.title}</h1></legend>
          {q.hint && <p className='muted'>{q.hint}</p>}
          <div className={cx('quiz-options', q.options.length > 5 && 'quiz-options--many')}>
            {q.options.map((o, i) => {
              const on = q.type === 'multi' ? (answers[q.id] || []).includes(o.id) : answers[q.id] === o.id;
              return (
                <button key={o.id} type='button' className={cx('quiz-option', on && 'is-on')} aria-pressed={on} onClick={() => choose(o.id)}>
                  <span className='quiz-option__no' aria-hidden='true'>{o.icon ? <o.icon size={24} /> : q.options.some((x) => x.icon) ? '?' : i + 1}</span>
                  <span className='quiz-option__label'>{o.label}</span>
                  <span className='quiz-option__check' aria-hidden='true'>{on ? <Check size={16} /> : null}</span>
                </button>
              );
            })}
          </div>
          {q.type === 'multi' && <p className='phase14-utility__count small muted'>{picked} selected — choose as many as you like.</p>}
        </motion.fieldset>
      </AnimatePresence>
      <div className='quiz-nav'>
        <button type='button' className='btn btn-ghost' onClick={back} disabled={step === 0}><ChevronLeft size={16} aria-hidden='true' /> Back</button>
        {q.optional && (answers[q.id] || []).length === 0 && <button type='button' className='btn-link-plain' onClick={next}>Skip</button>}
        <button type='button' className='btn btn-primary' onClick={next} disabled={!answered}>{step === total - 1 ? 'See my shortlist' : 'Continue'} <ChevronRight size={16} aria-hidden='true' /></button>
      </div>
      </div>
      <aside className='quiz-desk__side' aria-label='Your answers so far'><QuizTicket answers={answers} /></aside>
      </div>
    </div>
  );
}

// Stories, Toolkit & Compare Views

// Story photo selector
const STORY_IMAGE_HINTS = {
  'lahore-walled-city-after-dark': ['wazir', 'delhi gate', 'walled', 'night', 'food street'],
  'reading-the-stones-of-makli': ['tomb', 'makli', 'carv'],
  'karakoram-highway-slowly': ['karakoram', 'highway', 'kkh', 'road', 'passu'],
  'spring-blossom-high-valleys': ['blossom', 'cherry', 'apricot', 'spring', 'pink'],
  'makran-coast-kund-malir': ['kund malir', 'beach', 'princess', 'coast'],
  'guest-not-spectator-kalash': ['bumburet', 'village', 'valley'],
  'leave-no-trace-above-treeline': ['saif', 'lake', 'meadow'],
  'light-at-deosai': ['sheosar', 'deosai', 'plain'],
  'what-to-eat-in-the-north': ['bazaar', 'karimabad', 'apricot', 'altit', 'shigar'],
};
// Where the catalogue gives a story only its destination's own cover, it takes the photo that tells the story instead, so the
// stories page never shows one picture twice. A cover chosen by an editor always stands.
const STORY_PHOTOS = {
  'spring-blossom-high-valleys': 'hunza-03',
  'leave-no-trace-above-treeline': 'naran-kaghan-03',
  'light-at-deosai': 'deosai-03',
};
function storyImage(s) {
  const pool = s.destinationIds.flatMap((id) => destinationMedia(id).gallery);
  const chosen = STORY_PHOTOS[s.id] && pool.find((img) => img.id === STORY_PHOTOS[s.id]);
  if (chosen && (!s.coverImage || s.destinationIds.some((id) => destinationMedia(id).hero?.path === s.coverImage.path))) return chosen;
  if (s.coverImage) return pool.find(img => img.path === s.coverImage.path) || s.coverImage;
  if (!pool.length) return null;
  const hints = STORY_IMAGE_HINTS[s.id] || [];
  const heroes = new Set(s.destinationIds.map((id) => destinationMedia(id).hero?.id));
  const others = pool.filter((img) => !heroes.has(img.id));
  const matches = (img) => hints.some((h) => `${img.title} ${img.alt} ${img.caption}`.toLowerCase().includes(h));
  // Prefer a matching photo that isn't a destination's cover, so stories don't repeat cover images.
  return others.find(matches) || (others.length ? others[STORIES.indexOf(s) % others.length] : pool.find(matches) || pool[0]);
}

const storyWords = (s) => [s.dek, ...s.sections.flatMap((x) => [x.heading, x.body])].join(' ').split(/\s+/).length;
const readMinutes = (s) => Math.max(1, Math.round(storyWords(s) / 200));

function StoryCard({ story: s, variant = 'default' }) {
  const lead = getDestination(s.destinationIds[0]);
  const { storyBookmarks, toggleStoryBookmark } = useApp();
  const saved = storyBookmarks.includes(s.id);
  return (
    <article className={cx('story-card', `story-card--${variant}`)} data-cursor="Read">
      <div className="story-card__media"><MediaImage image={storyImage(s)} label={lead?.name} /></div>
      <div className="story-card__body">
        <p className="story-card__cat">{labelOf(STORY_CATEGORIES, s.category)} <span className="muted">· {readMinutes(s)} min read</span></p>
        <h3><Link to={`/stories/${s.id}`} className="stretched">{s.title}</Link></h3>
        <p className="story-card__dek">{s.dek}</p>
      </div>
      <button type="button" className={cx('icon-btn icon-btn--card story-card__save', saved && 'is-on')} aria-pressed={saved} aria-label={saved ? `Remove “${s.title}” from reading list` : `Save “${s.title}” to reading list`} onClick={() => toggleStoryBookmark(s.id)}>
        {saved ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
      </button>
    </article>
  );
}

function StoriesPage() {
  useDocumentTitle('Stories');
  const [params, setParams] = useSearchParams();
  const cat = params.get('category') || '';
  const q = params.get('q') || '';
  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const list = STORIES.filter((s) => (!cat || s.category === cat) && (!q || `${s.title} ${s.dek} ${s.sections.map((x) => x.body).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className='page container-wide page--stories'>
      <header className='page-head page-head--plain stories-head'>
        <Eyebrow urdu="کہانیاں">Stories</Eyebrow>
        <h1>Heritage, food, festivals and the open road</h1>
        <div className='stories-tools'>
          <label className='visually-hidden' htmlFor='story-q'>Search stories</label>
          <div className='autocomplete'><Search size={18} aria-hidden='true' /><input id='story-q' type='search' className='form-control' placeholder='Search stories' value={q} onChange={(e) => set('q', e.target.value)} /></div>
        </div>
        <div className='stories-filter d-flex flex-wrap gap-2 mt-3' role='group' aria-label='Story categories'>
          <ToggleChip pressed={!cat} onClick={() => set('category', '')}>All</ToggleChip>
          {STORY_CATEGORIES.map((c) => <ToggleChip key={c.id} pressed={cat === c.id} onClick={() => set('category', cat === c.id ? '' : c.id)}>{c.label}</ToggleChip>)}
        </div>
      </header>
      <p className='stories-count' aria-live='polite'>{list.length} stor{list.length === 1 ? 'y' : 'ies'}{cat ? ` in ${labelOf(STORY_CATEGORIES, cat)}` : ''}</p>
      {list.length === 0 ? (
        <EmptyState icon={BookOpen} title='No stories match' actions={<button type='button' className='btn btn-primary' onClick={() => setParams({})}>Show all stories</button>}>Try another category or a broader word.</EmptyState>
      ) : (
        <div className='story-grid'>{list.map((s, i) => <StoryCard key={s.id} story={s} variant={i % 5 === 0 ? 'tall' : 'default'} />)}</div>
      )}
    </div>
  );
}

function StoryPage() {
  const { id } = useParams();
  const s = getStory(id);
  const app = useApp();
  useDocumentTitle(s ? s.title : 'Story not found');
  if (!s) return <NotFoundPage />;
  const dests = s.destinationIds.map(getDestination).filter(Boolean);
  const saved = app.storyBookmarks.includes(s.id);
  const related = STORIES.filter((x) => x.id !== s.id && (x.category === s.category || x.destinationIds.some((d) => s.destinationIds.includes(d)))).slice(0, 3);
  return (
    <article className="page page--story">
      <header className="story-hero">
        <MediaImage image={storyImage(s)} className="story-hero__img" eager label={dests[0]?.name} sizes="100vw" />
        <div className="story-hero__shade" aria-hidden="true" />
        <div className="container-narrow story-hero__content">
          <nav aria-label="Breadcrumb" className="breadcrumb-trail"><Link to="/stories">Stories</Link> <ChevronRight size={14} aria-hidden="true" /> <Link to={`/stories?category=${s.category}`}>{labelOf(STORY_CATEGORIES, s.category)}</Link></nav>
          <h1>{s.title}</h1>
          <p className="story-hero__dek">{s.dek}</p>
          <p className="story-hero__meta">{s.authorName ? s.authorName + ' · ' : ''}{readMinutes(s)} min read</p>
        </div>
      </header>
      <div className="container-narrow story-body">
        <div className="story-actions no-print">
          <button type="button" className={cx('btn btn-ghost btn-sm', saved && 'is-on')} aria-pressed={saved} onClick={() => app.toggleStoryBookmark(s.id)}>{saved ? <BookmarkCheck size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />} {saved ? 'Saved' : 'Save story'}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => shareOrCopy(s.title, window.location.href, app.notify)}><Share2 size={16} aria-hidden="true" /> Share</button>
        </div>
        {s.sections.map((sec, i) => (
          <section key={sec.heading}>
            <h2>{sec.heading}</h2>
            <p>{sec.body}</p>
            {i === 0 && <blockquote className="pull-quote">{s.pullQuote}</blockquote>}
          </section>
        ))}
        <aside className="story-places" aria-label="Places in this story">
          <h2 className="h-sub"><MapPin size={18} aria-hidden="true" /> Places in this story</h2>
          <div className="story-places__list">
            {dests.map((d) => (
              <div key={d.id} className="story-place">
                <DestinationImage destination={d} className="story-place__img" />
                <div>
                  <Link to={`/destinations/${d.id}`}><strong>{d.name}</strong></Link>
                  <p className="muted small mb-1">{d.tagline}</p>
                  <button type="button" className="btn-link-plain small" onClick={() => app.requestAddToTrip(d.id)}><Plus size={13} aria-hidden="true" /> Add to trip</button>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
      {related.length > 0 && (
        <section className="section section--paper no-print" aria-labelledby="more-stories">
          <div className="container-wide">
            <SectionHeading id="more-stories" eyebrow="Keep reading" title="More stories" />
            <div className="story-row">{related.map((r) => <StoryCard key={r.id} story={r} />)}</div>
          </div>
        </section>
      )}
    </article>
  );
}

// Public, honest labels for Supplier's independent status fields
const PARTNER_BUSINESS_TYPE_LABEL = {
  tour_operator: 'Tour operator', accommodation: 'Accommodation', restaurant: 'Restaurant',
  travel_agency: 'Travel agency', transport: 'Transport', local_guide: 'Local guide', other: 'Other',
};
const PARTNER_IDENTITY_LABEL = {
  not_independently_verified: 'Not independently verified', single_source_only: 'Single source only',
  ambiguous_identity: 'Ambiguous identity', partially_corroborated: 'Partially corroborated',
  strongly_corroborated: 'Strongly corroborated',
};
const PARTNER_GOVT_LABEL = {
  not_checked: 'Government registration not checked', not_independently_verified: 'Government registration not independently verified',
  government_record_confirmed_current: 'Government record confirmed current', government_record_expired: 'Government record expired',
  government_record_found_current_status_unknown: 'Government record found, current status unknown',
  government_source_inaccessible: 'Government source inaccessible',
  government_record_not_found_in_accessible_register: 'Not found in accessible government register',
  licence_identifier_discrepancy: 'Licence identifier discrepancy between sources',
};
const PARTNER_LICENCE_LABEL = {
  not_checked: 'Licence not checked', not_independently_verified: 'Licence not independently verified',
  current: 'Licence current', expired: 'Licence expired',
};
const PARTNER_PARTNERSHIP_LABEL = {
  no_agreement: 'Listed — no partnership agreement with Explore Pakistan',
  in_discussion: 'Partnership in discussion with Explore Pakistan',
  partnered: 'Partnered with Explore Pakistan',
};

// Shown on a listing with no photo of its own, in the place of one.
const PARTNER_TYPE_ICON = { tour_operator: Compass, accommodation: BedDouble, restaurant: UtensilsCrossed, travel_agency: Ticket, transport: Bus, local_guide: Footprints, other: Landmark };

function PartnerCard({ supplier: s }) {
  const photo = partnerMedia(s.canonicalName);
  const TypeIcon = PARTNER_TYPE_ICON[s.businessType] || Landmark;
  const phones = [...(s.publicContactMethods?.phone || []), ...(s.publicContactMethods?.whatsapp || [])];
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const headingId = useId();
  // Only website, phone and WhatsApp are displayed on the card.
  const hasContact = Boolean(s.officialWebsite) || phones.length > 0;
  // Email or social profiles may exist but are not shown here; the fallback wording must not deny them.
  const hasUndisplayedChannel = (s.publicContactMethods?.email || []).length > 0 || (s.publicSocialProfiles || []).length > 0;
  const noContactText = hasUndisplayedChannel
    ? 'No website, phone or WhatsApp number listed publicly.'
    : 'No public contact details listed yet.';
  return (
    <article className={cx('partner-card', photo && 'partner-card--photo')} aria-labelledby={headingId}>
      {photo ? (
        <figure className='partner-card__media'>
          <MediaImage image={photo} sizes='(max-width: 991.98px) 100vw, 300px' />
          <figcaption className='partner-card__caption'>
            <span className='partner-card__caption-text'>{photo.caption}</span>
            <MediaCredit image={photo} compact />
          </figcaption>
        </figure>
      ) : (
        <div className='partner-card__media partner-card__board' aria-hidden='true'>
          <TypeIcon size={38} strokeWidth={1.6} />
          <span>{PARTNER_BUSINESS_TYPE_LABEL[s.businessType] || s.businessType}</span>
        </div>
      )}
      <div className='partner-card__head'>
        <div className='partner-card__who'>
          <h3 id={headingId} className='partner-card__name'>{s.canonicalName}</h3>
          <p className='partner-card__meta'>
            {[PARTNER_BUSINESS_TYPE_LABEL[s.businessType] || s.businessType,
              [s.location?.locality, s.location?.district].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
          </p>
        </div>
        {s.partnershipStatus === 'partnered' && (
          <span className='partner-card__badge'>
            <BadgeCheck size={14} aria-hidden='true' /> Partnered
          </span>
        )}
      </div>
      <div className='partner-card__statuses'>
        <p className='partner-card__status'>{PARTNER_IDENTITY_LABEL[s.identityStatus]}</p>
        <p className='partner-card__status'>{PARTNER_GOVT_LABEL[s.governmentRegistrationStatus]}</p>
        <p className='partner-card__status'>{PARTNER_LICENCE_LABEL[s.licenceStatus]}</p>
        <p className='partner-card__status partner-card__status--partnership'>{PARTNER_PARTNERSHIP_LABEL[s.partnershipStatus]}</p>
      </div>
      <div className='partner-card__contact'>
        {s.officialWebsite && (
          <a href={s.officialWebsite} target='_blank' rel='noopener noreferrer' className='link-arrow'>
            Visit website <ExternalLink size={13} aria-hidden='true' />
          </a>
        )}
        {phones.length > 0 && <span className='partner-card__phone'>{phones[0]}</span>}
        {!hasContact && <span className='partner-card__phone'>{noContactText}</span>}
        <button type='button' className='btn btn-primary btn-sm partner-card__enquiry' onClick={() => setEnquiryOpen(true)}>
          <Send size={14} aria-hidden='true' /> Send enquiry
        </button>
      </div>
      <p className='partner-card__note'>
        These statuses reflect what Explore Pakistan has (or has not yet) independently verified about this
        business — not a guarantee of current pricing, licensing or availability. Always confirm directly with
        the business before booking.
      </p>
      <Modal open={enquiryOpen} onClose={() => setEnquiryOpen(false)} title={`Enquire — ${s.canonicalName}`} variant='side'>
        <SupplierEnquiryForm supplier={s} onSent={() => {}} />
      </Modal>
    </article>
  );
}

function PartnersPage() {
  useDocumentTitle('Partners & suppliers');
  const DEBOUNCE_MS = 275;
  const [params, setParams] = useSearchParams();
  const businessType = params.get('type') || '';
  const q = params.get('q') || '';
  const key = `${businessType}::${q}`;
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [result, setResult] = useState({ key: '', items: [], pagination: null, page: 1 });
  const generation = useRef(0);
  const controller = useRef(null);
  const timer = useRef(null);
  const lastFilters = useRef(null);
  const pending = useRef({ type: '', q: '', page: 1 });
  const isAccommodation = businessType === 'accommodation';

  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  const request = useCallback((type, query, targetPage) => {
    clearTimeout(timer.current);
    if (controller.current) controller.current.abort();
    generation.current += 1;
    const mine = generation.current;
    const ctl = new AbortController();
    controller.current = ctl;
    const reqKey = `${type}::${query}`;
    pending.current = { type, q: query, page: targetPage };
    // A first-page request never keeps earlier results: only load-more keeps existing cards.
    if (targetPage === 1) setResult({ key: '', items: [], pagination: null, page: 1 });
    setStatus('loading');
    suppliersApi.listSuppliers({ businessType: type || undefined, q: query || undefined, page: targetPage, limit: 20, signal: ctl.signal })
      .then((data) => {
        if (mine !== generation.current) return;
        const incoming = data?.items || [];
        setResult((prev) => ({
          key: reqKey,
          items: targetPage > 1 && prev.key === reqKey ? [...prev.items, ...incoming] : incoming,
          pagination: data?.pagination || null,
          page: targetPage,
        }));
        setStatus('ready');
      })
      .catch((err) => {
        if (mine !== generation.current || err?.name === 'AbortError') return;
        setStatus('error');
      });
  }, []);

  // URL is the single source of truth. First load and type changes are immediate; query-only edits are debounced.
  useEffect(() => {
    const prev = lastFilters.current;
    lastFilters.current = { type: businessType, q };
    clearTimeout(timer.current);
    if (!prev || prev.type !== businessType || prev.q === q) {
      request(businessType, q, 1);
      return;
    }
    generation.current += 1;
    if (controller.current) controller.current.abort();
    pending.current = { type: businessType, q, page: 1 };
    // Invalidate prior results before the debounced request so cached cards can never reappear.
    setResult({ key: '', items: [], pagination: null, page: 1 });
    setStatus('loading');
    timer.current = setTimeout(() => request(businessType, q, 1), DEBOUNCE_MS);
  }, [businessType, q, request]);

  useEffect(() => () => {
    clearTimeout(timer.current);
    generation.current += 1;
    if (controller.current) controller.current.abort();
  }, []);

  const visible = result.key === key ? result.items : [];
  const pagination = result.key === key ? result.pagination : null;
  const loading = status === 'loading';
  const loadMore = () => {
    if (status === 'loading') return;
    request(businessType, q, result.page + 1);
  };
  const retry = () => {
    const p = pending.current;
    request(p.type, p.q, p.page);
  };

  return (
    <div className='page container-wide page--partners'>
      <header className='page-head page-head--plain partners-head'>
        <Eyebrow urdu="مقامی کاروبار">Partners & suppliers</Eyebrow>
        <h1>Businesses Explore Pakistan has researched and verified where possible</h1>
        <p className='muted partners-head__intro'>
          Every listing here shows exactly what we have — and have not — independently confirmed. A listing is
          never an endorsement of current pricing or availability; it reflects research and, where marked,
          an active partnership.
        </p>
        {isAccommodation && (
          <p className='partners-stays-note'><InkText>Browse accommodation businesses listed in our directory. Confirm prices and availability directly with each business.</InkText></p>
        )}
        <div className='stories-tools'>
          <label className='visually-hidden' htmlFor='partner-q'>Search partners</label>
          <div className='autocomplete'>
            <Search size={18} aria-hidden='true' />
            <input id='partner-q' type='search' className='form-control' placeholder='Search by name' value={q} onChange={(e) => set('q', e.target.value)} />
          </div>
        </div>
        <div className='partners-filter d-flex flex-wrap gap-2 mt-3' role='group' aria-label='Business type'>
          <ToggleChip pressed={!businessType} onClick={() => set('type', '')}>All</ToggleChip>
          {Object.entries(PARTNER_BUSINESS_TYPE_LABEL).map(([id, label]) => (
            <ToggleChip key={id} pressed={businessType === id} onClick={() => set('type', businessType === id ? '' : id)}>{label}</ToggleChip>
          ))}
        </div>
      </header>

      {loading && visible.length === 0 && <EmptyState level={4} icon={Loader2} title='Loading partners…' />}
      {status === 'error' && visible.length === 0 && (
        <EmptyState level={4} icon={AlertCircle} title='Couldn’t load partners' actions={<button type='button' className='btn btn-ghost btn-sm' onClick={retry}>Try again</button>} />
      )}
      {status === 'ready' && result.key === key && visible.length === 0 && (
        <EmptyState icon={Briefcase} title='No partners match yet' actions={<button type='button' className='btn btn-primary' onClick={() => setParams({})}>Clear filters</button>}>
          {isAccommodation ? 'No accommodation listings match these filters. Try a broader search or clear the filters.' : 'Try another category or a broader search.'}
        </EmptyState>
      )}
      {visible.length > 0 && (
        <>
          <div className='partners-list'>{visible.map((s) => <PartnerCard key={s._id} supplier={s} />)}</div>
          {status === 'error' && (
            <div className='partners-alert' role='alert'>
              <AlertCircle size={16} aria-hidden='true' />
              <span>Couldn’t load more partners.</span>
              <button type='button' className='btn btn-ghost btn-sm' onClick={retry}>Try again</button>
            </div>
          )}
          {status !== 'error' && pagination && result.page < pagination.totalPages && (
            <button type='button' className='btn btn-ghost btn-sm mt-3' onClick={loadMore} disabled={loading}>
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// Travel toolkit
function BudgetCalculator() {
  const [b, setB] = useState({ ...DEFAULT_BUDGET, roomRate: 8000, foodPerPersonPerDay: 2500, transport: 30000, activities: 5000 });
  const set = (k) => (v) => setB((x) => ({ ...x, [k]: v }));
  const result = calculateBudget(b);
  return (
    <div className="row g-4">
      <div className="col-lg-7">
        <p className="muted small">Starter figures are examples to edit, not quotes. Replace them with prices you’ve been given.</p>
        <div className="row g-3">
          <div className="col-6 col-md-4"><Field label="Travellers"><NumberInput min={1} value={b.travellers} onChange={set('travellers')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Days"><NumberInput min={1} value={b.days} onChange={set('days')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Nights"><NumberInput min={0} value={b.nights} onChange={set('nights')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Rooms"><NumberInput min={0} value={b.rooms} onChange={set('rooms')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Room rate / night"><NumberInput step={500} value={b.roomRate} onChange={set('roomRate')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Food / person / day"><NumberInput step={100} value={b.foodPerPersonPerDay} onChange={set('foodPerPersonPerDay')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Transport (total)"><NumberInput step={500} value={b.transport} onChange={set('transport')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Activities & entry"><NumberInput step={500} value={b.activities} onChange={set('activities')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Other"><NumberInput step={500} value={b.other} onChange={set('other')} /></Field></div>
          <div className="col-6 col-md-4"><Field label="Contingency %"><NumberInput value={b.contingencyPct} onChange={set('contingencyPct')} /></Field></div>
        </div>
      </div>
      <div className="col-lg-5">
        <div className="panel">
          <h3 className="h-sub">Estimate</h3>
          <p className="muted small">Accommodation = rate × nights × rooms. Food = per-person rate × travellers × days. Contingency is applied to the subtotal.</p>
          <BudgetSummary result={result} />
          <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setB({ ...DEFAULT_BUDGET })}><RotateCcw size={14} aria-hidden="true" /> Reset to zero</button>
        </div>
      </div>
    </div>
  );
}

function PackingList() {
  const { packing, setPacking } = useApp();
  const [config, setConfig] = useState(packing?.config || { season: 'summer', activities: ['culture'], days: 4 });
  const [newItem, setNewItem] = useState('');
  const items = packing?.items || [];
  const generate = () => setPacking({ config, items: buildPackingList(config) });
  const update = (fn) => setPacking((p) => ({ config: p?.config || config, items: fn(p?.items || []) }));
  const done = items.filter((i) => i.done).length;
  return (
    <div className="row g-4">
      <div className="col-lg-5">
        <div className="panel">
          <Field label="Season"><select className="form-select" value={config.season} onChange={(e) => setConfig((c) => ({ ...c, season: e.target.value }))}>{SEASONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
          <Field label="Trip length (days)"><NumberInput min={1} value={config.days} onChange={(v) => setConfig((c) => ({ ...c, days: v }))} /></Field>
          <fieldset className="filter-group"><legend>Activities</legend><div className="filter-group__chips">
            {Object.keys(PACKING_RULES.activities).map((a) => <ToggleChip key={a} pressed={config.activities.includes(a)} onClick={() => setConfig((c) => ({ ...c, activities: c.activities.includes(a) ? c.activities.filter((x) => x !== a) : [...c.activities, a] }))}>{a[0].toUpperCase() + a.slice(1)}</ToggleChip>)}
          </div></fieldset>
          <button type="button" className="btn btn-primary w-100" onClick={generate}><Backpack size={16} aria-hidden="true" /> {items.length ? 'Rebuild my list' : 'Build my list'}</button>
          {items.length > 0 && <p className="muted small mt-2">Rebuilding replaces your current list, including items you added.</p>}
        </div>
      </div>
      <div className="col-lg-7">
        {items.length === 0 ? (
          <EmptyState icon={Backpack} title="Your packing list will appear here">Choose a season, length and activities, then build your list. It’s saved in this browser.</EmptyState>
        ) : (
          <div className="panel">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h3 className="h-sub mb-0">Packing list</h3>
              <span className="muted small" aria-live="polite">{done} of {items.length} packed</span>
            </div>
            <div className="quiz-progress mb-3" aria-hidden="true"><span style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
            <ul className="check-list">
              {items.map((it) => (
                <li key={it.id} className={cx(it.done && 'is-done')}>
                  <label className="check-row">
                    <input type="checkbox" className="form-check-input" checked={it.done} onChange={() => update((list) => list.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} />
                    <span>{it.label}</span>
                  </label>
                  <button type="button" className="icon-btn icon-btn--sm" onClick={() => update((list) => list.filter((x) => x.id !== it.id))} aria-label={`Remove ${it.label}`}><X size={15} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
            <form className="inline-form mt-3" onSubmit={(e) => { e.preventDefault(); if (!newItem.trim()) return; update((list) => [...list, { id: uid('item'), label: newItem.trim(), done: false, custom: true }]); setNewItem(''); }}>
              <Field label="Add an item"><input className="form-control" value={newItem} onChange={(e) => setNewItem(e.target.value)} maxLength={80} placeholder="e.g. Altitude sickness tablets" /></Field>
              <button type="submit" className="btn btn-ghost" disabled={!newItem.trim()}><Plus size={16} aria-hidden="true" /> Add</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

function ToolkitPage() {
  useDocumentTitle('Travel toolkit');
  const { requestAddToTrip } = useApp();
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  return (
    <div className="page">
      <header className="page-head page-head--plain container-wide">
        <Eyebrow urdu="سفر کی تیاری">Travel toolkit</Eyebrow>
        <h1>Budget, pack and time it right</h1>
        <nav className="toc phase14-support" aria-label="On this page"><a href="#budget">Budget calculator</a><a href="#packing">Packing list</a><a href="#seasons">Seasonal guide</a><a href="#routes">Routes</a></nav>
      </header>
      <section id="budget" className="section container-wide" aria-labelledby="budget-h"><h2 id="budget-h" className="h-section">Budget calculator</h2><BudgetCalculator /></section>
      <section id="packing" className="section section--stone" aria-labelledby="packing-h"><div className="container-wide"><h2 id="packing-h" className="h-section">Packing list</h2><PackingList /></div></section>
      <section id="seasons" className="section container-wide" aria-labelledby="seasons-h">
        <h2 id="seasons-h" className="h-section">Seasonal guide</h2>
        <div className="season-grid">
          {SEASONS.map((s) => (
            <div key={s.id} className="season-card">
              <h3><s.icon size={18} aria-hidden="true" /> {s.label} <span className="muted small">{s.months}</span></h3>
              <p>{SEASON_GUIDE[s.id].note}</p>
              <ul className="plain-list">{SEASON_GUIDE[s.id].picks.map((id) => <li key={id}><Link to={`/destinations/${id}`}>{getDestination(id).name}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <p className="muted small mt-3">Mountain weather and road access vary every year. Use these as a starting point and confirm conditions locally before travelling.</p>
      </section>
      <section id="routes" className="section section--ink" aria-labelledby="routes-h">
        <div className="container-wide">
          <h2 id="routes-h" className="h-section">Suggested routes</h2>
          <div className="route-grid">
            {CURATED_ROUTES.map((r) => {
              const stops = r.stops.map(getDestination);
              return (
                <article key={r.id} className="route-card">
                  <h3>{r.title}</h3>
                  <p className="muted-light small">{r.days}</p>
                  <ol className="route-card__stops">{stops.map((d) => <li key={d.id}><Link to={`/destinations/${d.id}`}>{d.name}</Link></li>)}</ol>
                  <p className="small">{r.note}</p>
                  <div className="d-flex flex-wrap gap-2">
                    <button type="button" className="btn btn-accent btn-sm" onClick={() => requestAddToTrip(r.stops)}><Plus size={14} aria-hidden="true" /> Add route to a trip</button>
                    <a className="btn btn-outline-light-soft btn-sm" href={mapsRouteUrl(null, stops.map((d) => d.coords))} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

// Compare
function ComparePage() {
  useDocumentTitle('Compare destinations');
  const { comparison, toggleCompare, setComparison, requestAddToTrip } = useApp();
  const [adding, setAdding] = useState('');
  const baseId = useId();
  const items = comparison.map(getDestination).filter(Boolean);
  const rows = [
    { label: 'Region', get: (d) => regionName(d.region) },
    { label: 'Best time', get: (d) => d.bestMonths },
    { label: 'Suggested stay', get: (d) => durationLabel(d.durationDays) },
    { label: 'Effort', get: (d) => labelOf(DIFFICULTIES, d.difficulty) },
    { label: 'Budget feel', get: (d) => labelOf(BUDGETS, d.budget) },
    { label: 'Good for', get: (d) => d.companions.map((c) => labelOf(COMPANIONS, c)).join(', ') },
    { label: 'Style', get: (d) => d.styles.map((s) => labelOf(STYLES, s)).join(', ') },
    { label: 'Activities', get: (d) => d.categories.map((c) => labelOf(CATEGORIES, c)).join(', ') },
    { label: 'Tours from', get: (d) => { const p = lowestPrice(d.id); return p ? `${formatPkr(p)} (sourced starting rate)` : null; } },
    { label: 'Highlights', get: (d) => d.highlights.slice(0, 3).join('; ') },
  ].filter((r) => items.some((d) => r.get(d))); // hide rows with no reliable values for any item
  return (
    <div className='page container-wide phase14-utility phase14-utility--compare'>
      <header className='page-head page-head--plain phase14-utility__head'>
        <Eyebrow urdu="موازنہ">Compare</Eyebrow>
        <h1>Side by side</h1>
        <p className='page-lead'>Compare up to three places. Your selection is saved in this browser.</p>
      </header>
      {items.length < 3 && (
        <div className='inline-form mb-4 phase14-utility__adder'>
          <Field label='Add a place to compare'>
            <select className='form-select' value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value=''>Choose a destination</option>
              {DESTINATIONS.filter((d) => !comparison.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <button type='button' className='btn btn-primary' disabled={!adding} onClick={() => { toggleCompare(adding, { announce: false }); setAdding(''); }}>Add</button>
          {items.length > 0 && <button type='button' className='btn btn-ghost' onClick={() => setComparison([])}>Clear all</button>}
        </div>
      )}
      <p className='phase14-utility__compare-status muted small' role='status' aria-live='polite'>{items.length} of 3 places in comparison{items.length > 0 && <span className='phase14-utility__compare-hint'>Swipe or scroll sideways to compare each place.</span>}</p>
      {items.length === 0 ? (
        <EmptyState icon={Scale} title='Nothing to compare yet' actions={<Link to='/explore' className='btn btn-primary'>Browse destinations</Link>}>Use the scales button on any destination card to add it here.</EmptyState>
      ) : (
        <div className='table-scroll phase14-utility__scroll' role='region' aria-label='Comparison table' tabIndex={0}>
          <table className='compare-table'>
            <caption className='visually-hidden'>Comparison of {items.length} {items.length === 1 ? 'place' : 'places'}. Scroll sideways on narrow screens.</caption>
            <thead>
              <tr>
                <th scope='col'><span className='visually-hidden'>Attribute</span></th>
                {items.map((d) => (
                  <th key={d.id} scope='col'>
                    <DestinationImage destination={d} className='compare-table__img' />
                    <Link to={`/destinations/${d.id}`} className='compare-table__name' id={`${baseId}-name-${d.id}`}>{d.name}</Link>
                    <div className='d-flex gap-1 mt-2 flex-wrap'>
                      <button type='button' className='btn btn-ghost btn-sm' aria-describedby={`${baseId}-name-${d.id}`} onClick={() => requestAddToTrip(d.id)}><Plus size={14} aria-hidden='true' /> Trip</button>
                      <button type='button' className='btn btn-ghost btn-sm' aria-describedby={`${baseId}-name-${d.id}`} onClick={() => toggleCompare(d.id, { announce: false })}><X size={14} aria-hidden='true' /> Remove</button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope='row'>{r.label}</th>
                  {items.map((d) => <td key={d.id} data-label={d.name}>{r.get(d) || <span className='muted'>Not specified</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Saved places and collections
function SavedPage() {
  useDocumentTitle('Saved and passport');
  const app = useApp();
  const { hash } = useLocation();
  const [renaming, setRenaming] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [newName, setNewName] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [lastMark, setLastMark] = useState(null); // { id, name, marked } | null
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  const knownVisited = app.visited.filter((id) => getDestination(id));
  const visitedRegions = new Set(knownVisited.map((id) => getDestination(id).region));
  const visitedCats = new Set(knownVisited.flatMap((id) => getDestination(id).categories));
  const pct = DESTINATIONS.length ? Math.round((knownVisited.length / DESTINATIONS.length) * 100) : 0;
  const trailblazer = app.plan.id === 'trailblazer';
  const savedSet = new Set([...app.favorites, ...app.collections.flatMap((c) => c.destinationIds)].filter((id) => getDestination(id)));
  const plannedSet = new Set();
  (Array.isArray(app.trips) ? app.trips : []).forEach((t) => {
    let ids = [];
    try { ids = tripDestinationIds(t); } catch { ids = []; }
    if (Array.isArray(ids)) ids.forEach((id) => { if (getDestination(id)) plannedSet.add(id); });
  });
  const markVisited = (d) => {
    const was = app.visited.includes(d.id);
    app.toggleVisited(d.id, { announce: false });
    setLastMark({ id: d.id, name: d.name, marked: !was });
  };
  const undoMark = () => {
    if (!lastMark) return;
    app.toggleVisited(lastMark.id, { announce: false });
    setLastMark(null);
  };
  return (
    <div className='page container-wide phase14-utility phase14-utility--saved'>
      <header className='page-head page-head--plain phase14-utility__head'>
        <Eyebrow urdu="محفوظ مقامات">Saved</Eyebrow>
        <h1>Your places</h1>
        <p className='page-lead'>Three separate things, kept apart on purpose: places you have saved, places in your trips, and places you say you have visited.</p>
        {!app.storageAvailable && <p className='note'><AlertCircle size={14} aria-hidden='true' /> Your browser is blocking storage, so saved items will be lost when you close this tab.</p>}
      </header>

      <dl className='phase14-utility__ledger' aria-label='Saved, planned and visited at a glance'>
        <div><dt><Heart size={15} aria-hidden='true' /> Saved places</dt><dd>{savedSet.size}</dd><dd className='phase14-utility__ledger-note'>Favourites and collections</dd></div>
        <div><dt><RouteIcon size={15} aria-hidden='true' /> In your trips</dt><dd>{plannedSet.size}</dd><dd className='phase14-utility__ledger-note'>Places included in your trips</dd></div>
        <div><dt><BadgeCheck size={15} aria-hidden='true' /> Marked visited</dt><dd>{knownVisited.length}</dd><dd className='phase14-utility__ledger-note'>Only what you mark yourself</dd></div>
      </dl>

      <section className='section-tight' aria-labelledby='fav-h'>
        <h2 id='fav-h' className='h-section'><Heart size={20} aria-hidden='true' /> Favourites</h2>
        {app.profile.signedIn && app.tripsStatus === 'loading' ? (
          <EmptyState icon={Loader2} title='Loading your favourites…' aria-busy='true'>Fetching your saved places from your account.</EmptyState>
        ) : app.favorites.length ? (
          <div className='result-grid'>{app.favorites.map((id) => <DestinationCard key={id} destination={getDestination(id)} />)}</div>
        ) : (
          <EmptyState icon={Heart} title='No favourites yet' actions={<><Link to='/explore' className='btn btn-primary'>Explore places</Link><Link to='/quiz' className='btn btn-ghost'>Quiz me</Link></>}>Tap the heart on any destination to keep it here.</EmptyState>
        )}
      </section>

      <section className='section-tight' aria-labelledby='col-h'>
        <div className='d-flex flex-wrap justify-content-between align-items-end gap-3'>
          <h2 id='col-h' className='h-section mb-0'><Bookmark size={20} aria-hidden='true' /> Collections</h2>
          <form className='inline-form' onSubmit={(e) => { e.preventDefault(); if (newName.trim() && app.createCollection(newName)) { app.notify(`Created “${newName.trim()}”`); setNewName(''); } }}>
            <Field label='New collection'><input className='form-control' value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} placeholder='e.g. Honeymoon ideas' /></Field>
            <button type='submit' className='btn btn-ghost' disabled={!newName.trim()}><Plus size={16} aria-hidden='true' /> Create</button>
          </form>
        </div>
        {app.collections.length === 0 ? <p className='muted mt-3'>Group places into named collections — use “Add to collection” on any destination page.</p> : (
          <div className='collection-list'>
            {app.collections.map((c) => (
              <div key={c.id} className='collection'>
                <div className='collection__head'>
                  {renaming === c.id ? (
                    <form className='inline-form' onSubmit={(e) => { e.preventDefault(); if (renameValue.trim()) { app.renameCollection(c.id, renameValue.trim()); setRenaming(null); } }}>
                      <label className='visually-hidden' htmlFor={`rn-${c.id}`}>Collection name</label>
                      <input id={`rn-${c.id}`} className='form-control form-control-sm' value={renameValue} onChange={(e) => setRenameValue(e.target.value)} maxLength={60} autoFocus />
                      <button type='submit' className='btn btn-primary btn-sm'>Save</button>
                      <button type='button' className='btn btn-ghost btn-sm' onClick={() => setRenaming(null)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <h3>{c.name} <span className='muted small'>{c.destinationIds.length} places</span></h3>
                      <div className='d-flex gap-1'>
                        <button type='button' className='icon-btn icon-btn--sm' aria-label={`Rename ${c.name}`} onClick={() => { setRenaming(c.id); setRenameValue(c.name); }}><Pencil size={15} aria-hidden='true' /></button>
                        <button type='button' className='icon-btn icon-btn--sm' aria-label={`Delete ${c.name}`} onClick={() => setToDelete(c)}><Trash2 size={15} aria-hidden='true' /></button>
                      </div>
                    </>
                  )}
                </div>
                {c.destinationIds.length ? (
                  <ul className='collection__items'>
                    {c.destinationIds.map((id) => { const d = getDestination(id); return d ? (
                      <li key={id}>
                        <DestinationImage destination={d} className='collection__img' />
                        <Link to={`/destinations/${id}`}>{d.name}</Link>
                        <button type='button' className='icon-btn icon-btn--sm' aria-label={`Remove ${d.name} from ${c.name}`} onClick={() => app.toggleInCollection(c.id, id)}><X size={14} aria-hidden='true' /></button>
                      </li>
                    ) : null; })}
                  </ul>
                ) : <p className='muted small'>Empty — add places from their destination pages.</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {app.storyBookmarks.length > 0 && (
        <section className='section-tight' aria-labelledby='read-h'>
          <h2 id='read-h' className='h-section'><BookOpen size={20} aria-hidden='true' /> Reading list</h2>
          <div className='story-row'>{app.storyBookmarks.map(getStory).filter(Boolean).map((s) => <StoryCard key={s.id} story={s} />)}</div>
        </section>
      )}

      {app.recent.length > 0 && (
        <section className='section-tight' aria-labelledby='recent-h'>
          <h2 id='recent-h' className='h-section'><Clock size={20} aria-hidden='true' /> Recently viewed</h2>
          <ul className='recent-list'>{app.recent.map((id) => { const d = getDestination(id); return d ? <li key={id}><Link to={`/destinations/${id}`}><DestinationImage destination={d} /><span>{d.name}</span></Link></li> : null; })}</ul>
        </section>
      )}

      <section id='passport' className='passport phase14-passport' aria-labelledby='passport-h'>
        <ContourArt className='passport__contours' tone='dark' />
        <div className='passport__head'>
          <div>
            <Eyebrow tone='saffron'>Discovery passport</Eyebrow>
            <h2 id='passport-h'>{knownVisited.length} of {DESTINATIONS.length} places stamped</h2>
            <p className='muted-light small'>Your own record of places you’ve been — not an official or verified travel document.</p>
          </div>
          <div className='passport__meter' role='img' aria-label={`${pct}% of destinations visited`}><span style={{ '--pct': `${pct}%` }} /><strong>{pct}%</strong></div>
        </div>
        <p className='passport__stats'>{visitedRegions.size} of {REGIONS.length} regions · {visitedCats.size} of {CATEGORIES.length} kinds of place</p>
        <p className='phase14-passport__truth small'><InkText>Stamps are kept on this device only and are never added for you. A place is stamped only when you select it. Saving or planning a place does not count as visiting it.</InkText></p>
        <div className='phase14-passport__feedback'>
          <p className='phase14-passport__status' role='status'>{lastMark ? (lastMark.marked ? `Marked ${lastMark.name} as visited on this device.` : `Removed the visited stamp for ${lastMark.name}.`) : ''}</p>
          {lastMark && <div className='phase14-passport__undo'><button type='button' className='btn btn-ghost btn-sm' onClick={undoMark}><RotateCcw size={14} aria-hidden='true' /> Undo</button></div>}
        </div>
        <ul className='stamp-grid'>
          {DESTINATIONS.map((d) => {
            const on = app.visited.includes(d.id);
            const saved = savedSet.has(d.id);
            const planned = plannedSet.has(d.id);
            const state = [on && 'Visited', planned && 'Planned', saved && 'Saved'].filter(Boolean);
            return (
              <li key={d.id}>
                <button type='button' className={cx('stamp', on && 'is-on')} aria-pressed={on} data-saved={saved ? 'true' : 'false'} data-planned={planned ? 'true' : 'false'} onClick={() => markVisited(d)}>
                  <span className='stamp__ring' aria-hidden='true'>{on ? <BadgeCheck size={20} /> : (REGIONS.find((r) => r.id === d.region)?.short || '')}</span>
                  <span className='stamp__name'>{d.name}</span>
                  <span className='stamp__state' aria-hidden='true'>{state.length ? state.join(' · ') : 'Not marked'}</span>
                  <span className='visually-hidden'>{on ? '(visited — select to unmark)' : '(select to mark as visited)'}</span>
                  {(saved || planned) && <span className='visually-hidden'>{`Also ${[planned && 'planned in a trip', saved && 'saved'].filter(Boolean).join(' and ')}.`}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {trailblazer && (
          <div className='passport__challenges'>
            <h3 className='h-sub'>Regional challenges</h3>
            <ul className='plain-list'>{REGIONS.map((r) => { const all = DESTINATIONS.filter((d) => d.region === r.id); const got = all.filter((d) => app.visited.includes(d.id)).length; return <li key={r.id}>{r.name}: {got}/{all.length} {got === all.length && <BadgeCheck size={14} aria-label='complete' />}</li>; })}</ul>
          </div>
        )}
        {!trailblazer && <p className='small mt-3 mb-0'><Link to='/membership' className='link-light'>Trailblazer</Link> adds regional challenges to your passport.</p>}
      </section>

      <ConfirmDialog open={Boolean(toDelete)} onClose={() => setToDelete(null)} title='Delete collection?' confirmLabel='Delete' danger onConfirm={() => { app.deleteCollection(toDelete.id); app.notify(`Deleted “${toDelete.name}”`); }}>
        “{toDelete?.name}” will be removed. The places themselves stay in the catalogue and in your favourites.
      </ConfirmDialog>
    </div>
  );
}

// Account & Membership Views

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function PasswordInput({ value, onChange, autoComplete, ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-wrap">
      <input type={show ? 'text' : 'password'} className="form-control" value={value} onChange={onChange} autoComplete={autoComplete} {...rest} />
      <button type="button" className="icon-btn icon-btn--sm password-wrap__toggle" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
        {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}

// The public demo logins offered in the boarding drawer.
const DEMO_ACCOUNTS = [
  { id: 'traveller', label: 'Traveller', name: 'Demo traveller', email: 'demo@explorepakistan.example', password: 'DemoTraveller2026', to: null },
  { id: 'admin', label: 'Administrator', name: 'Demo administrator', email: 'admin@explorepakistan.example', password: 'DemoAdmin2026', to: '/admin' },
];

function AuthForms({ variant, mode: controlledMode, onModeChange }) {
  const gate = variant === 'gate';
  const { signIn, notify } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [ownMode, setOwnMode] = useState(params.get('mode') || 'signin');
  const mode = controlledMode || ownMode;
  const setMode = onModeChange || setOwnMode;
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [registered, setRegistered] = useState(false); // "check your email" screen after a successful register
  const [resetRequested, setResetRequested] = useState(false); // generic confirmation after a forgot-password submit
  const [resendState, setResendState] = useState('idle'); // 'idle' | 'sending' | 'sent'
  const [googleEnabled,setGoogleEnabled] = useState(false);
  const [demoFilling, setDemoFilling] = useState(null); // the demo account being typed into the fields
  const demoTimer = useRef(0);
  useEffect(() => () => window.clearInterval(demoTimer.current), []);
  useEffect(() => { const controller = new AbortController(); Promise.resolve().then(() => authApi.googleStatus({signal:controller.signal})).then(x => { if (!controller.signal.aborted) setGoogleEnabled(Boolean(x.enabled)); }).catch(() => {}); return () => controller.abort(); }, []);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setServerError(''); setNeedsVerification(false); };
  const next = params.get('next');

  const switchMode = (id) => { setMode(id); setErrors({}); setServerError(''); setNeedsVerification(false); setRegistered(false); setResetRequested(false); };

  const resendVerification = async () => {
    setResendState('sending');
    try {
      await authApi.resendVerification({ email: form.email.trim() });
      setResendState('sent');
    } catch {
      // Transport errors are not account-specific and must not look like success.
      setResendState('error');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (mode === 'register' && form.name.trim().length < 2) err.name = 'Enter your name (at least 2 characters).';
    if (!EMAIL_RE.test(form.email.trim())) err.email = 'Enter a valid email address, like name@example.com.';
    if (mode === 'register') {
      if (form.password.length < 8) err.password = 'Use at least 8 characters, with a letter and a number.';
      if (form.confirm !== form.password) err.confirm = 'Passwords don’t match.';
    }
    if (mode === 'signin' && !form.password) err.password = 'Enter your password.';
    setErrors(err);
    setServerError('');
    setNeedsVerification(false);
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await authApi.forgotPassword({ email: form.email.trim() });
        setResetRequested(true);
      } else if (mode === 'register') {
        await authApi.register({ name: form.name.trim(), email: form.email.trim(), password: form.password, confirmPassword: form.confirm });
        setRegistered(true);
      } else {
        const user = await signIn({ email: form.email.trim(), password: form.password });
        notify(`Welcome ${gate ? 'aboard' : 'back'}, ${user?.name || form.email.trim()}`);
        // From the gate, the visitor stays on the page they asked for; it simply opens.
        if (next) navigate(`/${next}`); else if (!gate) navigate('/account');
      }
      setForm((f) => ({ ...f, password: '', confirm: '' })); // never keep the password around
    } catch (err) {
      if (err instanceof ApiError && err.errors?.some((e) => e.code === 'email_not_verified')) {
        setNeedsVerification(true);
        setServerError(err.message);
      } else if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // A demo account is typed into the two fields above, where the visitor can see it, then signed in.
  const demoSignIn = async (account) => {
    if (submitting || demoFilling) return;
    window.clearInterval(demoTimer.current);
    setErrors({}); setServerError(''); setNeedsVerification(false);
    setDemoFilling(account.id);
    const instant = import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    await new Promise((resolve) => {
      if (instant) { setForm((f) => ({ ...f, email: account.email, password: account.password })); resolve(); return; }
      const full = account.email + account.password;
      let n = 0;
      setForm((f) => ({ ...f, email: '', password: '' }));
      demoTimer.current = window.setInterval(() => {
        n = Math.min(full.length, n + 2);
        const typed = full.slice(0, n);
        setForm((f) => ({ ...f, email: typed.slice(0, account.email.length), password: typed.slice(account.email.length) }));
        if (n >= full.length) { window.clearInterval(demoTimer.current); window.setTimeout(resolve, 180); }
      }, 22);
    });
    setSubmitting(true);
    try {
      await signIn({ email: account.email, password: account.password });
      notify(`Welcome aboard, ${account.name}`);
      if (account.to) navigate(account.to); else if (next) navigate(`/${next}`);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'The demo account is unavailable right now. Please try again.');
    } finally {
      setSubmitting(false);
      setDemoFilling(null);
      setForm((f) => ({ ...f, password: '' }));
    }
  };

  const tabs = [{ id: 'signin', label: 'Sign in' }, { id: 'register', label: 'Create account' }, { id: 'reset', label: 'Forgot password' }];
  return (
    <div className={cx('auth-card phase14-account', gate && 'auth-card--gate')}>
      {!gate && (
        <div className="segmented segmented--wide" role="tablist" aria-label="Account options">
          {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={mode === t.id} className={cx(mode === t.id && 'is-on')} onClick={() => switchMode(t.id)}>{t.label}</button>)}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={`${mode}-${registered}-${resetRequested}`} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: MOTION.fast + 0.06, ease: MOTION.ease }}>
      {mode === 'register' && registered ? (
        <div className="callout callout--plain mt-4" role="status">
          <Mail size={18} aria-hidden="true" />
          <div>
            <strong>Check your email</strong>
            <p><InkText>{`Look for a verification link at ${form.email.trim()}. If it does not arrive, request a new link below. Open the link to activate your account.`}</InkText></p>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => switchMode('signin')}>Back to sign in</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={resendState === 'sending' || resendState === 'sent'} onClick={resendVerification}>{resendState === 'sent' ? 'Request received' : resendState === 'error' ? 'Retry request' : resendState === 'sending' ? 'Sending…' : 'Resend email'}</button>
            </div>
          </div>
        </div>
      ) : mode === 'reset' && resetRequested ? (
        <div className="callout callout--plain mt-4" role="status">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>Check your email</strong>
            <p><InkText>{`If an account exists for ${form.email.trim()}, a reset link may be delivered. If it arrives, it expires in an hour.`}</InkText></p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => switchMode('signin')}>Back to sign in</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-4">
          {params.get('oauth') && <p className="field__error" role="alert">{params.get('oauth') === 'cancelled' ? 'Google sign-in was cancelled.' : 'Google sign-in could not be completed. Try again or sign in with email. Existing accounts must first verify their email.'}</p>}
          {googleEnabled && mode !== 'reset' && <a className="btn btn-ghost w-100 mb-3" href={authApi.googleSignInUrl()}>Continue with Google</a>}
          {serverError && (
            <div className="callout callout--plain callout--warn mb-3" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <div>
                <p className="mb-0">{serverError}</p>
                {needsVerification && (
                  <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={resendState === 'sending' || resendState === 'sent'} onClick={resendVerification}>
                    {resendState === 'sent' ? 'Request received' : resendState === 'error' ? 'Retry request' : resendState === 'sending' ? 'Sending…' : 'Resend verification email'}
                  </button>
                )}
              </div>
            </div>
          )}
          {mode === 'register' && <Field label="Name" error={errors.name}><input className="form-control" value={form.name} onChange={set('name')} autoComplete="name" /></Field>}
          <Field label="Email" error={errors.email}><input type="email" className="form-control" value={form.email} onChange={set('email')} autoComplete="email" /></Field>
          {mode !== 'reset' && (
            <Field label="Password" error={errors.password} hint={mode === 'register' ? 'At least 8 characters, with a letter and a number.' : undefined}>
              <PasswordInput value={form.password} onChange={set('password')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
            </Field>
          )}
          {mode === 'register' && <Field label="Confirm password" error={errors.confirm}><PasswordInput value={form.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>}
          <button type="submit" className={cx('btn w-100', gate ? 'btn-board gate__submit' : 'btn-primary')} disabled={submitting || Boolean(demoFilling)}>
            {submitting ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}
            {gate && !submitting && <ArrowRight size={18} aria-hidden="true" />}
          </button>
          {gate && mode === 'signin' && (
            <fieldset className="gate-demo">
              <legend>Fill in a demo account</legend>
              <div className="gate-demo__list">
                {DEMO_ACCOUNTS.map((a) => (
                  <button key={a.id} type="button" className={cx('gate-demo__btn', `gate-demo__btn--${a.id}`, demoFilling === a.id && 'is-filling')} disabled={submitting || Boolean(demoFilling)} onClick={() => demoSignIn(a)}>
                    <strong>{a.label}</strong>
                    <span>{a.email}</span>
                    <span>{a.password}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {!gate && <p className="muted small mt-3 mb-0"><Lock size={13} aria-hidden="true" /> Your password is never stored in this browser — only a secure session with our server.</p>}
        </form>
      )}
      </motion.div>
      </AnimatePresence>
      {gate ? (
        <p className="gate__switch">
          {mode === 'signin'
            ? <><button type="button" className="link-btn" onClick={() => switchMode('register')}>New here? Create an account</button><span aria-hidden="true">·</span><button type="button" className="link-btn" onClick={() => switchMode('reset')}>Forgot password?</button></>
            : <button type="button" className="link-btn" onClick={() => switchMode('signin')}>Back to sign in</button>}
        </p>
      ) : <p className="mt-4 mb-0 text-center"><Link to="/explore">Continue as a guest</Link></p>}
    </div>
  );
}

// The way in.
const GATE_OPEN_PATHS = ['/verify-email', '/reset-password', '/credits', '/privacy'];
// On unless the build sets VITE_AUTH_GATE=off.
const authGateOn = () => import.meta.env.VITE_AUTH_GATE !== 'off';
const BOARDING_TITLES = { signin: 'Welcome aboard', register: 'Get your ticket', reset: 'Reset your password' };

function Landing() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [panel, setPanelState] = useState(() => (pathname === '/' ? null : 'signin'));
  useEffect(() => { if (pathname !== '/') setPanelState((p) => p || 'signin'); }, [pathname]);
  // Folding the drawer away on a deep link returns the address to the front page it is showing.
  const setPanel = useCallback((mode) => { setPanelState(mode); if (!mode && pathname !== '/') navigate('/', { replace: true }); }, [pathname, navigate]);
  useDocumentTitle(panel ? 'Sign in' : '');
  useSmoothScroll('landing');
  const today = useMemo(() => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()), []);
  return (
    <AppDataGate>{({ ready, chromeReady }) => (
      <>
        <RouteMeta pathname="/" ready={ready} />
        <SplashScreen />
        <div className={cx('landing', panel && 'is-boarding-open')}>
          <header className="landing-bar">
            <a href="#main" className="skip-link">Skip to content</a>
            <Wordmark />
            <p className="landing-bar__date">Departure <strong>{today}</strong></p>
          </header>
          <main id="main" tabIndex={-1}>
            <Hero catalogReady={chromeReady} onBoard={setPanel} />
            <AgentFilm />
            <LandingFinale onBoard={setPanel} />
          </main>
          <BoardingTabs panel={panel} onPanel={setPanel} />
        </div>
      </>
    )}</AppDataGate>
  );
}

/** The example itinerary as a line the train runs down: each day's stop fills as it arrives, then the trip starts over. */
function JourneyLine({ stops }) {
  const ref = useRef(null);
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const last = stops.length - 1;
  const [at, setAt] = useState(last);
  const [rail, setRail] = useState(null); // the first stop's centre and each stop's distance below it (px)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const items = [...el.children];
      if (!items.length) return;
      const centre = (li) => li.offsetTop + (parseFloat(getComputedStyle(li, '::before').top) || 20) + 8;
      const c0 = centre(items[0]);
      setRail({ top: c0, at: items.map((li) => centre(li) - c0) });
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [stops.length]);
  useEffect(() => {
    const el = ref.current;
    if (reduce || !el || typeof IntersectionObserver !== 'function') { setAt(last); return undefined; }
    let timer = 0; let i = -1;
    const tick = () => {
      i = i >= last ? -1 : i + 1;
      setAt(i);
      timer = window.setTimeout(tick, i === last ? 2800 : i < 0 ? 800 : 1250);
    };
    const io = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry.isIntersecting) { i = -1; setAt(-1); timer = window.setTimeout(tick, 500); }
    }, { threshold: 0.45 });
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(timer); };
  }, [reduce, last]);
  const style = rail ? { '--rail-top': `${rail.top}px`, '--rail-run': `${at < 0 ? 0 : rail.at[at]}px` } : undefined;
  return (
    <ol ref={ref} className={cx('journey-line', rail && 'journey-line--live', at < 0 && 'is-clearing')} style={style} aria-label="Example itinerary">
      {stops.map(([id, note], i) => (
        <li key={id} className={cx(i <= at && 'is-reached', i === at && 'is-here')}>
          <span className="journey-line__day">Day {i * 2 + 1}</span>
          <Link to={`/destinations/${id}`}>{getDestination(id).name}</Link>
          <span className="muted">{note}</span>
        </li>
      ))}
    </ol>
  );
}

function LandingFinale({ onBoard }) {
  return (
    <section className="landing-finale" aria-labelledby="landing-finale-title">
      <div className="landing-finale__inner">
        <p className="landing-finale__urdu" lang="ur" dir="rtl" aria-hidden="true">آپ کا سفر منتظر ہے</p>
        <h2 id="landing-finale-title" className="landing-finale__title"><SplitWords text="Your platform is waiting." /></h2>
        <p className="landing-finale__lede">Sign in to open every guide, save the places you love, plan a trip day by day and see what each operator really charges.</p>
        <div className="landing-finale__ctas">
          <button type="button" className="btn btn-board" onClick={() => onBoard('signin')}>Sign in <ArrowRight size={18} aria-hidden="true" /></button>
          <button type="button" className="btn btn-platform-ink" onClick={() => onBoard('register')}>Create an account</button>
        </div>
      </div>
      <p className="landing-finale__fine">© {new Date().getFullYear()} Explore Pakistan · Heights are approximate, in metres above mean sea level · <Link to="/credits">Photo credits</Link> · <Link to="/privacy">Privacy</Link></p>
    </section>
  );
}

// The two tabs, and the drawer either one grows into.
function BoardingTabs({ panel, onPanel }) {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const phone = useMediaQuery('(max-width: 767.98px)');
  const open = Boolean(panel);
  const drawerRef = useRef(null);
  const tabRefs = useRef({});
  const lastTab = useRef('signin');
  const [from, setFrom] = useState(null);
  const close = useCallback(() => onPanel(null), [onPanel]);
  const choose = (mode) => {
    lastTab.current = mode;
    const tab = tabRefs.current[mode]?.getBoundingClientRect();
    if (tab && !phone) {
      const w = Math.min(window.innerWidth - 24, 620);
      const left = window.innerWidth - 12 - w;
      setFrom(`inset(${Math.max(0, tab.top - 12)}px ${Math.max(0, window.innerWidth - 12 - tab.right)}px ${Math.max(0, window.innerHeight - 12 - tab.bottom)}px ${Math.max(0, tab.left - left)}px)`);
    } else setFrom(null);
    onPanel(mode);
  };
  // While the drawer is out the page behind it holds still and Escape folds it away.
  useEffect(() => {
    if (!open) return undefined;
    window.__lenis?.stop();
    document.documentElement.classList.add('is-drawer-open');
    const opener = document.activeElement;
    const t = window.setTimeout(() => drawerRef.current?.querySelector('input, button:not(.boarding__close)')?.focus({ preventScroll: true }), 60);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab' || !drawerRef.current) return;
      const nodes = [...drawerRef.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return;
      if (e.shiftKey && document.activeElement === nodes[0]) { e.preventDefault(); nodes[nodes.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === nodes[nodes.length - 1]) { e.preventDefault(); nodes[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('is-drawer-open');
      if (!document.documentElement.classList.contains('is-boarding')) window.__lenis?.start();
      if (opener && typeof opener.focus === 'function' && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, close]);
  const full = 'inset(0px 0px 0px 0px)';
  const anim = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : phone
      ? { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }
      : { initial: { clipPath: from || 'inset(0px 0px 0px 100%)' }, animate: { clipPath: full }, exit: { clipPath: from || 'inset(0px 0px 0px 100%)' } };
  return (
    <>
      <div className={cx('board-tabs', open && 'is-away')} role="group" aria-label="Board the Indus line">
        {[['signin', 'Sign in'], ['register', 'Create account']].map(([mode, label]) => (
          <button key={mode} type="button" ref={(n) => { tabRefs.current[mode] = n; }} className={cx('board-tab', `board-tab--${mode}`)} onClick={() => choose(mode)} aria-haspopup="dialog" aria-expanded={panel === mode} tabIndex={open ? -1 : 0}>
            <span className="board-tab__label">{label}</span>
            <Plus size={18} aria-hidden="true" className="board-tab__plus" />
          </button>
        ))}
      </div>
      <AnimatePresence>
        {open && <motion.div key="veil" className="boarding-veil" onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} />}
        {open && (
          <motion.div
            key="drawer"
            ref={drawerRef}
            className="boarding"
            role="dialog"
            aria-modal="true"
            aria-labelledby="boarding-title"
            data-lenis-prevent=""
            {...anim}
            transition={{ duration: reduce ? 0.15 : 0.62, ease: [0.76, 0, 0.24, 1] }}
          >
            <motion.div className="boarding__body" initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: reduce ? 0 : 0.32, ease: MOTION.ease }}>
              <button type="button" className="boarding__close" onClick={close} aria-label="Close"><X size={22} aria-hidden="true" /></button>
              <p className="boarding__urdu" lang="ur" dir="rtl" aria-hidden="true">خوش آمدید</p>
              <h2 id="boarding-title" className="boarding__title">{BOARDING_TITLES[panel] || BOARDING_TITLES.signin}</h2>
              <AuthForms variant="gate" mode={panel} onModeChange={(m) => onPanel(m)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// Shown for the moment the session is being checked, so a signed-in visitor never sees the gate flash.
function TicketCheck() {
  return (
    <div className="ticket-check" role="status" aria-live="polite">
      <div className="ticket-check__board"><span lang="ur" dir="rtl" aria-hidden="true">ایکسپلور پاکستان</span><strong>Explore Pakistan</strong></div>
      <p><Loader2 size={18} className="spin" aria-hidden="true" /> Checking your ticket…</p>
    </div>
  );
}

function ChangePasswordPanel() {
  const { notify } = useApp();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setServerError(''); };

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (!form.currentPassword) err.currentPassword = 'Enter your current password.';
    if (form.newPassword.length < 8) err.newPassword = 'Use at least 8 characters, with a letter and a number.';
    if (form.confirmNewPassword !== form.newPassword) err.confirmNewPassword = 'Passwords don’t match.';
    setErrors(err);
    setServerError('');
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      await authApi.changePassword(form);
      setForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
      notify('Password changed');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <h2 className="h-sub"><Shield size={18} aria-hidden="true" /> Change password</h2>
      {serverError && <p className="field__error"><AlertCircle size={14} aria-hidden="true" /> {serverError}</p>}
      <Field label="Current password" error={errors.currentPassword}><PasswordInput value={form.currentPassword} onChange={set('currentPassword')} autoComplete="current-password" /></Field>
      <Field label="New password" error={errors.newPassword} hint="At least 8 characters, with a letter and a number."><PasswordInput value={form.newPassword} onChange={set('newPassword')} autoComplete="new-password" /></Field>
      <Field label="Confirm new password" error={errors.confirmNewPassword}><PasswordInput value={form.confirmNewPassword} onChange={set('confirmNewPassword')} autoComplete="new-password" /></Field>
      <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Changing…' : 'Change password'}</button>
    </form>
  );
}

function AccountPage() {
  const app = useApp();
  const {
    profile, signOut, updateAuthProfile, preferences, setPreferences, plan, membershipData, notify,
    guestImportHasFailedItems, guestTripsCount, guestFavoritesCount, importBusy, runGuestImport,
  } = app;
  useDocumentTitle(profile.signedIn ? 'Your account' : 'Sign in');
  const [draft, setDraft] = useState({ name: profile.name, homeCity: preferences.homeCity, interests: preferences.interests || [], pace: preferences.pace });
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => { setDraft({ name: profile.name, homeCity: preferences.homeCity, interests: preferences.interests || [], pace: preferences.pace }); }, [profile.name, preferences]);

  // Scrolls to the My Reviews panel when this page is reached with
  // #my-reviews in the URL (Phase 9H's notification "View in My Reviews"
  // link, Phase 9I's navigation fix) — a React Router <Link> navigation changes the URL/hash but
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#my-reviews' && hash !== '#notifications') return;
    const el = document.getElementById(hash.slice(1));
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
  }, [hash, profile.signedIn]);

  if (!profile.signedIn) {
    const art = extraMedia('generated-01-mountain-road-sunrise');
    return (
      <div className="account-split phase14-account">
        <motion.aside className="account-art" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: MOTION.slow, ease: MOTION.ease }}>
          {art ? <img src={art.path} alt="" className="account-art__img" /> : <ContourArt className="account-art__contours" tone="dark" />}
          <div className="account-art__shade" aria-hidden="true" />
          <div className="account-art__copy">
            <Eyebrow tone="saffron">Your travel journal</Eyebrow>
            <h1>Keep every road you mean to take.</h1>
            <ul className="account-art__benefits">
              <li><RouteIcon size={18} aria-hidden="true" /> Sign in to access your trips and saved places across devices.</li>
              <li><BadgeCheck size={18} aria-hidden="true" /> Stamp each place you reach in your discovery passport.</li>
            </ul>
          </div>
        </motion.aside>
        <motion.section className="account-form" aria-labelledby="account-form-title" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: MOTION.slow, delay: 0.08, ease: MOTION.ease }}>
          <div className="account-form__inner">
            <h2 id="account-form-title">Sign in or create an account</h2>
            <p className="muted">As a guest, your trips and saved places stay in this browser. Sign in to save them to your account. Collections and passport stamps stay in this browser.</p>
            <AuthForms />
          </div>
        </motion.section>
      </div>
    );
  }
  const save = async (e) => {
    e.preventDefault();
    if (draft.name.trim().length < 2) { setNameError('Enter your name (at least 2 characters).'); return; }
    setNameError('');
    setSaving(true);
    try {
      await updateAuthProfile({ name: draft.name.trim() });
      setPreferences({ homeCity: draft.homeCity, interests: draft.interests, pace: draft.pace });
      notify('Profile saved');
    } catch (err) {
      setNameError(err instanceof ApiError ? err.message : 'Could not save your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="page container-wide">
      <header className="page-head page-head--plain">
        <Eyebrow urdu="میرا کھاتہ">Account</Eyebrow>
        <h1>Salaam, {profile.name}</h1>
        <p className="page-lead">Signed in on this device as {profile.email}.</p>
        <p><Link to="/account/documents">Open your document centre</Link></p>
      </header>
      <div className="dash-grid phase14-account">
        <Link to="/membership" className={cx('dash-card dash-card--plan', `dash-card--${plan.id}`)}><Crown size={20} aria-hidden="true" /><span className="muted small">Membership</span><strong>{plan.name}</strong><span className="small">{membershipData?.membership ? `Active until ${formatDate(membershipData.membership.expiresAt)}` : plan.pricePkr ? `${formatPkr(plan.pricePkr)} / year · Upgrade` : 'Free · See plans'}</span></Link>
        <Link to="/plan" className="dash-card"><RouteIcon size={20} aria-hidden="true" /><span className="muted small">Trips</span><strong>{app.trips.length}</strong><span className="small">{Number.isFinite(plan.limits.trips) ? `of ${plan.limits.trips}` : 'Unlimited'}</span></Link>
        <Link to="/saved" className="dash-card"><Heart size={20} aria-hidden="true" /><span className="muted small">Favourites</span><strong>{app.favorites.length}</strong><span className="small">{app.collections.length} collection{app.collections.length === 1 ? '' : 's'}</span></Link>
        <Link to="/saved#passport" className="dash-card"><BadgeCheck size={20} aria-hidden="true" /><span className="muted small">Passport</span><strong>{app.visited.length}/{DESTINATIONS.length}</strong><span className="small">places stamped</span></Link>
      </div>
      <div className="row g-4 mt-1">
        <div className="col-lg-7">
          <form className="panel" onSubmit={save} noValidate>
            <h2 className="h-sub"><User size={18} aria-hidden="true" /> Profile and preferences</h2>
            <Field label="Name" error={nameError}><input className="form-control" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} autoComplete="name" /></Field>
            <Field label="Home city" hint="Used to suggest nearby trips."><select className="form-select" value={draft.homeCity} onChange={(e) => setDraft((d) => ({ ...d, homeCity: e.target.value }))}>{CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <fieldset className="filter-group"><legend>Interests</legend><div className="filter-group__chips">
              {CATEGORIES.map((c) => <ToggleChip key={c.id} pressed={draft.interests.includes(c.id)} onClick={() => setDraft((d) => ({ ...d, interests: d.interests.includes(c.id) ? d.interests.filter((x) => x !== c.id) : [...d.interests, c.id] }))}>{c.label}</ToggleChip>)}
            </div></fieldset>
            <Field label="Preferred pace"><select className="form-select" value={draft.pace} onChange={(e) => setDraft((d) => ({ ...d, pace: e.target.value }))}>{DIFFICULTIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Field>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
          </form>
          <div className="mt-4"><ChangePasswordPanel /></div>
        </div>
        <div className="col-lg-5">
          <div className="panel">
            <h2 className="h-sub">Suggested for you</h2>
            {(() => {
              const picks = rankDestinations({ interests: draft.interests, from: draft.homeCity, effort: draft.pace, season: 'any' }).slice(0, 3);
              return picks.length ? <ul className="plain-list">{picks.map((r) => <li key={r.destination.id}><Link to={`/destinations/${r.destination.id}`}>{r.destination.name}</Link> <span className="muted small">{r.fit}</span></li>)}</ul> : <p className="muted small">Choose a few interests to see suggestions.</p>;
            })()}
          </div>
          <div className="panel">
            <h2 className="h-sub">This device</h2>
            <p className="small">Your account keeps your trips and saved places after you sign out. Sign in again to access them. Guest trips and saved places use this browser and Explorer limits. Collections, passport stamps, comparisons and packing lists stay in this browser.</p>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost" onClick={async () => { await signOut(); notify('Signed out'); }}><LogOut size={16} aria-hidden="true" /> Sign out</button>
              <button type="button" className="btn btn-ghost text-danger-soft" onClick={() => setConfirmRemove(true)}><Trash2 size={16} aria-hidden="true" /> Reset this device</button>
            </div>
            {guestImportHasFailedItems && (guestTripsCount > 0 || guestFavoritesCount > 0) ? (
              <div className="mt-3 p-3" style={{ background: 'rgba(200, 120, 20, .08)', borderRadius: 'var(--r-sm)' }}>
                <p className="small mb-2">
                  Some of what was saved on this device before you signed in couldn't be
                  brought into your account last time
                  {guestTripsCount > 0 && <> — {guestTripsCount} trip{guestTripsCount === 1 ? '' : 's'}</>}
                  {guestTripsCount > 0 && guestFavoritesCount > 0 && ' and'}
                  {guestFavoritesCount > 0 && <> {guestFavoritesCount} saved place{guestFavoritesCount === 1 ? '' : 's'}</>} still only on this device.
                </p>
                <button type="button" className="btn btn-sm btn-primary" onClick={runGuestImport} disabled={importBusy}>
                  {importBusy ? 'Retrying…' : 'Retry import'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <div className="panel mt-4">
        <h2 id="notifications" tabIndex={-1} className="h-sub"><Bell size={18} aria-hidden="true" /> Notifications</h2>
        <NotificationsPanel key={profile.ownerKey} />
      </div>
      <div className="panel mt-4">
        <h2 className="h-sub"><Send size={18} aria-hidden="true" /> My travel inquiries</h2>
        <MyInquiriesPanel />
      </div>
      <div className="panel mt-4">
        <h2 className="h-sub"><Briefcase size={18} aria-hidden="true" /> My supplier enquiries</h2>
        <MySupplierEnquiriesPanel />
      </div>
      <div className="panel mt-4 phase14-account" id="my-reviews" tabIndex={-1}>
        <h2 className="h-sub"><Star size={18} aria-hidden="true" /> My reviews</h2>
        <MyReviewsPanel />
      </div>
      <ConfirmDialog open={confirmRemove} onClose={() => setConfirmRemove(false)} title="Reset this device?" confirmLabel="Sign out and reset" danger onConfirm={async () => { await signOut(); setPreferences(DEFAULT_PREFERENCES); notify('Signed out and reset on this device'); }}>
        This signs you out and clears your preferences on this device. Your account itself isn’t deleted — trips, saved places and your membership are kept.
      </ConfirmDialog>
    </div>
  );
}

const BOOKING_STATUS_LABELS = {
  pending: 'Pending', under_review: 'Under review', operator_contacted: 'Operator contacted',
  awaiting_customer: 'Awaiting your response', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled',
};
const CUSTOMER_CANCELLABLE_STATUSES = ['pending', 'under_review', 'operator_contacted', 'awaiting_customer'];

// "My Travel Inquiries" — lists what the customer submitted via BookingInquiryForm
function MyInquiriesPanel() {
  const { notify } = useApp();
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null); // the full request object for the detail modal

  const load = useCallback(() => {
    setStatus('loading');
    bookingRequestsApi.listMyBookingRequests({ page: 1, limit: 20 })
      .then((data) => { setItems(data.items); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const openDetail = (summary) => {
    bookingRequestsApi.getMyBookingRequest(summary._id)
      .then((full) => setSelected(full))
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Could not load this inquiry.', { tone: 'warn' }));
  };

  if (status === 'loading') return <EmptyState level={4} icon={Loader2} title="Loading your inquiries…" />;
  if (status === 'error') {
    return <EmptyState level={4} icon={AlertCircle} title="Couldn’t load your inquiries" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={load}>Try again</button>} />;
  }
  if (!items.length) {
    return <p className="muted small">You haven’t submitted any travel inquiries yet — look for “Submit a travel inquiry” on a package’s price details.</p>;
  }

  return (
    <>
      <ul className="plain-list">
        {items.map((r) => {
          const latest = r.statusHistory?.[r.statusHistory.length - 1];
          return (
            <li key={r._id} className="d-flex flex-wrap justify-content-between align-items-start gap-2 py-2" style={{ borderBottom: '1px solid var(--line)' }}>
              <div>
                <strong>{r.packageSnapshot.title}</strong> <Link to={`/account/inquiries/${encodeURIComponent(r._id)}`} className='small btn-link-plain'>Open summary</Link>
                <div className="small muted">
                  {r.requestNumber} · {formatDate(r.startDate)}–{formatDate(r.endDate)} · {r.travelerCount} traveler{r.travelerCount === 1 ? '' : 's'}
                </div>
                <div className="small">{BOOKING_STATUS_LABELS[r.status] || r.status}{latest?.message ? ` — ${latest.message}` : ''}</div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetail(r)}>View</button>
            </li>
          );
        })}
      </ul>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Inquiry ${selected.requestNumber}` : ''} variant="side">
        {selected && <InquiryDetail request={selected} onCancelled={(updated) => { setSelected(updated); load(); }} />}
      </Modal>
    </>
  );
}

function InquiryDetail({ request, onCancelled }) {
  const { notify } = useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancellable = CUSTOMER_CANCELLABLE_STATUSES.includes(request.status);

  const cancel = async () => {
    setCancelling(true);
    try {
      const updated = await bookingRequestsApi.cancelMyBookingRequest(request._id, '');
      notify('Inquiry cancelled.');
      setConfirmOpen(false);
      onCancelled(updated);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not cancel this inquiry.', { tone: 'warn' });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div>
      <p className="eyebrow">{request.packageSnapshot.operatorName}</p>
      <h3>{request.packageSnapshot.title}</h3>
      <p className='small'><Link to={`/account/inquiries/${encodeURIComponent(request._id)}`}>Open printable summary</Link></p>
      <dl className="detail-list">
        <div><dt>Status</dt><dd>{BOOKING_STATUS_LABELS[request.status] || request.status}</dd></div>
        <div><dt>Dates</dt><dd>{formatDate(request.startDate)} – {formatDate(request.endDate)}{request.flexibleDates ? ' (flexible)' : ''}</dd></div>
        <div><dt>Travelers</dt><dd>{request.travelerCount}</dd></div>
        <div><dt>Submitted</dt><dd>{formatDate(request.createdAt)}</dd></div>
        <div><dt>Indicative price</dt><dd>{formatPkr(request.packageSnapshot.priceAmount)} ({PRICE_BASIS_LABEL[request.packageSnapshot.priceBasis]})</dd></div>
      </dl>
      <p className="small muted">The listed package price is indicative and subject to confirmation by the tour operator.</p>
      <h4>Status history</h4>
      <ul className="plain-list">
        {request.statusHistory.map((h, i) => (
          <li key={i} className="py-1">
            <strong>{BOOKING_STATUS_LABELS[h.toStatus] || h.toStatus}</strong>
            <div className="small muted">{formatDate(h.createdAt)}{h.message ? ` — ${h.message}` : ''}</div>
          </li>
        ))}
      </ul>
      {cancellable ? (
        <>
          <button type="button" className="btn btn-ghost text-danger-soft" onClick={() => setConfirmOpen(true)}><X size={16} aria-hidden="true" /> Cancel inquiry</button>
          <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Cancel this inquiry?" confirmLabel={cancelling ? 'Cancelling…' : 'Cancel inquiry'} danger onConfirm={cancel}>
            This withdraws your travel inquiry. You can submit a new one at any time.
          </ConfirmDialog>
        </>
      ) : (
        <p className="small muted">
          {request.status === 'confirmed' ? 'This inquiry has been confirmed by the operator — contact Explore Pakistan if you need to cancel.' : 'This inquiry is no longer eligible for self-service cancellation.'}
        </p>
      )}
    </div>
  );
}

const SUPPLIER_ENQUIRY_STATUS_LABELS = {
  pending: 'Pending', acknowledged: 'Acknowledged', supplier_contacted: 'Supplier contacted',
  closed: 'Closed', cancelled: 'Cancelled',
};
const SUPPLIER_ENQUIRY_CANCELLABLE_STATUSES = ['pending', 'acknowledged', 'supplier_contacted'];

// "My supplier enquiries" — mirrors MyInquiriesPanel exactly, for SupplierEnquiry instead of BookingRequest.
function MySupplierEnquiriesPanel() {
  const { notify } = useApp();
  const [status, setStatus] = useState('loading');
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);

  const load = useCallback(() => {
    setStatus('loading');
    supplierEnquiriesApi.listMySupplierEnquiries({ page: 1, limit: 20 })
      .then((data) => { setItems(data.items); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const openDetail = (summary) => {
    supplierEnquiriesApi.getMySupplierEnquiry(summary._id)
      .then((full) => setSelected(full))
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Could not load this enquiry.', { tone: 'warn' }));
  };

  if (status === 'loading') return <EmptyState level={4} icon={Loader2} title="Loading your enquiries…" />;
  if (status === 'error') {
    return <EmptyState level={4} icon={AlertCircle} title="Couldn’t load your enquiries" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={load}>Try again</button>} />;
  }
  if (!items.length) {
    return <p className="muted small">You haven’t sent any supplier enquiries yet — look for “Send enquiry” on a supplier’s partner listing.</p>;
  }

  return (
    <>
      <ul className="plain-list">
        {items.map((r) => {
          const latest = r.statusHistory?.[r.statusHistory.length - 1];
          return (
            <li key={r._id} className="d-flex flex-wrap justify-content-between align-items-start gap-2 py-2" style={{ borderBottom: '1px solid var(--line)' }}>
              <div>
                <strong>{r.supplierSnapshot.canonicalName}</strong> <Link to={`/account/enquiries/${encodeURIComponent(r._id)}`} className='small btn-link-plain'>Open summary</Link>
                <div className="small muted">
                  {r.enquiryNumber} · {formatDate(r.startDate)}–{formatDate(r.endDate)} · {r.travelerCount} traveler{r.travelerCount === 1 ? '' : 's'}
                </div>
                <div className="small">{SUPPLIER_ENQUIRY_STATUS_LABELS[r.status] || r.status}{latest?.message ? ` — ${latest.message}` : ''}</div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetail(r)}>View</button>
            </li>
          );
        })}
      </ul>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Enquiry ${selected.enquiryNumber}` : ''} variant="side">
        {selected && <SupplierEnquiryDetail enquiry={selected} onCancelled={(updated) => { setSelected(updated); load(); }} />}
      </Modal>
    </>
  );
}

function SupplierEnquiryDetail({ enquiry, onCancelled }) {
  const { notify } = useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancellable = SUPPLIER_ENQUIRY_CANCELLABLE_STATUSES.includes(enquiry.status);

  const cancel = async () => {
    setCancelling(true);
    try {
      const updated = await supplierEnquiriesApi.cancelMySupplierEnquiry(enquiry._id, '');
      notify('Enquiry cancelled.');
      setConfirmOpen(false);
      onCancelled(updated);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not cancel this enquiry.', { tone: 'warn' });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div>
      <p className="eyebrow">{PARTNER_BUSINESS_TYPE_LABEL[enquiry.supplierSnapshot.businessType] || enquiry.supplierSnapshot.businessType}</p>
      <h3>{enquiry.supplierSnapshot.canonicalName}</h3>
      <p className='small'><Link to={`/account/enquiries/${encodeURIComponent(enquiry._id)}`}>Open printable summary</Link></p>
      <dl className="detail-list">
        <div><dt>Status</dt><dd>{SUPPLIER_ENQUIRY_STATUS_LABELS[enquiry.status] || enquiry.status}</dd></div>
        <div><dt>Dates</dt><dd>{formatDate(enquiry.startDate)} – {formatDate(enquiry.endDate)}{enquiry.flexibleDates ? ' (flexible)' : ''}</dd></div>
        <div><dt>Travelers</dt><dd>{enquiry.travelerCount}</dd></div>
        <div><dt>Submitted</dt><dd>{formatDate(enquiry.createdAt)}</dd></div>
        <div><dt>What you asked for</dt><dd>{enquiry.serviceRequirements}</dd></div>
      </dl>
      <p className="small muted">This is not a confirmed booking — Explore Pakistan does not take bookings or payments on this supplier’s behalf.</p>
      <h4>Status history</h4>
      <ul className="plain-list">
        {enquiry.statusHistory.map((h, i) => (
          <li key={i} className="py-1">
            <strong>{SUPPLIER_ENQUIRY_STATUS_LABELS[h.toStatus] || h.toStatus}</strong>
            <div className="small muted">{formatDate(h.createdAt)}{h.message ? ` — ${h.message}` : ''}</div>
          </li>
        ))}
      </ul>
      {cancellable ? (
        <>
          <button type="button" className="btn btn-ghost text-danger-soft" onClick={() => setConfirmOpen(true)}><X size={16} aria-hidden="true" /> Cancel enquiry</button>
          <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Cancel this enquiry?" confirmLabel={cancelling ? 'Cancelling…' : 'Cancel enquiry'} danger onConfirm={cancel}>
            This withdraws your enquiry. You can send a new one at any time.
          </ConfirmDialog>
        </>
      ) : (
        <p className="small muted">This enquiry is no longer eligible for self-service cancellation.</p>
      )}
    </div>
  );
}

// Landing page for the link emailed by POST /auth/register and POST /auth/resend-verification.
function VerifyEmailPage() {
  useDocumentTitle('Verify your email');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [status, setStatus] = useState(token ? 'verifying' : 'missing'); // missing | verifying | success | error
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState('');
  const [resendState, setResendState] = useState('idle');

  useEffect(() => {
    if (!token) return;
    let active = true;
    authApi.verifyEmail({ token })
      .then(() => { if (active) setStatus('success'); })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      });
    return () => { active = false; };
  }, [token]);

  const resend = async (e) => {
    e.preventDefault();
    setResendState('sending');
    try { await authApi.resendVerification({ email: resendEmail.trim() }); setResendState('sent'); } catch { setResendState('error'); }
  };

  return (
    <div className="page container-narrow">
      {status === 'missing' && (
        <EmptyState level={1} icon={AlertCircle} title="Missing verification link">
          Open the link from your verification email, or request a new one below.
        </EmptyState>
      )}
      {status === 'verifying' && <EmptyState level={1} icon={Loader2} title="Verifying your email…">This only takes a moment.</EmptyState>}
      {status === 'success' && (
        <EmptyState level={1} icon={CheckCircle2} title="Email verified" actions={<Link to="/account" className="btn btn-primary">Sign in</Link>}>
          Your email is verified — you can sign in now.
        </EmptyState>
      )}
      {status === 'error' && <EmptyState level={1} icon={AlertCircle} title="This link is invalid or has expired">{message}</EmptyState>}
      {(status === 'error' || status === 'missing') && (
        <form className="panel mt-4 phase14-account" onSubmit={resend} noValidate>
          <Field label="Email"><input type="email" className="form-control" value={resendEmail} onChange={(e) => setResendEmail(e.target.value)} autoComplete="email" /></Field>
          <button type="submit" className="btn btn-primary" disabled={resendState === 'sending' || resendState === 'sent'}>{resendState === 'sent' ? 'Request received' : resendState === 'error' ? 'Retry request' : resendState === 'sending' ? 'Sending…' : 'Resend verification email'}</button>
        </form>
      )}
    </div>
  );
}

// Landing page for the link emailed by POST /auth/forgot-password.
function ResetPasswordPage() {
  useDocumentTitle('Reset your password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (form.password.length < 8) err.password = 'Use at least 8 characters, with a letter and a number.';
    if (form.confirm !== form.password) err.confirm = 'Passwords don’t match.';
    setErrors(err);
    setServerError('');
    if (Object.keys(err).length) return;
    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, password: form.password, confirmPassword: form.confirm });
      setDone(true);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="page container-narrow">
        <EmptyState level={1} icon={AlertCircle} title="Missing reset link" actions={<Link to="/account?mode=reset" className="btn btn-primary">Request a new link</Link>}>
          Open the link from your password reset email.
        </EmptyState>
      </div>
    );
  }
  if (done) {
    return (
      <div className="page container-narrow">
        <EmptyState level={1} icon={CheckCircle2} title="Password reset" actions={<Link to="/account" className="btn btn-primary">Sign in</Link>}>
          Your password has been changed. Sign in with your new password.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="page container-narrow">
      <header className="page-head page-head--plain phase14-account"><Eyebrow>Account</Eyebrow><h1>Choose a new password</h1></header>
      <form className="panel" onSubmit={submit} noValidate>
        {serverError && <p className="field__error"><AlertCircle size={14} aria-hidden="true" /> {serverError}</p>}
        <Field label="New password" error={errors.password} hint="At least 8 characters, with a letter and a number."><PasswordInput value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>
        <Field label="Confirm new password" error={errors.confirm}><PasswordInput value={form.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
        <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Please wait…' : 'Reset password'}</button>
      </form>
    </div>
  );
}

// A provider whose checkout session needs a form POST is reached by auto-submitting a real, briefly invisible <form>
function submitPaymentRedirectForm(actionUrl, fields) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = actionUrl;
  for (const [key, value] of Object.entries(fields || {})) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

// Each plan printed as a rail ticket: what kind of ticket it is, by what it lets you do.
const PLAN_TICKETS = {
  explorer: { kind: 'Platform ticket' },
  plus: { kind: 'Season ticket' },
  trailblazer: { kind: 'All-lines pass' },
};

function MembershipPage() {
  useDocumentTitle('Membership');
  const { profile, plan: current, membershipData, refreshMembership, notify } = useApp();
  const [searchParams] = useSearchParams();
  const [choosing, setChoosing] = useState(null);
  const [starting, setStarting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const idempotencyKeyRef = useRef(null);
  const eligible = TOUR_PACKAGES.filter((p) => p.membershipEligibility.length);
  const select = (p) => { setCheckoutError(''); idempotencyKeyRef.current = null; setChoosing(p); };
  // Choosing a plan tears its ticket's stub off along the perforation, then opens checkout.
  const reduceMotion = useReducedMotion();
  const [tearing, setTearing] = useState(null);
  const choose = (p) => {
    if (reduceMotion || import.meta.env.MODE === 'test') { select(p); return; }
    setTearing(p.id);
    window.setTimeout(() => { setTearing(null); select(p); }, 380);
  };

  // If the account already has an active paid membership with time remaining
  const startCheckout = async () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = membershipsApi.newIdempotencyKey();
    setStarting(true);
    setCheckoutError('');
    try {
      const result = await membershipsApi.checkout(choosing.id, { idempotencyKey: idempotencyKeyRef.current });
      if (result.method === 'POST' && result.formFields) {
        submitPaymentRedirectForm(result.checkoutUrl, result.formFields);
      } else {
        window.location.assign(result.checkoutUrl);
      }
    } catch (err) {
      setCheckoutError(err instanceof ApiError ? err.message : 'Could not start checkout. Please try again.');
      setStarting(false);
    }
  };

  // After a provider redirects the browser back here, never trust the query string by itself
  const [returnBanner, setReturnBanner] = useState(null); // null | { status, planId }
  useEffect(() => {
    if (searchParams.get('checkout') !== 'return') return;
    const paymentId = searchParams.get('paymentId');
    if (!paymentId) return;
    if (searchParams.get('cancelled') === '1') {
      setReturnBanner({ status: 'cancelled' });
      return;
    }
    (async () => {
      setReturnBanner({ status: 'checking' });
      try {
        let payment = await membershipsApi.getPayment(paymentId);
        if (payment.status === 'pending') {
          const verified = await membershipsApi.verifyPayment(paymentId);
          payment = { ...payment, status: verified.status };
        }
        if (payment.status === 'completed') await refreshMembership();
        setReturnBanner({ status: payment.status, planId: payment.planId });
      } catch {
        setReturnBanner({ status: 'unknown' });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const benefitRows = [
    { label: 'Trip plans', get: (p) => (Number.isFinite(p.limits.trips) ? `Up to ${p.limits.trips}` : 'Unlimited') },
    { label: 'Collections', get: (p) => (Number.isFinite(p.limits.collections) ? `Up to ${p.limits.collections}` : 'Unlimited') },
    { label: 'Favourites, quiz, concierge, compare', get: () => 'Included' },
    { label: 'Proposed member saving', get: (p) => (p.discountRate ? `${Math.round(p.discountRate * 100)}% on eligible packages` : '—') },
    { label: 'Passport regional challenges', get: (p) => (p.id === 'trailblazer' ? 'Included' : '—') },
  ];
  return (
    <div className="page container-wide">
      <header className="page-head page-head--plain">
        <Eyebrow urdu="رکنیت">Membership</Eyebrow>
        <h1>Choose how you travel with us</h1>
        <p className="page-lead">Explorer is free for everyone. Plan prices and benefits below are Explore Pakistan’s proposed programme terms — they are not tour operators’ rates or offers.</p>
      </header>
      {returnBanner && (
        <div className={cx('callout callout--plain mb-4', returnBanner.status === 'failed' && 'callout--warn')} role="status">
          {returnBanner.status === 'checking' && <p>Checking your payment status…</p>}
          {returnBanner.status === 'completed' && <p><strong>Payment received.</strong> Your {returnBanner.planId} membership is now active.</p>}
          {returnBanner.status === 'pending' && <p>Your payment hasn’t been confirmed yet. This can take a short while — refresh this page shortly, or contact us if it doesn’t update.</p>}
          {returnBanner.status === 'failed' && <p>This payment did not succeed. No membership was activated and nothing further was charged.</p>}
          {returnBanner.status === 'cancelled' && <p>Checkout was cancelled. No charge was made.</p>}
          {returnBanner.status === 'unknown' && <p>Could not confirm this payment's status right now. Check your account again shortly.</p>}
        </div>
      )}
      <div className="plan-grid phase14-account">
        {MEMBERSHIP_PLANS.map((p, i) => {
          const isCurrent = current.id === p.id;
          const isFree = p.pricePkr === 0;
          // A free plan is never something to click into — it's just what you have once no paid plan is active.
          const disabled = isCurrent || isFree;
          const label = isCurrent ? 'Current plan' : isFree ? 'Included until a paid plan starts' : `Choose ${p.name}`;
          return (
            <article key={p.id} className={cx('plan-card', `plan-card--${p.id}`, isCurrent && 'is-current', tearing === p.id && 'is-tearing')}>
              <div className="plan-card__stub" aria-hidden="true">
                <span className="plan-card__class">{PLAN_TICKETS[p.id]?.kind || 'Ticket'}</span>
                <span className="plan-card__serial">No. EP-{String(i + 1).padStart(4, '0')}</span>
                <span className="plan-card__notch plan-card__notch--l" /><span className="plan-card__notch plan-card__notch--r" />
              </div>
              {isCurrent && <span className="plan-card__badge">Your plan</span>}
              <h2>{p.name}</h2>
              <p className="plan-card__price">{p.pricePkr ? <>{formatPkr(p.pricePkr)}<span> / year</span></> : 'Free'}</p>
              <p className="muted">{p.summary}</p>
              <ul className="tick-list">{p.benefits.map((b) => <li key={b}>{b}</li>)}</ul>
              <button type="button" className={cx('btn w-100', disabled ? 'btn-ghost' : 'btn-primary')} disabled={disabled || Boolean(tearing)} onClick={() => choose(p)}>{label}</button>
            </article>
          );
        })}
      </div>

      <section className="section-tight" aria-labelledby="compare-plans">
        <h2 id="compare-plans" className="h-section">Benefits line by line</h2>
        <div className="table-scroll">
          <table className="compare-table compare-table--plans">
            <thead><tr><th scope="col"><span className="visually-hidden">Benefit</span></th>{MEMBERSHIP_PLANS.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead>
            <tbody>{benefitRows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th>{MEMBERSHIP_PLANS.map((p) => <td key={p.id} data-label={p.name}>{r.get(p)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="section-tight" aria-labelledby="discount-maths">
        <h2 id="discount-maths" className="h-section">How member savings would work</h2>
        <p className="page-lead">Savings apply only to packages explicitly marked eligible, using: member price = starting rate − (starting rate × saving %), rounded to the nearest rupee. Packages without a sourced price are never discounted. These savings are part of our proposed programme and are not offered by the operators.</p>
        <div className="table-scroll">
          <table className="compare-table">
            <thead><tr><th scope="col">Package</th><th scope="col">Starting rate</th><th scope="col">Explorer Plus (5%)</th><th scope="col">Trailblazer (10%)</th></tr></thead>
            <tbody>
              {eligible.map((pkg) => {
                const plus = memberPrice(pkg, 'plus');
                const tb = memberPrice(pkg, 'trailblazer');
                return (
                  <tr key={pkg.id}>
                    <th scope="row">{pkg.title}<span className="muted small d-block">{pkg.operatorName} · <a href={pkg.sourceUrl} target="_blank" rel="noopener noreferrer">source</a></span></th>
                    <td data-label="Starting rate">{formatPkr(pkg.pricePkr)}</td>
                    <td data-label="Explorer Plus">{plus ? `${formatPkr(plus.price)} (−${formatPkr(plus.discount)})` : 'Not eligible'}</td>
                    <td data-label="Trailblazer">{tb ? `${formatPkr(tb.price)} (−${formatPkr(tb.discount)})` : 'Not eligible'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={Boolean(choosing)} onClose={() => { setChoosing(null); setStarting(false); }} title={`Upgrade to ${choosing?.name || ''}`}>
        {choosing && (!profile.signedIn ? (
          <div>
            <p>Membership is attached to a profile. Create a free profile on this device first — it takes a few seconds.</p>
            <div className="d-flex gap-2 flex-wrap">
              <Link to="/account?mode=register&next=membership" className="btn btn-primary" onClick={() => setChoosing(null)}>Create a profile</Link>
              <Link to="/account?next=membership" className="btn btn-ghost" onClick={() => setChoosing(null)}>Sign in</Link>
            </div>
          </div>
        ) : (
          <div>
            <dl className="detail-list">
              <div><dt>Plan</dt><dd>{choosing.name}</dd></div>
              <div><dt>Price</dt><dd>{formatPkr(choosing.pricePkr)} per year, one-time — not a recurring charge</dd></div>
              <div><dt>Includes</dt><dd>{choosing.benefits.join('; ')}</dd></div>
            </dl>
            <p className="muted small">You’ll be sent to our payment provider to complete a real payment. Explore Pakistan never collects or stores your card or wallet details directly, and your membership activates only once the payment provider confirms the payment succeeded — never before.</p>
            {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
            <div className="d-flex gap-2 justify-content-end">
              <button type="button" className="btn btn-ghost" onClick={() => setChoosing(null)} disabled={starting}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={startCheckout} disabled={starting} data-autofocus>{starting ? 'Starting checkout…' : `Pay ${formatPkr(choosing.pricePkr)}`}</button>
            </div>
          </div>
        ))}
      </Modal>
    </div>
  );
}

// Help & Information Views

function AboutPage() {
  useDocumentTitle('About and responsible travel');
  const notes = [
    { icon: Users, title: 'Respect local customs', body: 'Dress modestly, especially in rural areas and religious sites. Ask before photographing people, and accept a no.' },
    { icon: Trash2, title: 'Carry your rubbish out', body: 'Mountain valleys have little waste collection. Take everything back to town with you.' },
    { icon: Leaf, title: 'Give wildlife space', body: 'Never feed animals or approach them for photos. Keep noise down in parks and meadows.' },
    { icon: Landmark, title: 'Protect heritage', body: 'Don’t climb on ancient walls, touch carvings or take “souvenirs” from sites like Mohenjo-daro or Makli.' },
    { icon: Footprints, title: 'Travel safely', body: 'Check road and weather conditions locally, carry ID, and use experienced drivers on jeep tracks.' },
    { icon: Coins, title: 'Spend locally', body: 'Choose local guides, guesthouses and makers, so tourism income stays in the valleys you visit.' },
  ];
  return (
    <div className="page">
      <header className="page-head page-head--plain container-narrow">
        <Eyebrow urdu="ہمارے بارے میں">About</Eyebrow>
        <h1>A travel guide that shows its sources</h1>
        <p className="page-lead">Explore Pakistan helps you find places, understand when to go and what to expect, and plan a trip you can actually take. We curate destinations across every province and territory, write our own guides, and link every tour price to the operator’s own page with the date we checked it.</p>
        <p>We don’t sell tours, invent ratings, or claim live conditions we can’t see. When something changes quickly — prices, roads, weather — we say so and point you to the people who know.</p>
      </header>
      <section className="section section--stone" aria-labelledby="resp-h">
        <div className="container-wide">
          <SectionHeading id="resp-h" eyebrow="Responsible travel" title="Leave places better than you found them" />
          <div className="resp-grid phase14-support">{notes.map((n) => <div key={n.title} className="resp-card"><n.icon size={22} aria-hidden="true" /><h3>{n.title}</h3><p>{n.body}</p></div>)}</div>
        </div>
      </section>
      <section className="section container-narrow" aria-labelledby="links-h">
        <h2 id="links-h" className="h-section">Useful resources</h2>
        <ul className="plain-list">
          <li><ExternalA href="https://whc.unesco.org/en/statesparties/pk">UNESCO World Heritage sites in Pakistan</ExternalA></li>
          <li><ExternalA href="https://visa.nadra.gov.pk/">Pakistan online visa system (NADRA)</ExternalA></li>
          <li><ExternalA href="https://commons.wikimedia.org/wiki/Category:Pakistan">Wikimedia Commons — photography of Pakistan</ExternalA></li>
        </ul>
      </section>
    </div>
  );
}

function FaqPage() {
  useDocumentTitle('FAQ');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(FAQ_ITEMS[0].id);
  const list = FAQ_ITEMS.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page container-narrow">
      <header className="page-head page-head--plain">
        <Eyebrow urdu="سوال و جواب">Help</Eyebrow>
        <h1>Frequently asked questions</h1>
        <div className="autocomplete mt-3"><Search size={18} aria-hidden="true" /><label htmlFor="faq-q" className="visually-hidden">Search questions</label><input id="faq-q" type="search" className="form-control" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions" /></div>
      </header>
      {list.length === 0 ? (
        <EmptyState icon={HelpCircle} title="No questions match" actions={<Link to="/contact" className="btn btn-primary">Ask us instead</Link>}>Try a different word, or send us your question.</EmptyState>
      ) : (
        <div className="accordion-list phase14-support">
          {list.map((f) => {
            const isOpen = open === f.id || Boolean(q);
            return (
              <div key={f.id} className={cx('acc', isOpen && 'is-open')}>
                <h2 className="acc__h">
                  <button type="button" aria-expanded={isOpen} aria-controls={`faq-${f.id}`} id={`faq-btn-${f.id}`} onClick={() => setOpen(open === f.id ? null : f.id)}>
                    {f.q}<ChevronDown size={18} aria-hidden="true" />
                  </button>
                </h2>
                <div id={`faq-${f.id}`} role="region" aria-labelledby={`faq-btn-${f.id}`} hidden={!isOpen} className="acc__body"><p>{f.a}</p></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function WhatsAppMark({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M20.52 3.48A11.88 11.88 0 0 0 12.09 0C5.53 0 .19 5.34.19 11.9c0 2.1.55 4.17 1.6 5.99L.1 24l6.28-1.65a11.9 11.9 0 0 0 5.7 1.45h.01c6.56 0 11.9-5.34 11.9-11.9a11.83 11.83 0 0 0-3.47-8.42ZM12.09 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.73.98.99-3.64-.24-.37a9.87 9.87 0 0 1-1.52-5.28c0-5.48 4.46-9.94 9.95-9.94 2.66 0 5.16 1.04 7.04 2.92a9.88 9.88 0 0 1 2.91 7.03c0 5.49-4.46 9.95-9.94 9.95Z" />
      <path d="M17.53 14.37c-.3-.15-1.77-.87-2.05-.97-.28-.1-.48-.15-.68.15-.2.3-.78.97-.96 1.17-.18.2-.35.22-.65.07-.3-.15-1.28-.47-2.44-1.5-.9-.8-1.51-1.78-1.69-2.08-.18-.3-.02-.46.13-.61.14-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.68-1.64-.93-2.24-.24-.58-.49-.5-.68-.51h-.58c-.2 0-.53.07-.81.38s-1.06 1.04-1.06 2.54 1.08 2.94 1.23 3.14c.15.2 2.13 3.25 5.16 4.56.72.31 1.28.5 1.72.64.72.23 1.38.2 1.9.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.18-1.42-.08-.13-.28-.2-.58-.35Z" />
    </svg>
  );
}

function ContactPage() {
  useDocumentTitle('Contact');
  const { profile, notify } = useApp();
  const [form, setForm] = useState({ name: profile.signedIn ? profile.name : '', email: profile.signedIn ? profile.email : '', subject: '', message: '' });
  const [errors, setErrors] = useState({});
  const [ready, setReady] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e) => {
    e.preventDefault();
    const err = {};
    if (form.name.trim().length < 2) err.name = 'Enter your name.';
    if (!EMAIL_RE.test(form.email.trim())) err.email = 'Enter a valid email address, like name@example.com.';
    if (!form.subject) err.subject = 'Choose a topic.';
    if (form.message.trim().length < 15) err.message = 'Write at least 15 characters so we understand your question.';
    setErrors(err);
    if (Object.keys(err).length) {
      const first = Object.keys(err)[0];
      document.getElementById(`contact-${first}`)?.focus();
      return;
    }
    setReady(true);
  };
  const body = `${form.message.trim()}\n\nTopic: ${form.subject}\n\nName: ${form.name.trim()}\nEmail: ${form.email.trim()}`;
  const emailSubject = `Explore Pakistan: ${form.subject}`;
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(body)}`;
  const whatsappText = `Hello Explore Pakistan,\n\nTopic: ${form.subject}\n\n${form.message.trim()}\n\nName: ${form.name.trim()}\nEmail: ${form.email.trim()}`;
  const whatsappHref = `https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent(whatsappText)}`;
  const directWhatsAppHref = `https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hello Explore Pakistan, I have a question about the website.')}`;
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(body);
      notify('Message copied');
    } catch {
      notify('Copy didn’t work — you can select the message text and copy it manually.', { tone: 'warn' });
    }
  };
  return (
    <div className="page container-narrow contact-page phase14-support">
      <header className="page-head page-head--plain contact-page__head">
        <Eyebrow urdu="رابطہ">Contact</Eyebrow>
        <h1>Let’s talk about your next journey</h1>
        <p className="page-lead">Questions, corrections or feedback are welcome. Reach us directly, or leave a message and choose whether to continue by WhatsApp or email.</p>
      </header>

      <section className="contact-methods" aria-label="Direct contact options">
        <a className="contact-method contact-method--whatsapp" href={directWhatsAppHref} target="_blank" rel="noopener noreferrer">
          <span className="contact-method__icon"><WhatsAppMark size={23} /></span>
          <span className="contact-method__copy"><strong>Chat on WhatsApp</strong><span>{CONTACT_WHATSAPP_DISPLAY}</span><small>Usually the quickest way to reach us</small></span>
          <ArrowRight size={18} aria-hidden="true" className="contact-method__arrow" />
        </a>
        <a className="contact-method contact-method--email" href={`mailto:${CONTACT_EMAIL}`}>
          <span className="contact-method__icon"><Mail size={22} aria-hidden="true" /></span>
          <span className="contact-method__copy"><strong>Email us</strong><span>{CONTACT_EMAIL.split('@')[0]}@<wbr />{CONTACT_EMAIL.split('@').slice(1).join('@')}</span><small>For questions, suggestions and corrections</small></span>
          <ArrowRight size={18} aria-hidden="true" className="contact-method__arrow" />
        </a>
      </section>

      <div className="contact-form-intro">
        <h2 className="h-sub">Send a message</h2>
        <p className="muted">For tour bookings and exact package prices, please contact the operator linked on each package.</p>
      </div>

      {ready ? (
        <div className="panel contact-ready" role="status" aria-live="polite">
          <CheckCircle2 size={32} className="text-success-soft" aria-hidden="true" />
          <h2 className="h-sub mt-2">Thanks, {form.name.trim()} — your message is ready</h2>
          <p>Choose WhatsApp or email to open a prepared message. Nothing is sent until you review and send it in that app.</p>
          <div className="contact-actions">
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp"><WhatsAppMark size={17} /> Send with WhatsApp</a>
            <a href={mailto} className="btn btn-primary"><Mail size={16} aria-hidden="true" /> Open email app</a>
            <button type="button" className="btn btn-ghost" onClick={copyMessage}><Copy size={16} aria-hidden="true" /> Copy message</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setReady(false); setErrors({}); setForm((f) => ({ ...f, subject: '', message: '' })); }}>Write another</button>
          </div>
        </div>
      ) : (
        <form className="panel contact-form" onSubmit={submit} noValidate>
          <div className="row g-3">
            <div className="col-md-6"><Field id="contact-name" label="Name" error={errors.name}><input id="contact-name" name="name" className="form-control" value={form.name} onChange={set('name')} autoComplete="name" required /></Field></div>
            <div className="col-md-6"><Field id="contact-email" label="Email" error={errors.email}><input id="contact-email" name="email" type="email" className="form-control" value={form.email} onChange={set('email')} autoComplete="email" required /></Field></div>
            <div className="col-12"><Field id="contact-subject" label="Topic" error={errors.subject}><select id="contact-subject" name="subject" className="form-select" value={form.subject} onChange={set('subject')} required><option value="">Choose a topic</option><option>Destination information</option><option>Price or source correction</option><option>Membership</option><option>Website feedback</option><option>Something else</option></select></Field></div>
            <div className="col-12"><Field id="contact-message" label="Message" error={errors.message}><textarea id="contact-message" name="message" className="form-control" rows={6} value={form.message} onChange={set('message')} maxLength={2000} placeholder="Tell us how we can help…" required /></Field><div className="contact-form__meta"><span>At least 15 characters</span><span>{form.message.length}/2000</span></div></div>
          </div>
          <div className="contact-form__bottom">
            <button type="submit" className="btn btn-primary"><Send size={16} aria-hidden="true" /> Continue to send</button>
            <span className="note"><Lock size={14} aria-hidden="true" /> Your message opens in the email or WhatsApp app you choose.</span>
          </div>
        </form>
      )}
    </div>
  );
}

function CreditsPage() {
  useDocumentTitle('Photo credits');
  const items = allCreditedMedia();
  const groups = items.reduce((acc, it) => { (acc[it.place] ||= []).push(it.img); return acc; }, {});
  return (
    <div className="page container-wide">
      <header className="page-head page-head--plain">
        <Eyebrow urdu="تصاویر">Credits</Eyebrow>
        <h1>Photo credits</h1>
        <p className="page-lead">Our photographs are reused under the licences their creators chose. Each entry links to the original file page and licence. Digital illustrations and artworks are creative representations of Pakistan's diverse regions.</p>
      </header>
      {items.length === 0 ? (
        <EmptyState icon={Camera} title="No photo credits to show">The photo library hasn’t been added to this build yet.</EmptyState>
      ) : Object.entries(groups).map(([place, imgs]) => (
        <section key={place} className="credits-group phase14-support" aria-labelledby={`cr-${place}`}>
          <h2 id={`cr-${place}`} className="h-sub">{place}</h2>
          <ul className="credits-list">
            {imgs.map((img) => (
              <li key={img.id}>
                <MediaImage image={img} className="credits-list__img" sizes="(max-width: 575px) 45vw, 240px" />
                <div className="credits-list__label">
                  <strong>{img.title}</strong>
                  <MediaCredit image={img} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="credits-group phase14-support" aria-labelledby="cr-map-data">
        <h2 id="cr-map-data" className="h-sub">The Indus line map</h2>
        <p>The homepage’s 3D ride is drawn from real elevation and land cover, illustrated in our own colours. Landmark models are simplified studies, not survey models.</p>
        <ul className="plain-list">
          <li>Elevation: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">Terrain Tiles</a> (Mapzen, AWS Open Data), including SRTM (NASA/USGS), GMTED2010 (USGS) and ETOPO1 (NOAA).</li>
          <li>Land cover: illustrated from <a href="https://s2maps.eu" target="_blank" rel="noopener noreferrer">Sentinel-2 cloudless 2016 by EOX IT Services GmbH</a>, licensed <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>; contains modified Copernicus Sentinel data 2016.</li>
          <li>Hunza detail terrain: Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA.</li>
        </ul>
      </section>
    </div>
  );
}

// Public on purpose: Google's consent screen and anyone deciding whether to sign up must be able to read it.
const PRIVACY_UPDATED = '2026-12-26';
function PrivacyPage() {
  useDocumentTitle('Privacy policy');
  return (
    <div className="page container-narrow privacy">
      <header className="page-head page-head--plain">
        <Eyebrow urdu="رازداری">Privacy</Eyebrow>
        <h1>Privacy policy</h1>
        <p className="page-lead">What Explore Pakistan collects, why we need it, who processes it for us, and how to have it removed. Last updated {formatDate(PRIVACY_UPDATED)}.</p>
      </header>
      <section aria-labelledby="pv-collect">
        <h2 id="pv-collect" className="h-sub">What we collect</h2>
        <ul className="plain-list">
          <li><strong>Your account.</strong> Your name, email address and a one-way hash of your password (never the password itself). Optional profile details you choose to add: phone, home city, interests and travel pace.</li>
          <li><strong>Google sign-in.</strong> If you continue with Google we receive only your name, your email address and Google’s account ID for you. We do not get your contacts, files, calendar or any other Google data.</li>
          <li><strong>What you create.</strong> Trips, saved places, reviews, booking inquiries (dates, number of travellers, phone and how you’d like to be contacted) and supplier enquiries.</li>
          <li><strong>Membership payments.</strong> Checkout happens on Safepay’s own page. We never see or store card details; we keep the plan, amount, status and Safepay’s reference. Payments currently run in Safepay’s test (sandbox) mode.</li>
          <li><strong>Concierge chats.</strong> What you type to the AI concierge is sent to our AI provider to write the reply. We do not save the conversation.</li>
        </ul>
      </section>
      <section aria-labelledby="pv-cookies">
        <h2 id="pv-cookies" className="h-sub">Cookies and this device</h2>
        <p>We set one session cookie to keep you signed in and one security cookie that protects forms from forgery. Preferences, guest trips, passport stamps and packing lists are kept in your browser’s own storage. We use no advertising, analytics or tracking cookies.</p>
      </section>
      <section aria-labelledby="pv-use">
        <h2 id="pv-use" className="h-sub">How we use it</h2>
        <p>To run your account, save your plans, answer your inquiries and send account emails: email verification, password resets and updates on an inquiry you made. We do not sell your data, share it for advertising, or send marketing email.</p>
      </section>
      <section aria-labelledby="pv-processors">
        <h2 id="pv-processors" className="h-sub">Who processes it for us</h2>
        <ul className="plain-list">
          <li>MongoDB (hosted database), Render (our API server) and Vercel (this website).</li>
          <li>Resend, which delivers our account emails.</li>
          <li>Google, for sign-in and the map page.</li>
          <li>Groq, which generates concierge replies.</li>
          <li>Cloudinary, which hosts destination photos.</li>
          <li>Safepay, which handles membership checkout.</li>
        </ul>
      </section>
      <section aria-labelledby="pv-google">
        <h2 id="pv-google" className="h-sub">Google user data</h2>
        <p>Explore Pakistan’s use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. Your Google name and email are used only to create and sign in to your Explore Pakistan account.</p>
      </section>
      <section aria-labelledby="pv-keep">
        <h2 id="pv-keep" className="h-sub">How long we keep it, and your choices</h2>
        <p>Your account data stays while your account exists. Email verification links expire after 24 hours and password reset links after one hour. You can edit your profile on the Account page at any time. To have your account and everything in it deleted, ask through the Contact page and we will remove it.</p>
      </section>
      <section aria-labelledby="pv-security">
        <h2 id="pv-security" className="h-sub">Security</h2>
        <p>Passwords are hashed with Argon2id, every connection uses HTTPS, forms are protected against cross-site request forgery, and sign-in attempts are rate limited.</p>
      </section>
      <section aria-labelledby="pv-children">
        <h2 id="pv-children" className="h-sub">Children</h2>
        <p>Explore Pakistan is not directed at children under 13, and we do not knowingly collect their data.</p>
      </section>
      <section aria-labelledby="pv-changes">
        <h2 id="pv-changes" className="h-sub">Changes</h2>
        <p>If this policy changes we will update the date at the top of this page.</p>
      </section>
    </div>
  );
}

const PHASE14_INQUIRY_INACTIVE = ['declined', 'cancelled'];
const PHASE14_ENQUIRY_INACTIVE = ['closed', 'cancelled'];

// Date-only values are formatted in UTC so a requested day never shifts with the viewer's time zone.
function phase14DateOnly(value) {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
}

function phase14StatusNote(isInquiry, status) {
  if (status === 'cancelled') return isInquiry ? 'This inquiry was cancelled. Nothing is active or held for you.' : 'This enquiry was cancelled. Nothing is active or held for you.';
  if (status === 'declined') return 'The operator declined this inquiry. Nothing is active or held for you.';
  if (status === 'closed') return 'This enquiry is closed. Nothing is active or held for you.';
  if (status === 'confirmed') return 'The operator has marked this inquiry as confirmed. Follow their instructions for next steps.';
  if (status === 'awaiting_customer') return 'The operator is waiting for your reply.';
  return isInquiry ? 'Your inquiry is still being handled. Nothing has been confirmed yet.' : 'Your enquiry is still being handled. Nothing has been confirmed yet.';
}

// Direct, owner-checked summary for one travel inquiry or supplier enquiry.
export function Phase14SummaryPage({ kind }) {
  const { id } = useParams();
  const { profile, authStatus } = useApp();
  return <Phase14OwnerSummary key={JSON.stringify([profile.signedIn, profile.ownerKey, kind, id])} kind={kind} id={id} profile={profile} authStatus={authStatus} />;
}
function Phase14OwnerSummary({ kind, id, profile, authStatus }) {
  const isInquiry = kind === 'inquiry';
  useDocumentTitle(isInquiry ? 'Travel inquiry summary' : 'Supplier enquiry summary');
  const [state, setState] = useState({ phase: 'loading', data: null });
  useEffect(() => {
    if (!profile.signedIn) return undefined;
    let active = true;
    setState({ phase: 'loading', data: null });
    Promise.resolve()
      .then(() => (isInquiry ? bookingRequestsApi.getMyBookingRequest(id) : supplierEnquiriesApi.getMySupplierEnquiry(id)))
      .then((data) => { if (active) setState(data && typeof data === 'object' ? { phase: 'ready', data } : { phase: 'missing', data: null }); })
      .catch(() => { if (active) setState({ phase: 'missing', data: null }); });
    return () => { active = false; };
  }, [id, isInquiry, profile.signedIn]);

  if (authStatus === 'loading' || (profile.signedIn && state.phase === 'loading')) {
    return <div className='page container-narrow phase14-summary'><EmptyState level={1} icon={Loader2} title='Loading summary…' /></div>;
  }
  if (!profile.signedIn) {
    return (
      <div className='page container-narrow phase14-summary'>
        <EmptyState level={1} icon={Lock} title='Sign in to view this summary' actions={<Link to={`/account?next=${encodeURIComponent(`account/${isInquiry ? 'inquiries' : 'enquiries'}/${id}`)}`} className='btn btn-primary'>Sign in</Link>}>
          Summaries are only shown to the account that sent them.
        </EmptyState>
      </div>
    );
  }
  if (state.phase !== 'ready') {
    return (
      <div className='page container-narrow phase14-summary'>
        <EmptyState level={1} icon={AlertCircle} title='We could not find that summary' actions={<Link to='/account' className='btn btn-primary'>Back to your account</Link>}>
          Check the link, or open your account to see what you have sent.
        </EmptyState>
      </div>
    );
  }

  const d = state.data;
  const snap = (isInquiry ? d.packageSnapshot : d.supplierSnapshot) || {};
  const labels = isInquiry ? BOOKING_STATUS_LABELS : SUPPLIER_ENQUIRY_STATUS_LABELS;
  const inactive = (isInquiry ? PHASE14_INQUIRY_INACTIVE : PHASE14_ENQUIRY_INACTIVE).includes(d.status);
  const history = Array.isArray(d.statusHistory) ? d.statusHistory : [];
  const latest = history[history.length - 1];
  const asOf = phase14DateOnly((latest && latest.createdAt) || d.updatedAt || d.createdAt);
  const start = phase14DateOnly(d.startDate);
  const end = phase14DateOnly(d.endDate);
  const dates = start && end ? `${start} to ${end}${d.flexibleDates ? ' (flexible)' : ''}` : '';
  const price = Number.isFinite(snap.priceAmount) ? `${formatPkr(snap.priceAmount)}${PRICE_BASIS_LABEL[snap.priceBasis] ? ` (${PRICE_BASIS_LABEL[snap.priceBasis]})` : ''}` : '';
  const rows = (isInquiry ? [
    ['Reference', typeof d.requestNumber === 'string' ? d.requestNumber : ''],
    ['Operator', typeof snap.operatorName === 'string' ? snap.operatorName : ''],
    ['Requested dates', dates],
    ['Travelers', Number.isFinite(d.travelerCount) ? String(d.travelerCount) : ''],
    ['Submitted', phase14DateOnly(d.createdAt)],
    ['Indicative price', price],
  ] : [
    ['Reference', typeof d.enquiryNumber === 'string' ? d.enquiryNumber : ''],
    ['Supplier type', PARTNER_BUSINESS_TYPE_LABEL[snap.businessType] || ''],
    ['Requested dates', dates],
    ['Travelers', Number.isFinite(d.travelerCount) ? String(d.travelerCount) : ''],
    ['Submitted', phase14DateOnly(d.createdAt)],
    ['What you asked for', typeof d.serviceRequirements === 'string' ? d.serviceRequirements : ''],
  ]).filter((r) => r[1]);
  const title = (isInquiry ? snap.title : snap.canonicalName) || (isInquiry ? 'Travel inquiry' : 'Supplier enquiry');

  return (
    <div className='page container-narrow phase14-summary'>
      <article className='phase14-summary__sheet' aria-labelledby='phase14-summary-title' data-state={inactive ? 'inactive' : 'open'}>
        <Eyebrow>{isInquiry ? 'Travel inquiry summary' : 'Supplier enquiry summary'}</Eyebrow>
        <h1 id='phase14-summary-title'>{title}</h1>
        <p className='phase14-summary__status'><strong>{labels[d.status] || 'Status unavailable'}</strong>{asOf ? <span> as of {asOf}</span> : null}</p>
        <p className='phase14-summary__note'>{phase14StatusNote(isInquiry, d.status)}</p>
        <p className='phase14-summary__notice'><InkText>{`This page is not a reservation, payment, ticket or voucher.${isInquiry ? ' The listed price is indicative and subject to the operator’s confirmation.' : ' Explore Pakistan does not take bookings or payments on a supplier’s behalf.'}`}</InkText></p>
        <dl className='detail-list'>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className='phase14-summary__actions no-print'>
          <button type='button' className='btn btn-primary' onClick={() => window.print()}><Printer size={16} aria-hidden='true' /> Print summary</button>
          <PdfDownloadButton kind={kind} id={id} reference={(isInquiry ? d.requestNumber : d.enquiryNumber) || ''} className='btn btn-ghost' />
          <Link to='/account' className='btn btn-ghost'>Back to your account</Link>
        </div>
      </article>
    </div>
  );
}

function DocumentCentrePage() {
  const { profile, authStatus } = useApp();
  return <DocumentCentre profile={profile} authStatus={authStatus} />;
}

// Split-flap lettering, like a station's departures board
const FLAP_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function FlapText({ text, delay = 0, run = 0, className }) {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const target = text.toUpperCase();
  const still = reduce || import.meta.env.MODE === 'test';
  const [shown, setShown] = useState(still ? target : target.replace(/\S/g, ' '));
  useEffect(() => {
    if (still) { setShown(target); return undefined; }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now) => {
      const t = now - start;
      let done = true;
      const out = [...target].map((ch, i) => {
        if (ch === ' ' || !/[A-Z0-9]/.test(ch)) return t >= i * 24 ? ch : ' ';
        const land = 160 + i * 24;
        if (t >= land) return ch;
        done = false;
        return t < 0 ? ' ' : FLAP_GLYPHS[(Math.floor(t / 40) + i * 7) % FLAP_GLYPHS.length];
      }).join('');
      setShown(out);
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, delay, run, still]);
  // Cells are grouped by word, so a narrow board wraps between words, never inside one.
  const words = [];
  let at = 0;
  target.split(' ').forEach((w) => { words.push([at, w.length]); at += w.length + 1; });
  return (
    <span className={cx('flap', className)}>
      <span className="visually-hidden">{text}</span>
      <span className="flap__cells" aria-hidden="true">
        {words.map(([from, len]) => (
          <span key={from} className="flap__word">{[...shown.slice(from, from + len)].map((c, i) => <span key={i} className={cx('flap__cell', c === ' ' && 'is-blank')}>{c}</span>)}</span>
        ))}
      </span>
    </span>
  );
}

// The departures board offered in place of a missing page: the service asked for is cancelled
const DEPARTURES = [
  { to: '/', name: 'The Indus line', platform: '1', status: 'Boarding' },
  { to: '/explore', name: 'All destinations', platform: '2', status: 'On time' },
  { to: '/map', name: 'The map', platform: '3', status: 'On time' },
  { to: '/plan', name: 'Trip planner', platform: '4', status: 'On time' },
  { to: '/concierge', name: 'Travel concierge', platform: '5', status: 'On time' },
];
function NotFoundPage() {
  useDocumentTitle('Page not found');
  const [clock] = useState(() => new Date());
  const at = (mins) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(clock.getTime() + mins * 60000));
  const [replay, setReplay] = useState({});
  const riffle = (i) => setReplay((r) => ({ ...r, [i]: (r[i] || 0) + 1 }));
  return (
    <div className="page container-wide">
      <section className="trail-lost" aria-labelledby="trail-lost-title">
        <div className="trail-lost__copy">
          <p className="trail-lost__code">Error 404</p>
          <h1 id="trail-lost-title" className="trail-lost__title">This trail doesn’t lead anywhere</h1>
          <p className="trail-lost__text">The page may have moved, or the link was mistyped. Every other service is running: pick a departure.</p>
          <Link to="/" className="btn btn-board trail-lost__home">Back to the Indus line <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
        <div className="departures">
          <div className="departures__head">
            <span className="departures__urdu" lang="ur" dir="rtl" aria-hidden="true">روانگی</span>
            <p className="departures__title">Departures</p>
            <time className="departures__clock" dateTime={clock.toISOString()}>{at(0)}</time>
          </div>
          <div className="departures__cols" aria-hidden="true"><span>Time</span><span>Destination</span><span>Plat.</span><span>Status</span></div>
          <ol className="departures__rows">
            <li className="departures__row is-cancelled">
              <span className="departures__time">{at(0)}</span>
              <FlapText className="departures__name" text="Platform 404" />
              <span className="departures__plat">404</span>
              <span className="departures__status">Cancelled</span>
            </li>
            {DEPARTURES.map((d, i) => (
              <li key={d.to}>
                <Link to={d.to} className="departures__row" onMouseEnter={() => riffle(i)} onFocus={() => riffle(i)}>
                  <span className="departures__time">{at(4 + i * 5)}</span>
                  <FlapText className="departures__name" text={d.name} delay={120 + i * 110} run={replay[i] || 0} />
                  <span className="departures__plat"><span className="visually-hidden">Platform </span>{d.platform}</span>
                  <span className="departures__status">{d.status}<ArrowRight size={15} aria-hidden="true" /></span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

// Routes & Application Entry

// Error boundary
class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('[Explore Pakistan] view error', error, info); }
  render() {
    if (this.state.error) {
      return (
        <div className="page container-narrow">
          <EmptyState level={1} icon={AlertCircle} title="Something went wrong on this page" actions={<><button type="button" className="btn btn-primary" onClick={() => { this.setState({ error: null }); window.location.assign('/'); }}>Go home</button><button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>Reload</button></>}>
            Guest trips and saved places are stored in this browser. Signed-in trips and saved places are stored in your account.
          </EmptyState>
        </div>
      );
    }
    return this.props.children;
  }
}

// The wait for the first catalogue: the station board, the train running on its line, and the page's cards taking shape.
function PageWait({ level = 1 }) {
  const Heading = `h${level}`;
  return (
    <div className={cx('page-wait', level === 1 && 'page-wait--page container-wide')} aria-busy="true">
      <div className="page-wait__board">
        <span className="page-wait__urdu" lang="ur" dir="rtl" aria-hidden="true">گاڑی آ رہی ہے</span>
        <Heading className="page-wait__title">Loading the travel catalogue…</Heading>
        <p>This usually takes a moment. Live tour rates are loading.</p>
        <span className="page-wait__line" aria-hidden="true">{INDUS_LINE.map((s) => <b key={s.id} />)}<i /></span>
      </div>
      {level === 1 && <div className="page-wait__cards" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} style={{ '--i': i }}><b /><b /><b /></span>)}</div>}
      <p className="visually-hidden" role="status">Loading live catalogue.</p>
    </div>
  );
}

function RoutedErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>;
}

// Static home hero may render immediately; every catalogue-backed or account-sensitive surface still waits for both live
const CATALOGUE_FRESH_MS = 5 * 60 * 1000;
function AppDataGate({ children }) {
  const { pathname } = useLocation();
  const { authStatus } = useApp();
  const [attempt, setAttempt] = useState(0);
  // One catalogue serves the whole visit, so turning a page never waits on it: it is fetched again, quietly, only when a
  // page is opened after it has aged, and the page in view takes the new rates as they land.
  const [catalogue, setCatalogue] = useState({ status: 'loading', at: 0 });
  const loadedAt = useRef(0);
  const { status } = catalogue;
  useEffect(() => {
    if (loadedAt.current && Date.now() - loadedAt.current < CATALOGUE_FRESH_MS) return undefined;
    const controller = new AbortController();
    if (!loadedAt.current) setCatalogue({ status: 'loading', at: 0 });
    const settle = (next) => {
      if (controller.signal.aborted) return;
      if (next === 'ready') loadedAt.current = Date.now();
      else if (loadedAt.current) return; // a refresh that fails leaves the catalogue already on the page
      setCatalogue({ status: next, at: loadedAt.current });
    };
    const timeout = window.setTimeout(() => { settle('error'); controller.abort(); }, 15000);
    hydrateAppData({ signal: controller.signal })
      .then(() => settle('ready'))
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('[Explore Pakistan] failed to load live catalogue', err);
        settle('error');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [pathname, attempt]);

  const ready = status === 'ready' && authStatus === 'ready';
  const chromeReady = ready;
  // Preserve persistent main focus when an explicitly clicked retry button is removed.
  const retry = () => { document.getElementById('main')?.focus({ preventScroll: true }); setAttempt((n) => n + 1); };
  const pending = (level = 1) => status === 'error' ? (
    <div className="page container-narrow" role="alert">
      <EmptyState level={level} icon={AlertCircle} title="Couldn’t load the travel catalogue" actions={<button type="button" className="btn btn-primary" onClick={retry}>Try again</button>}>
        Check your connection and try again. Live tour rates are unavailable until the catalogue loads.
      </EmptyState>
    </div>
  ) : (
    <PageWait level={level} />
  );
  return children({ ready, chromeReady, pending });
}
// Splits the public site from the admin area by URL, without changing any of the existing public <Route> elements below.
function AppShell() {
  const { pathname } = useLocation();
  const { profile, authStatus, signOut } = useApp();
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <><RouteMeta pathname={pathname} /><RoutedErrorBoundary><Suspense fallback={<main role="status" aria-live="polite" className="page container-narrow">Loading administration…</main>}><AdminApp profile={profile} onSignOut={signOut} /></Suspense></RoutedErrorBoundary></>;
  }
  // Everything sits behind sign-in, except the links in verification and reset emails and the credits.
  const open = !authGateOn() || GATE_OPEN_PATHS.includes(pathname);
  // A visitor this browser never saw signed in gets the front page at once, its splash covering the check (a slow or
  // sleeping server no longer holds the ride back); anyone else waits on the ticket check, so never sees the gate flash.
  const newcomer = pathname === '/' && storage.read(SESSION_HINT_KEY, false) !== true;
  if (!open && authStatus === 'loading' && !newcomer) return <TicketCheck />;
  if (!open && !profile.signedIn) return <Landing />;
  return (
    <AppDataGate>{({ ready, chromeReady, pending }) => (
      <><RouteMeta pathname={pathname} ready={ready} />
      <SplashScreen waitForRide={pathname === '/ride' || !authGateOn()} />
      <Layout catalogReady={ready} chromeReady={chromeReady}>
        <RoutedErrorBoundary>
          {ready || pathname === '/' || pathname === '/ride' ? <Routes>
            <Route path="/" element={<HomePage catalogReady={ready} chromeReady={chromeReady} pending={pending} />} />
            <Route path="/ride" element={<RidePage catalogReady={ready} chromeReady={chromeReady} />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/destinations/:id" element={<DestinationPage />} />
            <Route path="/packages" element={<PackagesPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/plan" element={<PlannerPage />} />
            <Route path="/plan/:tripId" element={<PlannerPage />} />
            <Route path="/concierge" element={<ConciergePage />} />
            <Route path="/quiz" element={<QuizPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/saved" element={<SavedPage />} />
            <Route path="/stories" element={<StoriesPage />} />
            <Route path="/partners" element={<PartnersPage />} />
            <Route path="/stories/:id" element={<StoryPage />} />
            <Route path="/toolkit" element={<ToolkitPage />} />
            <Route path="/membership" element={<MembershipPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/account/documents" element={<DocumentCentrePage />} />
            <Route path="/account/inquiries/:id" element={<Phase14SummaryPage kind="inquiry" />} />
            <Route path="/account/enquiries/:id" element={<Phase14SummaryPage kind="enquiry" />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/credits" element={<CreditsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes> : pending()}
        </RoutedErrorBoundary>
      </Layout></>
    )}</AppDataGate>
  );
}

// Cinematic one-time entrance, and the ride's preloader: shown for the home page's first mount in a session
const SPLASH_SESSION_KEY = 'ep:splash-shown';
const SPLASH_MIN_MS = 2200;
// With no ride to board (the signed-in concourse), the entrance is a short beat, not a wait.
const SPLASH_BRIEF_MS = 1400;
const SPLASH_MAX_MS = 32000;
const SPLASH_CLOSE_MS = 900;
const SPLASH_WORDS = [['Explore', false], ['Pakistan', true]];
// Contour rings round the ranges (Karakoram, Hindu Kush, Sulaiman, Kirthar), clipped to the border: relief, not a flat outline.
const SPLASH_RELIEF = [[75.6, 35.9, 9, 4.2], [71.9, 36.1, 6, 2.6], [69.6, 30.6, 5, 2.4], [67.4, 27.2, 4, 1.9]].flatMap(([lng, lat, rings, reach], r) => {
  const [cx0, cy0] = atlasXY(lng, lat);
  const unit = reach * ATLAS_S * ATLAS_K;
  return Array.from({ length: rings }, (_, k) => {
    const rad = unit * ((k + 1) / rings);
    const pts = Array.from({ length: 56 }, (__, j) => {
      const t = (j / 56) * Math.PI * 2;
      const wob = 1 + 0.13 * Math.sin(3 * t + r * 1.7 + k * 0.35) + 0.07 * Math.sin(5 * t + r * 2.3 - k * 0.5);
      return `${j ? 'L' : 'M'}${(cx0 + Math.cos(t) * rad * wob * 1.15).toFixed(1)} ${(cy0 + Math.sin(t) * rad * wob * 0.85).toFixed(1)}`;
    });
    return `${pts.join(' ')} Z`;
  });
});

function readSplashSkip(pathname) {
  if ((pathname !== '/' && pathname !== '/ride') || typeof window === 'undefined') return true;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = Boolean(window.navigator?.connection?.saveData);
  let shown = true;
  try { shown = window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1'; } catch { shown = false; }
  return reduce || saveData || shown;
}

// waitForRide: the page under the splash runs the Indus ride, so the splash opens once it has boarded.
function SplashScreen({ waitForRide = true }) {
  const { pathname } = useLocation();
  const [skip] = useState(() => readSplashSkip(pathname));
  const [closing, setClosing] = useState(false);
  const [done, setDone] = useState(skip);
  const [origin, setOrigin] = useState(null);
  const [boarding, setBoarding] = useState(() => window.__epBoarding || 0);
  const hostRef = useRef(null);
  const portalRef = useRef(null);
  const closedRef = useRef(skip);

  // Shared by the natural timer and by a visitor skipping early: measure the aperture's origin once
  const closeNow = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (portalRef.current && hostRef.current) {
      const o = portalRef.current.getBoundingClientRect();
      const host = hostRef.current.getBoundingClientRect();
      setOrigin({
        x: `${(((o.left + o.right) / 2 - host.left) / host.width) * 100}%`,
        y: `${(((o.top + o.bottom) / 2 - host.top) / host.height) * 100}%`,
      });
    }
    setClosing(true);
    window.setTimeout(() => { setDone(true); }, SPLASH_CLOSE_MS);
  }, []);

  useEffect(() => {
    if (skip) return undefined;
    let cancelled = false;
    const start = Date.now();
    const fontsReady = document.fonts?.ready ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    // Open from the "o" in Explore once the fonts are in, the minimum beat has passed and the ride is boarded.
    let fonts = false; let boarded = !waitForRide || (window.__epBoarding || 0) >= 100;
    const tryOpen = () => {
      if (cancelled || !fonts || !boarded) return;
      const remaining = Math.max(0, (waitForRide ? SPLASH_MIN_MS : SPLASH_BRIEF_MS) - (Date.now() - start));
      window.setTimeout(() => { if (!cancelled) closeNow(); }, remaining);
    };
    fontsReady.then(() => { fonts = true; tryOpen(); });
    const onBoarding = (e) => {
      const pct = Number(e.detail) || 0;
      setBoarding((b) => Math.max(b, pct));
      if (pct >= 100 && !boarded) { boarded = true; tryOpen(); }
    };
    window.addEventListener('ep:boarding', onBoarding);
    const cap = window.setTimeout(() => { if (!cancelled) closeNow(); }, SPLASH_MAX_MS);
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') closeNow(); };
    window.addEventListener('keydown', onKey);
    try { window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1'); } catch { /* private mode: it may replay */ }
    return () => { cancelled = true; window.clearTimeout(cap); window.removeEventListener('ep:boarding', onBoarding); window.removeEventListener('keydown', onKey); };
  }, [skip, closeNow, waitForRide]);

  if (done) return null;
  const style = origin ? { '--splash-ox': origin.x, '--splash-oy': origin.y } : undefined;
  // Without a ride the board fills in one sweep over the brief beat.
  const pct = waitForRide ? boarding : 100;
  return (
    <div
      className={cx('splash', closing && 'splash--closing')}
      role="button"
      tabIndex={0}
      aria-label="Skip intro and go to Explore Pakistan"
      onClick={closeNow}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') closeNow(); }}
      ref={hostRef}
      style={style}
    >
      <div className="splash__halo" aria-hidden="true" />
      {/* Pakistan's outline traces itself as the ride boards, its relief developing underneath: crisp vector, no canvas. */}
      <svg className="splash__map" viewBox={`0 0 ${ATLAS_W} ${ATLAS_H}`} aria-hidden="true" style={{ '--draw': Math.max(0.04, pct / 100) }}>
        <defs>
          <clipPath id="splash-land"><path d={ATLAS_BORDER_D} /></clipPath>
          <linearGradient id="splash-fill" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#F2C200" stopOpacity=".12" />
            <stop offset="1" stopColor="#F2C200" stopOpacity=".03" />
          </linearGradient>
        </defs>
        <path className="splash__map-land" d={ATLAS_BORDER_D} fill="url(#splash-fill)" />
        <g className="splash__relief" clipPath="url(#splash-land)">{SPLASH_RELIEF.map((d, i) => <path key={i} d={d} />)}</g>
        <path className="splash__map-glow" d={ATLAS_BORDER_D} pathLength="1" />
        <path className="splash__map-line" d={ATLAS_BORDER_D} pathLength="1" />
      </svg>
      <div className="splash__mark" aria-hidden="true">
        {SPLASH_WORDS.map(([word, em], wi) => (
          <div key={word} className={cx('splash__word', em && 'splash__word--em')}>
            {[...word].map((ch, i) => (
              <motion.span
                key={i}
                ref={wi === 0 && ch === 'o' ? portalRef : undefined}
                initial={{ opacity: 0, y: '.4em' }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: .22 + (wi * word.length + i) * .035, duration: .5, ease: [.2, .75, .25, 1] }}
              >{ch}</motion.span>
            ))}
          </div>
        ))}
      </div>
      <div className="splash__progress" aria-hidden="true">
        <motion.div
          className="splash__progress-fill"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: Math.max(0.04, pct / 100) }}
          transition={{ duration: waitForRide ? 0.45 : 1.1, ease: 'easeOut' }}
        />
      </div>
      <p className="splash__caption" role="status">{pct >= 100 ? 'All aboard' : `Boarding ${pct}%`} <span aria-hidden="true" className="splash__skip-keys">— tap or press Esc to skip</span><span aria-hidden="true" className="splash__skip-touch">— tap to skip</span></p>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <AppProvider>
          <AppShell />
        </AppProvider>
      </MotionConfig>
    </BrowserRouter>
  );
}

// A visitor about to ride (the front page, motion on, not known to be signed in) starts the ride's downloads
// while the session is still being checked, instead of after.
const SESSION_HINT_KEY = 'session:hint';
function warmRide() {
  try {
    const { pathname } = window.location;
    if (pathname !== '/' && pathname !== '/ride') return;
    if (pathname === '/' && authGateOn() && storage.read(SESSION_HINT_KEY, false) === true) return; // the concourse has no ride
    if (!window.matchMedia(RIDE_QUERY).matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.navigator?.connection?.saveData) return;
    import('./components/indusScene.js').then((m) => m.prefetchIndus()).catch(() => {});
  } catch { /* the ride loads at mount as before */ }
}

// Guarded so this module can be imported in tests without changing production behavior — index.html always provides #root.
const rootEl = document.getElementById('root');
// Every visit opens at the top: a long ride page is never restored half-way down on reload or after signing in.
if (rootEl && 'scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
if (rootEl) { warmRide(); createRoot(rootEl).render(<App />); }
