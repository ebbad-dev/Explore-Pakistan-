import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  window.localStorage.clear();
});

async function renderAt(path) {
  vi.doMock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
  vi.resetModules();
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', path);
  render(<App />);
}

async function createTripNamed(name) {
  await renderAt('/plan');
  const input = await screen.findByLabelText('Trip name');
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Create trip' }));
  await screen.findByRole('heading', { name: 'Itinerary' });
}

const dayHeadings = () => screen.getAllByRole('heading', { level: 3 }).filter((h) => h.textContent.startsWith('Day '));
const totalValue = () => Number(document.querySelector('.phase14-planner__summary .budget-summary__total strong').textContent.replace(/[^0-9]/g, ''));

describe('U4 planner: trip list', () => {
  it('presents the creation form and an empty state with existing labels and links', async () => {
    await renderAt('/plan');
    expect(await screen.findByRole('heading', { name: 'Your trips', level: 1 })).toBeTruthy();
    const root = document.querySelector('.phase14-planner.phase14-planner--list');
    expect(root).toBeTruthy();
    expect(root.querySelector('.phase14-planner__hero')).toBeTruthy();
    const form = root.querySelector('form.phase14-planner__create');
    expect(form).toBeTruthy();
    expect(within(form).getByLabelText('Trip name')).toBeTruthy();
    expect(within(form).getByLabelText('Starting city')).toBeTruthy();
    expect(within(form).getByRole('button', { name: 'Create trip' }).getAttribute('type')).toBe('submit');
    expect(within(form).getByRole('link', { name: 'concierge' }).getAttribute('href')).toBe('/concierge');
    const empty = root.querySelector('.phase14-planner__empty');
    expect(empty).toBeTruthy();
    expect(within(empty).getByText('No trips yet')).toBeTruthy();
    expect(within(empty).getByRole('link', { name: 'Find a destination' }).getAttribute('href')).toBe('/quiz');
    expect(within(empty).getByRole('link', { name: 'Ask the concierge' }).getAttribute('href')).toBe('/concierge');
  });

  it('creates a trip, opens the editor and lists it as a card on return', async () => {
    await createTripNamed('Hunza in April');
    expect(screen.getByLabelText('Trip name').value).toBe('Hunza in April');
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    fireEvent.click(within(crumbs).getByRole('link', { name: 'Your trips' }));
    await waitFor(() => expect(document.querySelector('.phase14-planner__card')).toBeTruthy());
    const card = document.querySelector('.phase14-planner__card');
    expect(card.getAttribute('href').startsWith('/plan/')).toBe(true);
    expect(card.querySelector('.phase14-planner__card-title').textContent).toBe('Hunza in April');
    expect(card.querySelector('.phase14-planner__route').textContent).toBe('No stops yet');
    expect(document.querySelector('.phase14-planner__empty')).toBeNull();
  });

  it('uses the default trip name when the name is left blank', async () => {
    await renderAt('/plan');
    await screen.findByLabelText('Trip name');
    fireEvent.click(screen.getByRole('button', { name: 'Create trip' }));
    await screen.findByRole('heading', { name: 'Itinerary' });
    expect(screen.getByLabelText('Trip name').value).toBe('My Pakistan trip');
  });
});

