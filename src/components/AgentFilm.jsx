import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, MousePointer2, Pause, Play, RotateCcw } from 'lucide-react';
import './agentFilm.css';

/*
 * "Watch one trip come together": a short product film on the signed-out landing. It is built from
 * real DOM on one clock (not a video), so it stays sharp at any size, weighs a few kilobytes, can be
 * paused or jumped by chapter, and holds still for reduced motion. The concierge reads a request,
 * checks the season, the published rates and the road, lays out the days and saves the trip; the
 * last chapter shows it landing on the traveller's own departures board.
 * The figures are the catalogue's own: Hunza is in season in spring, and Travelon Today publishes a
 * Hunza tour from PKR 28,500 per person (5–7 days).
 */

const REQUEST = 'Plan me 5 days in Hunza in April, mid-range, from Islamabad.';

const CHAPTERS = [
  { id: 'ask', label: 'Ask', at: 0 },
  { id: 'check', label: 'Check', at: 3300 },
  { id: 'plan', label: 'Plan', at: 8200 },
  { id: 'board', label: 'Board', at: 12600 },
];
const END = 16800;

const STEPS = [
  { wait: 'Reading your request', done: '5 days · Hunza · April · mid-range · from Islamabad', at: 3500 },
  { wait: 'Checking the season', done: 'April is apricot-blossom time. Hunza is in season.', at: 4600 },
  { wait: 'Comparing published tour rates', done: 'Travelon Today, from PKR 28,500 per person', at: 5700 },
  { wait: 'Routing the road north', done: 'Islamabad to Karimabad on the Karakoram Highway', at: 6800 },
];

const TICKET = [
  { k: 'From', v: 'Islamabad', at: 3900 },
  { k: 'To', v: 'Hunza', at: 4300 },
  { k: 'When', v: 'April', at: 5000 },
  { k: 'Days', v: '5', at: 5300 },
  { k: 'Fare from', v: 'PKR 28,500', at: 6100 },
];

const DAYS = [
  ['Day 1', 'Islamabad to Chilas, up the Karakoram Highway'],
  ['Day 2', 'Chilas to Karimabad, Rakaposhi viewpoint'],
  ['Day 3', 'Baltit and Altit forts, Karimabad bazaar'],
  ['Day 4', 'Attabad Lake and the Passu Cones'],
  ['Day 5', 'Back down the highway to Islamabad'],
];

const BOARD = [
  { time: '07:40', name: 'Lahore heritage weekend', days: '2 days', status: 'Draft' },
  { time: '09:15', name: 'Skardu and Shigar', days: '6 days', status: 'Draft' },
  { time: '10:05', name: 'Hunza in April', days: '5 days', status: 'Saved now', hot: true },
];

const LINE = ['Islamabad', 'Chilas', 'Karimabad', 'Attabad', 'Passu'];

const T = {
  bubble: 2900,
  daysIn: 8400,
  fare: 9900,
  cursor: 10500,
  click: 11500,
  saved: 11800,
  stamp: 12000,
  boardIn: 12800,
  rows: 13200,
  flash: 14200,
  line: 14600,
};

function useInView(ref, threshold = 0.35) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') { setInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return inView;
}

function useReducedMotionPref() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduce;
}

