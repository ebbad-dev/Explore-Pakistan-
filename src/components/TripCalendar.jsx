// The trip calendar: a line of twelve months with the place's best ones filled in, and the days of one month under it.
// It sits beside ordinary date boxes and writes the same YYYY-MM-DD values. It knows seasons, never availability.
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysIso, cx } from '../utils/format.js';
import { MONTHS, monthWeeks, todayIso, isIso, daysBetween } from '../utils/season.js';
import './tripCalendar.css';

const WEEKDAYS = [['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'], ['Fri', 'Friday'], ['Sat', 'Saturday'], ['Sun', 'Sunday']];
const FURTHEST = 24; // months ahead
const parts = (iso) => { const [y, m, d] = iso.split('-').map(Number); return { y, m: m - 1, d }; };
const weekday = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
const spoken = (iso) => { const { y, m, d } = parts(iso); return `${WEEKDAYS[weekday(iso)][1]} ${d} ${MONTHS[m]} ${y}`; };
const brief = (iso, year) => { const { y, m, d } = parts(iso); return `${WEEKDAYS[weekday(iso)][0]} ${d} ${MONTHS[m].slice(0, 3)}${year ? ` ${y}` : ''}`; };

/**
 * start, end: ISO dates or ''. onChange({ start, end }). With no end at all, only the start is asked for.
 * length: the trip's days; when it is known, one press sets both ends.
 * best: month numbers to mark; place: whose best months they are; note: that place's own words on its season.
 */
