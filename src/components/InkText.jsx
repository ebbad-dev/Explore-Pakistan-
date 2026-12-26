import { useLayoutEffect, useRef } from 'react';

// Types a short note in letter by letter, like ink striking paper, the first time it scrolls into view.
// Screen readers get the whole sentence at once; reduced motion shows it already typed.
const MAX_TYPING_MS = 1600;

export function InkText({ children, className = '' }) {
  const ref = useRef(null);
  const text = typeof children === 'string' ? children : String(children ?? '');
  const chars = [...text];
  const step = Math.min(22, MAX_TYPING_MS / Math.max(chars.length, 1));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still || typeof IntersectionObserver !== 'function') return undefined;
    el.classList.add('is-armed');
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      el.classList.add('is-inked');
      io.disconnect();
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [text]);

  // Words stay whole so a line never breaks mid-word while the letters arrive.
  let i = 0;
  const words = text.split(/(\s+)/);
  return (
    <span ref={ref} className={`ink ${className}`.trim()} style={{ '--ink-step': `${step}ms`, '--ink-total': `${Math.round(step * chars.length)}ms` }}>
      <span className="visually-hidden">{text}</span>
      <span className="ink__type" aria-hidden="true">
        {words.map((word, w) => (/^\s+$/.test(word)
          ? (i += word.length, word)
          : (
            <span key={w} className="ink__word">
              {[...word].map((c) => <span key={i} className="ink__c" style={{ '--i': i++ }}>{c}</span>)}
            </span>
          )))}
      </span>
    </span>
  );
}