export default function AgentFilm() {
  const reduce = useReducedMotionPref();
  // Under test, or with reduced motion, the film opens on its finished plan and moves only when asked.
  const still = reduce || import.meta.env.MODE === 'test';
  const sectionRef = useRef(null);
  const frameRef = useRef(null);
  const saveRef = useRef(null);
  const inView = useInView(sectionRef);
  const [t, setT] = useState(still ? T.stamp + 200 : 0);
  const [playing, setPlaying] = useState(!still);
  const [cursorTo, setCursorTo] = useState(null);
  const clock = useRef({ last: 0, t: still ? T.stamp + 200 : 0 });

  useEffect(() => {
    if (!playing || !inView || still) return undefined;
    let raf = 0;
    clock.current.last = performance.now();
    const tick = (now) => {
      const next = Math.min(END, clock.current.t + (now - clock.current.last));
      clock.current.last = now;
      clock.current.t = next;
      setT(next);
      if (next >= END) { setPlaying(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, inView, still]);

  // The pointer travels to the real Save button wherever the layout has put it.
  useEffect(() => {
    if (t < T.cursor || cursorTo) return;
    const frame = frameRef.current?.getBoundingClientRect();
    const btn = saveRef.current?.getBoundingClientRect();
    if (frame && btn && btn.width) setCursorTo({ x: btn.left - frame.left + btn.width * 0.62, y: btn.top - frame.top + btn.height * 0.58 });
  }, [t, cursorTo]);

  const jump = useCallback((ms) => {
    clock.current.t = ms;
    setT(ms);
    setCursorTo(null);
    if (!still) setPlaying(true);
  }, [still]);
  const toggle = () => {
    if (t >= END) { jump(0); return; }
    setPlaying((p) => !p);
  };

  const at = (ms) => t >= ms;
  const typed = REQUEST.slice(0, Math.max(0, Math.min(REQUEST.length, Math.floor((t - 300) / 38))));
  const chapter = [...CHAPTERS].reverse().find((c) => t >= c.at) || CHAPTERS[0];
  const ended = t >= END;

  return (
    <section ref={sectionRef} className="agent-film" aria-labelledby="agent-film-title">
      <div className="agent-film__head">
        <p className="agent-film__urdu" lang="ur" dir="rtl" aria-hidden="true">ایک سفر، شروع سے آخر تک</p>
        <h2 id="agent-film-title" className="agent-film__title">Watch one trip come together</h2>
        <p className="agent-film__lede">Say it your way. The concierge checks the season, the operators’ published rates and the road, then lays out the days. You make the final call.</p>
      </div>

      <div className="agent-film__stage">
        <div className="agent-film__tilt">
          <div
            ref={frameRef}
            className={`film ${at(T.boardIn) ? 'is-board' : ''}`}
            role="img"
            aria-label="Product film: a traveller asks for five days in Hunza in April. The concierge checks the season, the published tour rates and the route, lays out a five-day plan, saves it, and the trip appears on the traveller’s board."
          >
            <div className="film__app" aria-hidden="true">
              <div className="film__chat">
                <div className="film__bar"><span>Concierge</span><em><i /> Answers from published listings</em></div>
                <div className="film__log">
                  <p className={`film__bubble ${at(T.bubble) ? 'is-on' : ''}`}>{REQUEST}</p>
                  <ol className={`film__steps ${at(STEPS[0].at) && !at(T.daysIn) ? 'is-on' : ''}`}>
                    {STEPS.map((s) => {
                      const shown = at(s.at);
                      const done = at(s.at + 850);
                      return (
                        <li key={s.wait} className={`${shown ? 'is-on' : ''} ${done ? 'is-done' : ''}`}>
                          <span className="film__mark">{done ? <Check size={12} strokeWidth={3} /> : <b><i /><i /><i /></b>}</span>
                          <span className="film__step-text">{done ? s.done : `${s.wait}…`}</span>
                        </li>
                      );
                    })}
                  </ol>
                  <div className={`film__plan ${at(T.daysIn) ? 'is-on' : ''}`}>
                    <p className="film__plan-head"><strong>Hunza in April</strong><span>5 days · mid-range · from Islamabad</span></p>
                    <ol className="film__days">
                      {DAYS.map(([d, text], i) => (
                        <li key={d} className={at(T.daysIn + 250 + i * 260) ? 'is-on' : ''}><span>{d}</span>{text}</li>
                      ))}
                    </ol>
                    <div className={`film__fare ${at(T.fare) ? 'is-on' : ''}`}>
                      <p><span>Tours from</span> <strong>PKR 28,500</strong> <em>Travelon Today · 5–7 days</em></p>
                      <span ref={saveRef} className={`film__save ${at(T.click) ? 'is-pressed' : ''}`}>{at(T.saved) ? 'Saved' : 'Save to my trips'}</span>
                    </div>
                  </div>
                  <p className={`film__done ${at(T.saved) ? 'is-on' : ''}`}>Saved to My trips. Your ticket is ready to print as a PDF.</p>
                </div>
                <div className="film__input">
                  <span>{at(T.bubble) ? '' : typed}</span><i className={`film__caret ${at(T.bubble) ? 'is-off' : ''}`} />
                </div>
              </div>

              <div className="film__side">
                <div className={`film__ticket ${at(T.stamp) ? 'is-stamped' : ''}`}>
                  <p className="film__ticket-head"><span lang="ur" dir="rtl">ٹکٹ</span>Your ticket</p>
                  <dl>
                    {TICKET.map((f) => (
                      <div key={f.k} className={at(f.at) ? 'is-on' : ''}><dt>{f.k}</dt><dd>{at(f.at) ? f.v : '—'}</dd></div>
                    ))}
                  </dl>
                  <span className="film__stamp">Saved</span>
                </div>
              </div>

              <div className="film__board">
                <p className="film__board-title"><span lang="ur" dir="rtl">میرے سفر</span>My trips</p>
                <div className="film__board-cols"><span>Time</span><span>Trip</span><span>Length</span><span>Status</span></div>
                {BOARD.map((r, i) => (
                  <div key={r.name} className={`film__row ${r.hot ? 'is-hot' : ''} ${at(T.rows + i * 260) ? 'is-on' : ''} ${r.hot && at(T.flash) ? 'is-flash' : ''}`}>
                    <span>{r.time}</span><strong>{r.name}</strong><span>{r.days}</span><em>{r.status}</em>
                  </div>
                ))}
                <ol className="film__line">
                  {LINE.map((stop, i) => (
                    <li key={stop} className={at(T.line + i * 280) ? 'is-lit' : ''}><i /><span>{stop}</span></li>
                  ))}
                </ol>
              </div>

              <span
                className={`film__pointer ${at(T.cursor) && !at(T.boardIn) ? 'is-on' : ''} ${at(T.click) && !at(T.click + 260) ? 'is-click' : ''}`}
                style={cursorTo ? { '--px': `${cursorTo.x}px`, '--py': `${cursorTo.y}px` } : undefined}
              >
                <MousePointer2 size={26} strokeWidth={2.2} />
              </span>
            </div>
          </div>
        </div>

        <div className="film-controls">
          <button type="button" className="film-controls__play" onClick={toggle} aria-label={ended ? 'Play the film again' : playing ? 'Pause the film' : 'Play the film'}>
            {ended ? <RotateCcw size={16} aria-hidden="true" /> : playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            <span>{ended ? 'Play again' : playing ? 'Pause' : 'Play'}</span>
          </button>
          <div className="film-controls__chapters" role="group" aria-label="Chapters">
            {CHAPTERS.map((c) => (
              <button key={c.id} type="button" aria-current={chapter.id === c.id ? 'step' : undefined} onClick={() => jump(c.at)}>{c.label}</button>
            ))}
          </div>
          <div className="film-controls__track" aria-hidden="true"><span style={{ transform: `scaleX(${t / END})` }} /></div>
        </div>
      </div>
    </section>
  );
}
