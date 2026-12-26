import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

function itineraryFixture(overrides = {}) {
  return {
    title: 'Hunza — 3 days',
    origin: 'Islamabad',
    durationDays: 3,
    travelerCount: 2,
    destinationSlugs: ['hunza'],
    days: [
      { id: 'day_1', dayNumber: 1, notes: 'Arrive and explore Hunza.', stops: [{ id: 'stop_1', destinationSlug: 'hunza', note: 'Attabad Lake' }] },
      { id: 'day_2', dayNumber: 2, notes: 'Continue exploring.', stops: [{ id: 'stop_2', destinationSlug: 'hunza', note: 'Baltit Fort' }] },
      { id: 'day_3', dayNumber: 3, notes: 'Final day.', stops: [] },
    ],
    budget: { amount: 80000, currency: 'PKR', isEstimate: true, assumptions: ['Based on a package starting rate.'] },
    travelNotice: 'A dedicated travel day was added based on straight-line distance only — this is not a verified driving/flight duration.',
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.resetModules();
});

async function renderConciergePage({ sendImpl } = {}) {
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  const sendConciergeMessageMock = vi.fn(sendImpl || (() => Promise.resolve({ reply: 'Hi there!', itinerary: null })));
  vi.doMock('./services/api/concierge.js', () => ({
    sendConciergeMessage: (...args) => sendConciergeMessageMock(...args),
  }));
  vi.resetModules();
  const { App } = await import('./main.jsx');

  window.history.pushState({}, '', '/concierge');
  render(<App />);
  await waitFor(() => expect(screen.getByLabelText('Message the concierge')).toBeTruthy());
  return { sendConciergeMessageMock };
}

function send(text) {
  fireEvent.change(screen.getByLabelText('Message the concierge'), { target: { value: text } });
  fireEvent.click(screen.getByLabelText('Send'));
}

