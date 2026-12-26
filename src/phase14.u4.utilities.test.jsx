import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS } from './data/destinations.js';
import { QUIZ_QUESTIONS } from './data/quiz.js';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  window.localStorage.clear();
  delete navigator.mediaDevices;
});

let sendMock;

async function renderAt(path, { sendImpl } = {}) {
  sendMock = vi.fn(sendImpl || (() => Promise.resolve({ reply: 'Hello from the concierge.', itinerary: null })));
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  vi.doMock('./services/api/concierge.js', () => ({
    sendConciergeMessage: (...args) => sendMock(...args),
  }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
  vi.resetModules();
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', path);
  render(<App />);
}

function send(text) {
  fireEvent.change(screen.getByLabelText('Message the concierge'), { target: { value: text } });
  fireEvent.click(screen.getByLabelText('Send'));
}

const dump = () => Object.keys(window.localStorage).map((k) => window.localStorage.getItem(k)).join('|');

describe('U4 concierge', () => {
  it('renders the composer, live region and suggestions, with no fine print under the input', async () => {
    await renderAt('/concierge');
    await screen.findByLabelText('Message the concierge');
    const root = document.querySelector('.phase14-utility--chat');
    expect(root).toBeTruthy();
    expect(root.querySelector('.chat__scroll').getAttribute('aria-live')).toBe('polite');
    const input = screen.getByLabelText('Message the concierge');
    expect(input.getAttribute('dir')).toBe('auto');
    expect(screen.getByLabelText('Send').disabled).toBe(true);
    expect(screen.getByText('Where would you like to go?')).toBeTruthy();
    expect(root.querySelectorAll('.suggestion-chip').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Voice input isn.t offered/)).toBeNull();
    // The input's hints stay available to screen readers.
    expect(document.getElementById('concierge-input-hint').className).toContain('visually-hidden');
    // No speech recognition in this browser: no microphone button.
    expect(screen.queryByRole('button', { name: 'Type by voice' })).toBeNull();
  });

  it('types by voice: says once where speech is transcribed, then fills the composer as words are heard', async () => {
    const made = [];
    class FakeRecognition {
      constructor() { made.push(this); this.started = false; }
      start() { this.started = true; }
      stop() { this.onend?.(); }
      abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
    try {
      await renderAt('/concierge');
      const input = await screen.findByLabelText('Message the concierge');
      fireEvent.change(input, { target: { value: 'Plan' } });
      fireEvent.click(screen.getByRole('button', { name: 'Type by voice' }));
      // First use: the note on where the words are made, before anything listens.
      expect(screen.getByText(/never receives the audio/)).toBeTruthy();
      expect(made.length).toBe(0);
      fireEvent.click(screen.getByRole('button', { name: 'Start speaking' }));
      await waitFor(() => expect(made[0]?.started).toBe(true));
      expect(made[0].lang).toBe('en-US');
      expect(window.localStorage.getItem('ep:voice-consent')).toBe('1');
      const heard = (text, isFinal) => act(() => { made[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] }); });
      // Words typed before speaking are kept; heard words follow them, interim ones included.
      heard('five days in Hunza', false);
      expect(input.value).toBe('Plan five days in Hunza');
      expect(screen.getByText(/Listening/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'اردو' }));
      await waitFor(() => expect(made[1]?.lang).toBe('ur-PK'));
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(screen.queryByText(/Listening/)).toBeNull());
      expect(sendMock).not.toHaveBeenCalled(); // the words wait for the person to check and send
    } finally {
      delete window.SpeechRecognition;
    }
  });

  it('sends Urdu text unchanged and renders messages direction-aware', async () => {
    const urdu = 'مجھے ہنزہ کے بارے میں بتائیں';
    const reply = 'ہنزہ ایک خوبصورت وادی ہے۔';
    await renderAt('/concierge', { sendImpl: () => Promise.resolve({ reply, itinerary: null }) });
    await screen.findByLabelText('Message the concierge');
    send(urdu);
    expect(screen.getByText(urdu).getAttribute('dir')).toBe('auto');
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(sendMock.mock.calls[0][0]).toEqual({ message: urdu, history: [] });
    const replyEl = await screen.findByText(reply);
    expect(replyEl.closest('[dir]').getAttribute('dir')).toBe('auto');
  });

  it('never touches the microphone', async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    await renderAt('/concierge');
    await screen.findByLabelText('Message the concierge');
    send('Hello');
    await screen.findByText('Hello from the concierge.');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('shows loading status, then retries after an error without duplicating the user message', async () => {
    let call = 0;
    await renderAt('/concierge', {
      sendImpl: async () => {
        call += 1;
        if (call === 1) {
          const { ApiError } = await import('./services/api/client.js');
          throw new ApiError('Too many assistant requests. Try again later.', 429);
        }
        return { reply: 'Here you go.', itinerary: null };
      },
    });
    await screen.findByLabelText('Message the concierge');
    send('Plan a trip.');
    expect(screen.getByLabelText('Message the concierge').disabled).toBe(true);
    await waitFor(() => expect(document.querySelector('.msg__error').textContent).toContain('Too many assistant requests. Try again later.'));
    expect(document.querySelector('.msg__error').getAttribute('role')).toBe('alert');
    fireEvent.click(screen.getByText('Retry'));
    await screen.findByText('Here you go.');
    expect(screen.getAllByText('Plan a trip.')).toHaveLength(1);
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(sendMock.mock.calls[1][0]).toEqual({ message: 'Plan a trip.', history: [] });
  });

  it('passes an abort signal and aborts it on New conversation', async () => {
    await renderAt('/concierge', { sendImpl: () => new Promise(() => {}) });
    await screen.findByLabelText('Message the concierge');
    send('Plan a trip to Hunza.');
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    const { signal } = sendMock.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    expect(screen.getByRole('status', { name: 'The concierge is thinking' })).toBeTruthy();
    fireEvent.click(screen.getByText('New conversation'));
    expect(signal.aborted).toBe(true);
    expect(screen.getByText('Where would you like to go?')).toBeTruthy();
  });

  it('sends prior turns as history and links itinerary destinations', async () => {
    let call = 0;
    await renderAt('/concierge', {
      sendImpl: () => {
        call += 1;
        return Promise.resolve(call === 1
          ? { reply: 'First reply.', itinerary: { title: 'Hunza — 1 day', origin: null, durationDays: 1, travelerCount: 1, destinationSlugs: ['hunza'], days: [], budget: { amount: null, currency: 'PKR', isEstimate: true, assumptions: [] }, travelNotice: null } }
          : { reply: 'Second reply.', itinerary: null });
      },
    });
    await screen.findByLabelText('Message the concierge');
    send('One');
    await screen.findByText('First reply.');
    expect(document.querySelector('.phase14-utility--concierge a[href="/destinations/hunza"]')).toBeTruthy();
    send('Two');
    await screen.findByText('Second reply.');
    expect(sendMock.mock.calls[1][0].history).toEqual([
      { role: 'user', content: 'One' },
      { role: 'assistant', content: 'First reply.' },
    ]);
  });
});