describe('U4 planner: trip editor', () => {
  it('keeps the head, details, itinerary and budget landmarks with refined structure', async () => {
    await createTripNamed('Structure check');
    const root = document.querySelector('.phase14-planner.phase14-planner--editor');
    expect(root).toBeTruthy();
    expect(root.classList.contains('trip-editor')).toBe(true);
    expect(root.querySelector('.phase14-planner__head .trip-name-input')).toBeTruthy();
    expect(root.querySelector('.phase14-planner__actions')).toBeTruthy();
    expect(root.querySelector('.phase14-planner__itinerary')).toBeTruthy();
    expect(root.querySelector('.phase14-planner__timeline')).toBeTruthy();
    expect(root.querySelector('.phase14-planner__budget')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Itinerary' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Budget and map' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Budget' })).toBeTruthy();
    const freeDays = root.querySelectorAll('.phase14-planner__day');
    expect(freeDays).toHaveLength(dayHeadings().length);
    expect(freeDays.length).toBeGreaterThan(0);
    freeDays.forEach(day => expect(within(day).getByText('Free day — add a place or leave it for rest and travel.')).toBeTruthy());
    expect(root.querySelector('details.phase14-planner__details').open).toBe(true);
  });

  it('adds and removes days while preserving the disabled single-day guard', async () => {
    await createTripNamed('Days');
    const before = dayHeadings().length;
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }));
    await waitFor(() => expect(dayHeadings()).toHaveLength(before + 1));
    expect(screen.getByRole('button', { name: 'Move day 1 later' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Move day 1 earlier' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove day ' + (before + 1) }));
    await waitFor(() => expect(dayHeadings()).toHaveLength(before));
    if (before === 1) expect(screen.getByRole('button', { name: 'Remove day 1' }).disabled).toBe(true);
  });

  it('opens the add-stop dialog from a day', async () => {
    await createTripNamed('Stops');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add stop' })[0]);
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('recomputes the budget total from cost inputs', async () => {
    await createTripNamed('Budget');
    const summary = document.querySelector('.phase14-planner__summary');
    expect(summary.querySelector('.budget-summary')).toBeTruthy();
    const before = totalValue();
    fireEvent.change(screen.getByLabelText('Transport total (estimate)'), { target: { value: '100000' } });
    await waitFor(() => expect(totalValue()).toBeGreaterThanOrEqual(100000));
    expect(totalValue()).toBeGreaterThan(before);
  });

  it('renames the trip through the labelled input', async () => {
    await createTripNamed('Before');
    fireEvent.change(screen.getByLabelText('Trip name'), { target: { value: 'After' } });
    await waitFor(() => expect(screen.getByLabelText('Trip name').value).toBe('After'));
    expect(within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByText('After')).toBeTruthy();
  });

  it('prints through window.print', async () => {
    await createTripNamed('Print');
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('duplicates the trip and navigates to the copy', async () => {
    await createTripNamed('Original');
    const from = window.location.pathname;
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(window.location.pathname).not.toBe(from));
    expect(window.location.pathname.startsWith('/plan/')).toBe(true);
  });

  it('confirms before deleting and then returns to the empty list', async () => {
    await createTripNamed('Doomed');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Delete this trip?')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete trip' }));
    await waitFor(() => expect(window.location.pathname).toBe('/plan'));
    expect(await screen.findByText('No trips yet')).toBeTruthy();
  });

  it('shows the refined not-found state with a way back', async () => {
    await renderAt('/plan/does-not-exist');
    expect(await screen.findByRole('heading', { name: 'We couldn’t find that trip', level: 1 })).toBeTruthy();
    expect(document.querySelector('.phase14-planner--missing .phase14-planner__empty')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See your trips' }).getAttribute('href')).toBe('/plan');
  });
});

describe('U4 planner: scoped presentation CSS', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'style.css'), 'utf8');
  const start = css.indexOf('/* Phase 14 U4 planner refinement */');
  const end = css.indexOf('/* End Phase 14 U4 planner refinement */', start);
  const block = start >= 0 && end > start ? css.slice(start, end) : '';
  const stripped = block.replace(/\/\*[\s\S]*?\*\//g, '');

  it('appends a dedicated block', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(stripped.includes('.phase14-planner')).toBe(true);
  });

  it('scopes every selector to .phase14-planner', () => {
    const preludes = [...stripped.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter(Boolean);
    expect(preludes.length).toBeGreaterThan(10);
    preludes.filter((p) => !p.startsWith('@')).forEach((p) => {
      p.split(',').map((s) => s.trim()).forEach((sel) => expect(sel.startsWith('.phase14-planner')).toBe(true));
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