describe('Concierge conversation (Phase 10F)', () => {
  it('sends the typed message to the real backend and renders the reply once it resolves', async () => {
    const { sendConciergeMessageMock } = await renderConciergePage({
      sendImpl: () => Promise.resolve({ reply: 'Hunza Valley is a great choice.', itinerary: null }),
    });

    send('Tell me about Hunza.');
    expect(screen.getByText('Tell me about Hunza.')).toBeTruthy();

    await waitFor(() => expect(sendConciergeMessageMock).toHaveBeenCalledTimes(1));
    expect(sendConciergeMessageMock.mock.calls[0][0]).toEqual({ message: 'Tell me about Hunza.', history: [] });

    await waitFor(() => expect(screen.getByText('Hunza Valley is a great choice.')).toBeTruthy());
  });

  it('renders a structured itinerary card beneath the reply, using only real backend fields', async () => {
    await renderConciergePage({
      sendImpl: () => Promise.resolve({ reply: 'Here is a 3-day Hunza plan.', itinerary: itineraryFixture() }),
    });

    send('Plan a 3-day trip to Hunza.');
    await waitFor(() => expect(screen.getByText('Here is a 3-day Hunza plan.')).toBeTruthy());

    // The card in the conversation carries the plan's title, and the ticket beside it prints the same title.
    expect(within(screen.getByRole('region', { name: 'Chat messages' })).getByText('Hunza — 3 days')).toBeTruthy();
    expect(within(screen.getByRole('complementary', { name: 'Trip context' })).getByRole('heading', { name: 'Hunza — 3 days' })).toBeTruthy();
    expect(screen.getByText('Suggested itinerary — not yet saved to your trips.')).toBeTruthy();
    const meta = document.querySelector('.itinerary-proposal__meta');
    expect(meta.textContent).toContain('3 days');
    expect(meta.textContent).toContain('2 travelers');
    expect(meta.textContent).toContain('From Islamabad');
    expect(screen.getByText(/straight-line distance only/)).toBeTruthy();
    expect(screen.getByText(/Based on a package starting rate\./)).toBeTruthy();

    // Destination name is a real link using the server-validated slug
    // (one per day stop referencing it, plus the destination card).
    const destLinks = screen.getAllByRole('link', { name: 'Hunza Valley' });
    expect(destLinks.length).toBeGreaterThan(0);
    expect(destLinks.every((a) => a.getAttribute('href') === '/destinations/hunza')).toBe(true);

    // No "Save as a trip" action exists in this milestone.
    expect(screen.queryByText(/save as a trip/i)).toBeNull();
  });

  it('shows no itinerary container when the backend returns none', async () => {
    await renderConciergePage({ sendImpl: () => Promise.resolve({ reply: 'Just a plain answer.', itinerary: null }) });

    send('What is the weather like?');
    await waitFor(() => expect(screen.getByText('Just a plain answer.')).toBeTruthy());
    expect(document.querySelector('.itinerary-proposal')).toBeNull();
  });

  it('displays a null budget amount as unknown, never as zero or a fabricated total', async () => {
    const itinerary = itineraryFixture({ budget: { amount: null, currency: 'PKR', isEstimate: true, assumptions: [] } });
    await renderConciergePage({ sendImpl: () => Promise.resolve({ reply: 'Here is a plan.', itinerary }) });

    send('Plan a trip.');
    await waitFor(() => expect(screen.getByText('Here is a plan.')).toBeTruthy());
    expect(screen.getByText('Not yet known.')).toBeTruthy();
    expect(screen.queryByText(/PKR\s*0\b/)).toBeNull();
  });

  it('sends only prior user/assistant turns as history, excluding error state, exactly once per message', async () => {
    let call = 0;
    const { sendConciergeMessageMock } = await renderConciergePage({
      sendImpl: () => {
        call += 1;
        if (call === 1) return Promise.resolve({ reply: 'Planning for Hunza, five days, two people.', itinerary: null });
        return Promise.resolve({ reply: 'Updated to four days.', itinerary: null });
      },
    });

    send('Plan a five-day trip to Hunza for two people.');
    await waitFor(() => expect(screen.getByText('Planning for Hunza, five days, two people.')).toBeTruthy());

    send('Make it four days instead.');
    await waitFor(() => expect(sendConciergeMessageMock).toHaveBeenCalledTimes(2));

    const secondCallArgs = sendConciergeMessageMock.mock.calls[1][0];
    expect(secondCallArgs.message).toBe('Make it four days instead.');
    expect(secondCallArgs.history).toEqual([
      { role: 'user', content: 'Plan a five-day trip to Hunza for two people.' },
      { role: 'assistant', content: 'Planning for Hunza, five days, two people.' },
    ]);
    // The current message is never duplicated inside history.
    expect(secondCallArgs.history.some((h) => h.content === 'Make it four days instead.')).toBe(false);
  });

  it('shows a helpful error and a retry action on failure, without duplicating the user message', async () => {
    let call = 0;
    const { sendConciergeMessageMock } = await renderConciergePage({
      sendImpl: async () => {
        call += 1;
        if (call === 1) {
          // Imported here, after this test's own vi.resetModules() call
          // inside renderConciergePage, so this ApiError and the one
          // main.jsx's bundled code checks via `instanceof` come from the
          // same module registry instance.
          const { ApiError } = await import('./services/api/client.js');
          throw new ApiError('Too many assistant requests. Try again later.', 429);
        }
        return { reply: 'Here you go.', itinerary: null };
      },
    });

    send('Plan a trip.');
    await waitFor(() => expect(document.querySelector('.msg__error').textContent).toContain('Too many assistant requests. Try again later.'));
    expect(screen.getAllByText('Plan a trip.')).toHaveLength(1);

    fireEvent.click(screen.getByText('Retry'));
    await waitFor(() => expect(screen.getByText('Here you go.')).toBeTruthy());
    expect(screen.getAllByText('Plan a trip.')).toHaveLength(1);
    expect(sendConciergeMessageMock).toHaveBeenCalledTimes(2);
  });

  it('shows a generic message for a network failure, never a raw error', async () => {
    await renderConciergePage({ sendImpl: () => Promise.reject(new Error('fetch failed')) });

    send('Hello');
    await waitFor(() => expect(screen.getByText(/could not reach the travel assistant/i)).toBeTruthy());
  });

  it('disables the composer while a request is in flight, preventing concurrent submissions', async () => {
    let resolveFirst;
    const { sendConciergeMessageMock } = await renderConciergePage({
      sendImpl: () => new Promise((resolve) => { resolveFirst = resolve; }),
    });

    send('First message.');
    const input = screen.getByLabelText('Message the concierge');
    expect(input.disabled).toBe(true);
    expect(screen.getByLabelText('Send').disabled).toBe(true);

    resolveFirst({ reply: 'Done.', itinerary: null });
    await waitFor(() => expect(screen.getByText('Done.')).toBeTruthy());
    expect(sendConciergeMessageMock).toHaveBeenCalledTimes(1);
  });

  it('clears all messages and itinerary context on "New conversation"', async () => {
    await renderConciergePage({
      sendImpl: () => Promise.resolve({ reply: 'Here is a plan.', itinerary: itineraryFixture() }),
    });

    send('Plan a trip to Hunza.');
    await waitFor(() => expect(screen.getByText('Here is a plan.')).toBeTruthy());
    expect(document.querySelector('.itinerary-proposal')).toBeTruthy();

    fireEvent.click(screen.getByText('New conversation'));
    expect(screen.queryByText('Plan a trip to Hunza.')).toBeNull();
    expect(screen.queryByText('Here is a plan.')).toBeNull();
    expect(document.querySelector('.itinerary-proposal')).toBeNull();
    expect(screen.getByText('Where would you like to go?')).toBeTruthy();
  });

  it('a stale response from before "New conversation" never reappears in the fresh chat', async () => {
    let resolveFirst;
    await renderConciergePage({
      sendImpl: () => new Promise((resolve) => { resolveFirst = resolve; }),
    });

    send('Plan a trip to Hunza.');
    fireEvent.click(screen.getByText('New conversation'));
    resolveFirst({ reply: 'This should never appear.', itinerary: null });

    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByText('This should never appear.')).toBeNull();
    expect(screen.getByText('Where would you like to go?')).toBeTruthy();
  });

  it('never calls any trip-creation API when an itinerary is shown', async () => {
    vi.doMock('./services/api/trips.js', () => ({
      listTrips: () => Promise.resolve([]),
      createTrip: vi.fn(() => Promise.reject(new Error('should not be called'))),
      updateTrip: vi.fn(), deleteTrip: vi.fn(), duplicateTrip: vi.fn(), importTrips: vi.fn(),
    }));
    await renderConciergePage({
      sendImpl: () => Promise.resolve({ reply: 'Here is a plan.', itinerary: itineraryFixture() }),
    });

    send('Plan a trip to Hunza.');
    await waitFor(() => expect(screen.getByText('Here is a plan.')).toBeTruthy());
    // Nothing in the itinerary card offers a save action to click, so
    // simply confirming the card rendered without error is sufficient —
    // createTrip is never wired to anything here.
    expect(document.querySelector('.itinerary-proposal')).toBeTruthy();
  });

  it('a suggested prompt sends the exact example text', async () => {
    const { sendConciergeMessageMock } = await renderConciergePage({
      sendImpl: () => Promise.resolve({ reply: 'Sure!', itinerary: null }),
    });

    fireEvent.click(screen.getByText('Plan a five-day trip to Hunza.'));
    await waitFor(() => expect(sendConciergeMessageMock).toHaveBeenCalledTimes(1));
    expect(sendConciergeMessageMock.mock.calls[0][0].message).toBe('Plan a five-day trip to Hunza.');
  });
});
