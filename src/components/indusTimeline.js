// Pure scroll timeline for the homepage Indus ride: shared by the 3D scene and the DOM overlay so the
// camera, the station board's height readout and the captions can never disagree.
import { INDUS_LINE } from '../data/stations.js';

export const INTRO = 0.08;
// Share of the intro over which the station board scales out from its O until the window fills the
// screen; the camera's dive from high over the sea onto the first station spans the whole intro.
export const DIVE_OPEN = 0.6;
export const OUTRO = 0.05;
// Each station holds the camera for a long beat: a swoop down from the air, then a slow walk-round at eye level.
// The hops between get about half the scroll: lift-off, the climb through the cloud deck, the crossing above
// it and the descent all need room to breathe.
export const DWELL = 0.05;
const LOW_BONUS = 0.16; // extra travel weight for a hop flown low

const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function km(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function buildTimeline(stops = INDUS_LINE) {
  const n = stops.length;
  const legs = [];
  for (let i = 0; i < n - 1; i += 1) legs.push(Math.sqrt(km(stops[i].coords, stops[i + 1].coords)));
  const legSum = legs.reduce((a, b) => a + b, 0) || 1;
  const travelTotal = 1 - INTRO - OUTRO - DWELL * n;
  const weights = legs.map((l, i) => 0.5 / (n - 1) + (0.5 * l) / legSum + (stops[i].flyLow ? LOW_BONUS : 0));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const segs = [];
  let t = INTRO;
  for (let i = 0; i < n; i += 1) {
    segs.push({ type: 'dwell', index: i, start: t, end: t + DWELL });
    t += DWELL;
    if (i < n - 1) {
      // Half the travel time is shared evenly (every hop gets its cloud crossing), half follows the distance;
      // a hop flown low (down a valley rather than over the cloud) gets extra time to take it in.
      const len = (travelTotal * weights[i]) / weightSum;
      segs.push({ type: 'travel', index: i, start: t, end: t + len });
      t += len;
    }
  }
  segs.push({ type: 'outro', index: n - 1, start: t, end: 1 });
  return segs;
}

export function sampleTimeline(segs, stops, progress) {
  const p = clamp01(progress);
  const last = stops.length - 1;
  if (p < INTRO) return { phase: 'intro', f: p / INTRO, index: 0, nearest: 0, heightM: 0 };
  const seg = segs.find((s) => p >= s.start && p < s.end) || segs[segs.length - 1];
  const f = clamp01((p - seg.start) / (seg.end - seg.start || 1));
  if (seg.type === 'dwell') return { phase: 'dwell', f, index: seg.index, nearest: seg.index, heightM: stops[seg.index].heightM };
  if (seg.type === 'travel') {
    const e = easeInOut(f);
    const a = stops[seg.index].heightM;
    const b = stops[seg.index + 1].heightM;
    return { phase: 'travel', f, e, index: seg.index, nearest: e < 0.5 ? seg.index : seg.index + 1, heightM: a + (b - a) * e };
  }
  return { phase: 'outro', f, index: last, nearest: last, heightM: stops[last].heightM };
}

// Scroll progress (0-1) at the middle of a station's dwell, for jumping to a stop from the line diagram.
export function progressForStop(segs, index) {
  const seg = segs.find((s) => s.type === 'dwell' && s.index === index);
  return seg ? (seg.start + seg.end) / 2 : 0;
}