export function TripCalendar({ start = '', end, onChange, length = 0, best = [], place = '', note = '', hint = '', label = 'Trip dates' }) {
  const id = useId();
  const today = useMemo(() => todayIso(), []);
  const now = parts(today);
  const from = isIso(start) ? start : '';
  const askEnd = end !== undefined;
  const last = !from ? '' : !askEnd ? addDaysIso(from, Math.max(1, length) - 1) : isIso(end) && end >= from ? end : '';
  const indexOf = (iso) => { const p = parts(iso); return (p.y - now.y) * 12 + p.m - now.m; };
  const clampView = (i) => Math.max(0, Math.min(FURTHEST, i));
  const [view, setView] = useState(() => clampView(from ? indexOf(from) : 0));
  const [turn, setTurn] = useState('');
  const [cursor, setCursor] = useState(from || today);
  const [hover, setHover] = useState('');
  const table = useRef(null);
  const moveFocus = useRef(false);

  const y = now.y + Math.floor((now.m + view) / 12); const m = (now.m + view) % 12;
  const go = (to) => { const i = clampView(to); if (i === view) return; setTurn(i > view ? 'next' : 'prev'); setView(i); setHover(''); };
  // A date typed into the boxes brings its month into view.
  useEffect(() => { if (from) { setCursor(from); go(indexOf(from)); } }, [from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    table.current?.querySelector(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, view]);

  const pick = (iso) => {
    if (iso < today) return;
    setCursor(iso);
    if (!askEnd || length > 0) onChange({ start: iso, end: addDaysIso(iso, Math.max(1, length) - 1) });
    else if (from && !last && iso >= from) onChange({ start: from, end: iso });
    else onChange({ start: iso, end: '' });
  };
  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday(cursor), End: 6 - weekday(cursor) }[e.key];
    let to = step !== undefined ? addDaysIso(cursor, step) : '';
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      const p = parts(cursor); const mo = p.m + (e.key === 'PageUp' ? -1 : 1);
      const days = new Date(Date.UTC(p.y, mo + 1, 0)).getUTCDate();
      to = new Date(Date.UTC(p.y, mo, Math.min(p.d, days))).toISOString().slice(0, 10);
    }
    if (!to) return;
    e.preventDefault();
    if (to < today) to = today;
    if (indexOf(to) > FURTHEST) return;
    moveFocus.current = true;
    setCursor(to); go(indexOf(to));
  };

  const weeks = monthWeeks(y, m);
  const cursorHere = indexOf(cursor) === view ? cursor : weeks.flat().find((d) => d && d >= today);
  const previewEnd = from && !last && hover > from ? hover : '';
  const lineStart = Math.floor(view / 12) * 12;
  const span = from && last ? daysBetween(from, last) + 1 : 0;
  const verdict = from && best.length ? (best.includes(parts(from).m) ? `In season${place ? ` for ${place}` : ''}.` : `Outside the best months${place ? ` for ${place}` : ''}.`) : '';

  return (
    <div className="tripcal" role="group" aria-label={label}>
      <div className="tripcal__head">
        <button type="button" className="tripcal__turn" onClick={() => go(view - 1)} disabled={view === 0} aria-label="Previous month"><ChevronLeft size={20} aria-hidden="true" /></button>
        <p className="tripcal__month" id={`${id}-month`} aria-live="polite"><span key={view} className={cx('tripcal__flap', turn && `is-${turn}`)}>{MONTHS[m]} <span className="tripcal__year">{y}</span></span></p>
        <button type="button" className="tripcal__turn" onClick={() => go(view + 1)} disabled={view === FURTHEST} aria-label="Next month"><ChevronRight size={20} aria-hidden="true" /></button>
      </div>

      <div className="tripcal__line" role="group" aria-label="Choose a month">
        {Array.from({ length: 12 }, (_, i) => lineStart + i).filter((i) => i <= FURTHEST).map((i) => {
          const mo = (now.m + i) % 12; const good = best.includes(mo);
          return (
            <button key={i} type="button" className={cx('tripcal__stop', good && 'is-best')} aria-pressed={i === view} onClick={() => go(i)}
              aria-label={`${MONTHS[mo]} ${now.y + Math.floor((now.m + i) / 12)}${good ? ', best month' : ''}`}>
              <span aria-hidden="true">{MONTHS[mo].slice(0, 3)}</span>
            </button>
          );
        })}
      </div>

      <table ref={table} role="grid" className={cx('tripcal__days', turn && `is-${turn}`)} key={view} aria-labelledby={`${id}-month`} onKeyDown={onKeyDown} onMouseLeave={() => setHover('')}>
        <thead><tr>{WEEKDAYS.map(([short, long]) => <th key={short} scope="col" abbr={long}>{short}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((iso, i) => {
                if (!iso) return <td key={i} />;
                const past = iso < today; const isStart = iso === from; const isEnd = iso === last && !isStart;
                const inside = from && iso > from && iso < (last || previewEnd);
                return (
                  <td key={i} role="gridcell" aria-selected={isStart || isEnd || Boolean(inside && last)}
                    className={cx(isStart && 'is-start', isEnd && 'is-end', inside && 'is-in', !last && previewEnd === iso && 'is-in', isStart && (last > from || previewEnd) && 'has-run')}>
                    <button type="button" data-day={iso} tabIndex={iso === cursorHere ? 0 : -1} aria-disabled={past || undefined}
                      className={cx(iso === today && 'is-today', past && 'is-past')}
                      aria-current={iso === today ? 'date' : undefined}
                      aria-label={`${spoken(iso)}${isStart ? ', trip starts' : ''}${isEnd ? ', trip ends' : ''}${past ? ', past' : ''}`}
                      onMouseEnter={() => setHover(iso)} onFocus={() => setHover(iso)} onClick={() => pick(iso)}>
                      {parts(iso).d}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="tripcal__foot">
        <p className="tripcal__pick" aria-live="polite">
          {span ? <><strong>{span > 1 ? `${brief(from)} to ${brief(last, true)}` : brief(from, true)}</strong> · {span} {span === 1 ? 'day' : 'days'}</>
            : from ? <><strong>{brief(from, true)}</strong> · now choose the last day</> : 'Choose the first day'}
          {verdict && <span className={cx('tripcal__verdict', best.includes(parts(from).m) && 'is-best')}> {verdict}</span>}
        </p>
        {best.length > 0 ? <p className="tripcal__key"><i aria-hidden="true" /> Best months{note && `: ${note}`}</p> : note && <p className="tripcal__key">{note}</p>}
        {hint && <p className="tripcal__key">{hint}</p>}
        <p className="tripcal__small">Seasons only. The operator confirms what is available.</p>
      </div>
    </div>
  );
}
