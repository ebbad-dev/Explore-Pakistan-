import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock('./services/api/trips.js');
  vi.resetModules();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  delete navigator.mediaDevices;
});

let sendMock;

async function renderAt(path, { sendImpl, user = null, state } = {}) {
  sendMock = vi.fn(sendImpl || (() => Promise.resolve({ reply: 'Hello there.', itinerary: null })));
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(user) }));
  vi.doMock('./services/api/concierge.js', () => ({ sendConciergeMessage: (...args) => sendMock(...args) }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
  vi.resetModules();
  const { App } = await import('./main.jsx');
  window.history.pushState(state ? { usr: state, key: 'seeded' } : null, '', path);
  render(<App />);
}

const composer = () => screen.getByLabelText('Message the concierge');
const type = (value) => fireEvent.change(composer(), { target: { value } });
const send = (value) => {
  type(value);
  fireEvent.click(screen.getByLabelText('Send'));
};
const stopButton = () => screen.getByRole('button', { name: 'Stop waiting for reply' });
const dump = () => Object.keys(window.localStorage).map((k) => window.localStorage.getItem(k)).join('|');

function deferred() {
  const calls = [];
  const impl = () => new Promise((resolve, reject) => { calls.push({ resolve, reject }); });
  return { calls, impl };
}

function itinerary(overrides = {}) {
  return {
    title: 'Hunza draft',
    origin: 'Islamabad',
    durationDays: 2,
    travelerCount: 2,
    destinationSlugs: ['hunza'],
    days: [
      { id: 'day_1', dayNumber: 1, notes: 'Arrive slowly.', stops: [{ id: 'stop_1', destinationSlug: 'hunza', note: 'Attabad Lake' }] },
      { id: 'day_2', dayNumber: 2, notes: 'Rest day.', stops: [] },
    ],
    budget: { amount: null, currency: 'PKR', isEstimate: true, assumptions: [] },
    travelNotice: null,
    ...overrides,
  };
}

const withItinerary = (overrides) => () => Promise.resolve({ reply: 'Here is a plan.', itinerary: itinerary(overrides) });

async function openProposal(options) {
  await renderAt('/concierge', options);
  await screen.findByLabelText('Message the concierge');
  send('Plan Hunza.');
  fireEvent.click(await screen.findByRole('link', { name: 'Review in trip planner' }));
  return screen.findByRole('button', { name: 'Create trip from suggestion' });
}

describe('C1 composer', () => {
  it('is multiline and sends on Enter only, not on Shift+Enter or during composition', async () => {
    await renderAt('/concierge');
    await screen.findByLabelText('Message the concierge');
    expect(composer().tagName).toBe('TEXTAREA');
    type('line one\nline two');
    expect(fireEvent.keyDown(composer(), { key: 'Enter', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(composer(), { key: 'Enter', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(composer(), { key: 'Enter', keyCode: 229 })).toBe(true);
    expect(sendMock).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(composer(), { key: 'Enter' })).toBe(false);
    await screen.findByText('Hello there.');
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].message).toBe('line one\nline two');
  });

  it('offers Roman Urdu guidance and sends it unchanged', async () => {
    await renderAt('/concierge');
    await screen.findByLabelText('Message the concierge');
    expect(screen.getByText(/Roman Urdu/)).toBeTruthy();
    send('Hunza ka 3 din ka plan banayein');
    await screen.findByText('Hello there.');
    expect(sendMock.mock.calls[0][0].message).toBe('Hunza ka 3 din ka plan banayein');
  });

  it('stops, ignores a late reply, and retries without duplicating the turn', async () => {
    const { calls, impl } = deferred();
    await renderAt('/concierge', { sendImpl: impl });
    await screen.findByLabelText('Message the concierge');
    send('Plan A');
    fireEvent.submit(composer().closest('form'));
    expect(sendMock).toHaveBeenCalledTimes(1);
    fireEvent.click(stopButton());
    expect(sendMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(composer().disabled).toBe(false);
    expect(document.activeElement).toBe(composer());
    calls[0].resolve({ reply: 'Late reply.', itinerary: null });
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByText('Late reply.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(sendMock.mock.calls[1][0]).toEqual({ message: 'Plan A', history: [] });
    calls[1].resolve({ reply: 'Fresh reply.', itinerary: null });
    await screen.findByText('Fresh reply.');
    expect(screen.getAllByText('Plan A')).toHaveLength(1);
  });

  it('keeps a stopped turn and its late failure out of later history', async () => {
    const { calls, impl } = deferred();
    await renderAt('/concierge', { sendImpl: impl });
    await screen.findByLabelText('Message the concierge');
    send('Stopped question');
    fireEvent.click(stopButton());
    calls[0].reject(new Error('late failure'));
    await new Promise((r) => setTimeout(r, 10));
    expect(document.querySelector('.msg__error')).toBeNull();
    send('Next question');
    expect(sendMock.mock.calls[1][0].history).toEqual([]);
  });

  it('does not pull a reader down and offers a jump to the latest message', async () => {
    const { calls, impl } = deferred();
    await renderAt('/concierge', { sendImpl: impl });
    await screen.findByLabelText('Message the concierge');
    send('Long question');
    const box = document.querySelector('.chat__scroll');
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 200 });
    Object.defineProperty(box, 'scrollTop', { configurable: true, writable: true, value: 800 });
    fireEvent.scroll(box);
    box.scrollTop = 100;
    fireEvent.scroll(box);
    calls[0].resolve({ reply: 'Long answer.', itinerary: null });
    await screen.findByText('Long answer.');
    expect(box.scrollTop).toBe(100);
    fireEvent.click(screen.getByRole('button', { name: 'Jump to latest' }));
    expect(box.scrollTop).toBe(1000);
    expect(document.activeElement).toBe(box);
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull();
  });

  it('uses no microphone or speech recognition', async () => {
    const getUserMedia = vi.fn();
    const recognition = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.stubGlobal('SpeechRecognition', recognition);
    vi.stubGlobal('webkitSpeechRecognition', recognition);
    await renderAt('/concierge');
    await screen.findByLabelText('Message the concierge');
    send('Hello');
    await screen.findByText('Hello there.');
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(recognition).not.toHaveBeenCalled();
  });
});

describe('C4a review in trip planner', () => {
  it('previews without creating, then creates once for a guest', async () => {
    const button = await openProposal({ sendImpl: withItinerary() });
    expect(window.location.pathname).toBe('/plan');
    expect(window.location.search).toBe('');
    expect(window.history.state.usr).toBeNull();
    expect(dump()).not.toContain('Attabad Lake","');
    expect(document.querySelector('.phase14-planner__card')).toBeNull();
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole('heading', { name: 'Itinerary' });
    expect(screen.getByLabelText('Trip name').value).toBe('Hunza draft');
    await waitFor(() => expect(dump()).toContain('Arrive slowly.'));
  });

  it('discards the draft without creating a trip', async () => {
    await openProposal({ sendImpl: withItinerary() });
    fireEvent.click(screen.getByRole('button', { name: 'Discard suggestion' }));
    expect(screen.queryByText('Review suggested trip')).toBeNull();
    expect(screen.getByText('No trips yet')).toBeTruthy();
  });

  it.each([
    ['unknown destination', { destinationSlugs: ['atlantis'] }],
    ['over-long title', { title: 'x'.repeat(81) }],
    ['too many days', { days: Array.from({ length: 61 }, () => ({ notes: '', stops: [] })) }],
    ['over-long stop note', { days: [{ notes: '', stops: [{ destinationSlug: 'hunza', note: 'x'.repeat(161) }] }] }],
  ])('offers no planner link for an %s', async (label, overrides) => {
    await renderAt('/concierge', { sendImpl: withItinerary(overrides) });
    await screen.findByLabelText('Message the concierge');
    send('Plan.');
    await screen.findByText('Here is a plan.');
    expect(screen.queryByRole('link', { name: 'Review in trip planner' })).toBeNull();
    expect(screen.getByText(/moved to the trip planner as it is/)).toBeTruthy();
  });

  it('rechecks router state and shows recovery for an invalid proposal', async () => {
    const tripProposal = { name: 'Bad', startCity: '', groupSize: 2, notes: '', days: [{ notes: '', stops: [{ destinationId: 'atlantis', note: '' }] }] };
    await renderAt('/plan', { state: { tripProposal } });
    expect(await screen.findByText('Suggestion unavailable')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create trip from suggestion' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to conversation' }).getAttribute('href')).toBe('/concierge');
  });

  it('creates through the account API once while pending when signed in', async () => {
    const createTrip = vi.fn(() => new Promise(() => {}));
    const listTrips = vi.fn(() => Promise.resolve([]));
    vi.doMock('./services/api/trips.js', () => ({
      listTrips, createTrip,
      getTrip: vi.fn(), updateTrip: vi.fn(), deleteTrip: vi.fn(), duplicateTrip: vi.fn(), importTrips: vi.fn(),
    }));
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    const tripProposal = { name: 'Account draft', startCity: '', groupSize: 2, notes: '', days: [{ notes: 'Arrive.', stops: [{ destinationId: 'hunza', note: '' }] }] };
    await renderAt('/plan', { user: { id: 'u1', name: 'Test User', email: 'test@example.com', role: 'user' }, state: { tripProposal } });
    await waitFor(() => expect(listTrips).toHaveBeenCalled());
    const button = await screen.findByRole('button', { name: 'Create trip from suggestion' });
    expect(createTrip).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(createTrip).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    expect(createTrip.mock.calls[0][0].name).toBe('Account draft');
    expect(createTrip.mock.calls[0][0].days[0].stops[0].destinationId).toBe('hunza');
  });
});