describe('U4 quiz', () => {
  const nextButton = () => screen.queryByRole('button', { name: /^(Continue|See my shortlist)$/ });

  it('shows progress, choice state and back navigation that keeps answers', async () => {
    await renderAt('/quiz');
    await screen.findByRole('heading', { name: QUIZ_QUESTIONS[0].title, level: 1 });
    const bar = screen.getByRole('progressbar', { name: 'Quiz progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.getAttribute('aria-valuemax')).toBe(String(QUIZ_QUESTIONS.length));
    expect(screen.getByRole('button', { name: 'Back' }).disabled).toBe(true);
    const option = document.querySelector('.phase14-utility--quiz .quiz-option');
    fireEvent.click(option);
    expect(option.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(nextButton());
    await screen.findByRole('heading', { name: QUIZ_QUESTIONS[1].title, level: 1 });
    expect(screen.getByRole('progressbar', { name: 'Quiz progress' }).getAttribute('aria-valuenow')).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: QUIZ_QUESTIONS[0].title, level: 1 });
    expect(document.querySelector('.phase14-utility--quiz .quiz-option').getAttribute('aria-pressed')).toBe('true');
  });

  it('completes the quiz and shows results or the broaden state, then hands off to the concierge', async () => {
    await renderAt('/quiz');
    for (let i = 0; i < QUIZ_QUESTIONS.length; i += 1) {
      await screen.findByRole('heading', { name: QUIZ_QUESTIONS[i].title, level: 1 });
      if (nextButton().disabled) fireEvent.click(document.querySelector('.phase14-utility--quiz .quiz-option'));
      fireEvent.click(nextButton());
    }
    await screen.findByText(/Matches are a simple scoring of your answers/);
    expect(document.querySelector('.phase14-utility--quiz-results')).toBeTruthy();
    const hasResults = document.querySelector('.quiz-results') !== null;
    const hasEmpty = screen.queryByText('Nothing fits every answer') !== null;
    expect(hasResults || hasEmpty).toBe(true);
    expect(screen.getByRole('button', { name: 'Start again' })).toBeTruthy();
    const handoff = screen.queryByRole('button', { name: /Get an itinerary from the concierge/ });
    if (handoff) {
      fireEvent.click(handoff);
      await waitFor(() => expect(window.location.pathname).toBe('/concierge'));
      await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
      expect(typeof sendMock.mock.calls[0][0].message).toBe('string');
    }
  });
});

describe('U4 compare', () => {
  it('adds, shows the factual matrix with links, and removes places', async () => {
    await renderAt('/compare');
    await screen.findByRole('heading', { name: 'Side by side', level: 1 });
    expect(screen.getByText('Nothing to compare yet')).toBeTruthy();
    const [a, b] = DESTINATIONS;
    const select = screen.getByLabelText('Add a place to compare');
    fireEvent.change(select, { target: { value: a.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.change(screen.getByLabelText('Add a place to compare'), { target: { value: b.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const table = await waitFor(() => {
      const t = document.querySelector('.phase14-utility--compare table');
      expect(t).toBeTruthy();
      return t;
    });
    expect(screen.getByRole('region', { name: 'Comparison table' })).toBeTruthy();
    expect(table.querySelector('caption').textContent).toContain('2 places');
    expect(within(table).getByRole('link', { name: a.name }).getAttribute('href')).toBe('/destinations/' + a.id);
    expect(within(table).getByRole('link', { name: b.name }).getAttribute('href')).toBe('/destinations/' + b.id);
    expect(within(table).getByText('Region')).toBeTruthy();
    within(table).getAllByRole('button', { name: 'Trip' }).forEach((btn) => expect(btn.getAttribute('aria-describedby')).toBeTruthy());
    fireEvent.click(within(table).getAllByRole('button', { name: 'Remove' })[0]);
    await waitFor(() => expect(within(document.querySelector('.phase14-utility--compare table')).queryByRole('link', { name: a.name })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(await screen.findByText('Nothing to compare yet')).toBeTruthy();
  });
});

describe('U4 saved and passport', () => {
  const stamps = () => document.querySelectorAll('.phase14-passport .stamp');

  it('starts with nothing visited and never auto-marks', async () => {
    await renderAt('/saved');
    await screen.findByRole('heading', { name: 'Your places', level: 1 });
    expect(document.querySelector('.phase14-utility--saved')).toBeTruthy();
    expect(screen.getByText('No favourites yet')).toBeTruthy();
    const heading = document.getElementById('passport-h').textContent;
    expect(heading.startsWith('0 of ')).toBe(true);
    expect(heading.endsWith(' places stamped')).toBe(true);
    expect(stamps().length).toBe(DESTINATIONS.length);
    stamps().forEach((s) => expect(s.getAttribute('aria-pressed')).toBe('false'));
    expect(document.querySelector('.phase14-passport__truth').textContent).toContain('this device only');
    expect(document.querySelector('.phase14-utility__ledger')).toBeTruthy();
  });

  it('marks, undoes and persists a visited stamp across a remount', async () => {
    await renderAt('/saved');
    await screen.findByRole('heading', { name: 'Your places', level: 1 });
    const first = DESTINATIONS[0];
    fireEvent.click(stamps()[0]);
    expect(stamps()[0].getAttribute('aria-pressed')).toBe('true');
    const feedback = document.querySelector('.phase14-passport__feedback');
    expect(feedback.querySelector('[role="status"]').textContent).toContain(first.name);
    await waitFor(() => expect(dump()).toContain('"' + first.id + '"'));

    cleanup();
    await renderAt('/saved');
    await screen.findByRole('heading', { name: 'Your places', level: 1 });
    expect(stamps()[0].getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('passport-h').textContent.startsWith('1 of ')).toBe(true);

    fireEvent.click(stamps()[0]);
    expect(stamps()[0].getAttribute('aria-pressed')).toBe('false');
    const undo = within(document.querySelector('.phase14-passport__undo')).getByRole('button', { name: 'Undo' });
    fireEvent.click(undo);
    expect(stamps()[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(stamps()[0]);
    fireEvent.click(within(document.querySelector('.phase14-passport__undo')).getByRole('button', { name: 'Undo' }));
    expect(stamps()[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(stamps()[0]);
    await waitFor(() => expect(dump()).not.toContain('"' + first.id + '"'));
  });

  it('creates a collection that persists', async () => {
    await renderAt('/saved');
    await screen.findByRole('heading', { name: 'Your places', level: 1 });
    fireEvent.change(screen.getByLabelText('New collection'), { target: { value: 'Honeymoon ideas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('heading', { name: /Honeymoon ideas/, level: 3 })).toBeTruthy();
    cleanup();
    await renderAt('/saved');
    expect(await screen.findByRole('heading', { name: /Honeymoon ideas/, level: 3 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rename Honeymoon ideas' })).toBeTruthy();
  });
});

describe('U4 utilities: scoped presentation CSS', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'style.css'), 'utf8');
  const start = css.indexOf('/* Phase 14 U4 utilities and passport */');
  const end = css.indexOf('/* End Phase 14 U4 utilities and passport */', start);
  const block = start >= 0 && end > start ? css.slice(start, end) : '';
  const stripped = block.replace(/\/\*[\s\S]*?\*\//g, '');

  it('appends a dedicated block', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(stripped.includes('.phase14-utility')).toBe(true);
    expect(stripped.includes('.phase14-passport')).toBe(true);
  });

  it('scopes every selector to the phase14 utility or passport roots', () => {
    const preludes = [...stripped.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter(Boolean);
    expect(preludes.length).toBeGreaterThan(10);
    preludes.filter((p) => !p.startsWith('@')).forEach((p) => {
      p.split(',').map((s) => s.trim()).forEach((sel) => {
        expect(sel.startsWith('.phase14-utility') || sel.startsWith('.phase14-passport')).toBe(true);
      });
    });
  });

  it('covers mobile reflow, keyboard focus and reduced motion', () => {
    expect(stripped.includes('@media (max-width: 767.98px)')).toBe(true);
    expect(stripped.includes('@media (max-width: 575.98px)')).toBe(true);
    expect(stripped.includes(':focus-visible')).toBe(true);
    const reduced = stripped.slice(stripped.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced.includes('transition: none')).toBe(true);
    expect(reduced.includes('transform: none')).toBe(true);
  });
});
