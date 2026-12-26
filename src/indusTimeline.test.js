import { describe, expect, it } from 'vitest';
import { buildTimeline, LOW_RUN, plateAt, progressForStop, railAt, sampleTimeline } from './components/indusTimeline.js';
import { INDUS_LINE } from './data/stations.js';

const segs = buildTimeline(INDUS_LINE);
const at = (p) => sampleTimeline(segs, INDUS_LINE, p);
const last = INDUS_LINE.length - 1;
const travel = (i) => segs.find((s) => s.type === 'travel' && s.index === i);
const inside = (seg, f) => seg.start + (seg.end - seg.start) * f;

describe('the ride’s station plates', () => {
  it('shows each station’s own plate at the middle of its stop', () => {
    INDUS_LINE.forEach((_, i) => expect(plateAt(at(progressForStop(segs, i))).at).toBe(i));
  });

  it('shows no plate in the air, and names the stop ahead', () => {
    for (let i = 0; i < last; i += 1) {
      const mid = plateAt(at(inside(travel(i), 0.5)));
      expect(mid.at).toBeNull();
      expect(mid.next).toBe(i + 1);
      expect(mid.leg).toBeGreaterThan(0);
      expect(mid.leg).toBeLessThan(1);
    }
  });

  it('brings the next plate in only on the way down, never just after leaving', () => {
    for (let i = 0; i < last; i += 1) {
      expect(plateAt(at(inside(travel(i), 0.03))).at).toBe(i);
      expect(plateAt(at(inside(travel(i), 0.15))).at).toBeNull();
      expect(plateAt(at(inside(travel(i), 0.8))).at).toBeNull();
      expect(plateAt(at(inside(travel(i), 0.95))).at).toBe(i + 1);
    }
  });

  it('keeps the plate down until the camera is through the O, and lifts it at the line’s end', () => {
    expect(plateAt(at(0.02)).at).toBeNull();
    expect(plateAt(at(0.955)).at).toBe(last);
    expect(plateAt(at(0.995)).at).toBeNull();
  });

  it('never goes backwards along the line as the page scrolls down', () => {
    let rail = 0; let seen = 0;
    for (let p = 0; p <= 1; p += 0.001) {
      const s = at(p); const plate = plateAt(s);
      expect(railAt(s)).toBeGreaterThanOrEqual(rail - 1e-9);
      rail = railAt(s);
      if (plate.at != null) { expect(plate.at).toBeGreaterThanOrEqual(seen); seen = plate.at; }
    }
    expect(seen).toBe(last);
    expect(rail).toBe(last);
  });
});

describe('the low flight over Attabad Lake', () => {
  const i = INDUS_LINE.findIndex((s) => s.flyLow);
  it('reads the lake’s own height while over it, and names it', () => {
    const s = at(inside(travel(i), (LOW_RUN[0] + LOW_RUN[1]) / 2));
    expect(s.heightM).toBeCloseTo(INDUS_LINE[i].flyLow.heightM, 0);
    expect(plateAt(s).over).toBe('Attabad Lake');
  });
  it('starts and ends at the two stations’ heights', () => {
    expect(at(inside(travel(i), 0)).heightM).toBeCloseTo(INDUS_LINE[i].heightM, 0);
    expect(at(inside(travel(i), 0.9999)).heightM).toBeCloseTo(INDUS_LINE[i + 1].heightM, 0);
    expect(plateAt(at(inside(travel(i), 0.8))).over).toBeNull();
  });
});
