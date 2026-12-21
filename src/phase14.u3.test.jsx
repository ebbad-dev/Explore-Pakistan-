import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const { listSuppliersMock, apiFetchMock } = vi.hoisted(() => ({ listSuppliersMock: vi.fn(), apiFetchMock: vi.fn() }));

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));
vi.mock('./services/api/suppliers.js', () => ({
  listSuppliers: (...args) => listSuppliersMock(...args),
  getSupplier: vi.fn(),
}));
// Delegates to the real client unless a test installs an apiFetchMock implementation (used only by the adapter test).
vi.mock('./services/api/client.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, apiFetch: (...args) => (apiFetchMock.getMockImplementation() ? apiFetchMock(...args) : actual.apiFetch(...args)) };
});

const mk = (id, name, extra = {}) => ({
  _id: id,
  canonicalName: name,
  businessType: 'tour_operator',
  location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad' },
  publicContactMethods: { phone: ['0345-1234567'], whatsapp: [], email: [] },
  officialWebsite: `https://${id}.example.invalid/`,
  publicSocialProfiles: [],
  identityStatus: 'strongly_corroborated',
  governmentRegistrationStatus: 'not_checked',
  licenceStatus: 'not_checked',
  licenceIdentifiers: [],
  partnershipStatus: 'partnered',
  ...extra,
});
const pageOf = (items, totalPages = 1) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages } });
const defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const open = async (url) => {
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', url);
  return render(<App />);
};
const typeInto = async (value) => {
  await act(async () => { fireEvent.change(screen.getByLabelText('Search partners'), { target: { value } }); });
};
const advance = async (ms) => { await act(async () => { vi.advanceTimersByTime(ms); }); };
const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

beforeEach(() => {
  listSuppliersMock.mockReset();
  apiFetchMock.mockReset();
  listSuppliersMock.mockImplementation(() => Promise.resolve(pageOf([mk('s1', 'Adventure Hunza Tours')])));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.pushState({}, '', '/');
});

describe('U3 Partners directory', () => {
  it('requests page 1 immediately from the URL filters and shows accommodation guidance', async () => {
    await open('/partners?type=accommodation&q=lodge');
    await screen.findByText('Adventure Hunza Tours');
    expect(listSuppliersMock).toHaveBeenCalledTimes(1);
    const args = listSuppliersMock.mock.calls[0][0];
    expect(args).toMatchObject({ businessType: 'accommodation', q: 'lodge', page: 1, limit: 20 });
    expect(args.signal).toBeTruthy();
    expect(screen.getByLabelText('Search partners')).toHaveValue('lodge');
    expect(screen.getByText(/Browse accommodation businesses listed in our directory/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Businesses Explore Pakistan has researched and verified where possible');
  });

  it('shows an honest accommodation empty state without unrelated suppliers and clears filters from the URL', async () => {
    listSuppliersMock.mockImplementation(() => Promise.resolve(pageOf([])));
    await open('/partners?type=accommodation');
    await screen.findByText('No partners match yet');
    expect(screen.getByText('No accommodation listings match these filters. Try a broader search or clear the filters.')).toBeTruthy();
    expect(screen.queryByText('Adventure Hunza Tours')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(listSuppliersMock).toHaveBeenCalledTimes(2));
    expect(listSuppliersMock.mock.calls[1][0].businessType).toBeUndefined();
    expect(window.location.search).toBe('');
  });

  it('debounces rapid typing and requests only the latest query once', async () => {
    await open('/partners');
    await screen.findByText('Adventure Hunza Tours');
    expect(listSuppliersMock).toHaveBeenCalledTimes(1);
    fakeTimers();
    await typeInto('h');
    await advance(100);
    await typeInto('ha');
    await advance(100);
    await typeInto('hun');
    await advance(200);
    expect(listSuppliersMock).toHaveBeenCalledTimes(1);
    await advance(100);
    expect(listSuppliersMock).toHaveBeenCalledTimes(2);
    expect(listSuppliersMock.mock.calls[1][0]).toMatchObject({ q: 'hun', page: 1 });
    expect(window.location.search).toContain('q=hun');
  });

  it('hides cards from the previous query immediately while the new query waits', async () => {
    await open('/partners?q=a');
    await screen.findByText('Adventure Hunza Tours');
    fakeTimers();
    await typeInto('zzz');
    expect(screen.queryByText('Adventure Hunza Tours')).toBeNull();
    expect(screen.getByText('Loading partners…')).toBeTruthy();
    expect(listSuppliersMock).toHaveBeenCalledTimes(1);
  });

  it('aborts the old request and ignores a late response from an older query', async () => {
    const a = defer();
    const b = defer();
    listSuppliersMock.mockImplementationOnce(() => a.promise).mockImplementationOnce(() => b.promise);
    await open('/partners?q=a');
    await screen.findByLabelText('Search partners');
    const firstSignal = listSuppliersMock.mock.calls[0][0].signal;
    fakeTimers();
    await typeInto('b');
    expect(firstSignal.aborted).toBe(true);
    await advance(300);
    expect(listSuppliersMock).toHaveBeenCalledTimes(2);
    await act(async () => { b.resolve(pageOf([mk('b1', 'Beta Stays')])); await b.promise; });
    expect(screen.getByText('Beta Stays')).toBeTruthy();
    await act(async () => { a.resolve(pageOf([mk('a1', 'Alpha Tours')])); await a.promise; });
    expect(screen.queryByText('Alpha Tours')).toBeNull();
    expect(screen.getByText('Beta Stays')).toBeTruthy();
  });

  it('changing business type during the debounce requests immediately with the latest query and no delayed duplicate', async () => {
    await open('/partners');
    await screen.findByText('Adventure Hunza Tours');
    const group = screen.getByRole('group', { name: 'Business type' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(1);
    fakeTimers();
    await typeInto('lodge');
    await act(async () => { fireEvent.click(buttons[1]); });
    expect(listSuppliersMock).toHaveBeenCalledTimes(2);
    expect(listSuppliersMock.mock.calls[1][0]).toMatchObject({ q: 'lodge', page: 1 });
    expect(listSuppliersMock.mock.calls[1][0].businessType).toBeTruthy();
    await advance(1000);
    expect(listSuppliersMock).toHaveBeenCalledTimes(2);
    expect(window.location.search).toContain('type=');
  });

  it('renders a public card without admin styling, with honest statuses, contact and an enquiry action', async () => {
    await open('/partners');
    const nameEl = await screen.findByText('Adventure Hunza Tours');
    const cardEl = nameEl.closest('.partner-card');
    expect(cardEl).not.toBeNull();
    expect(cardEl.classList.contains('admin-card')).toBe(false);
    expect(document.querySelector('.admin-card')).toBeNull();
    const scope = within(cardEl);
    expect(scope.getByText(/Strongly corroborated/)).toBeTruthy();
    expect(scope.getByText(/Government registration not checked/)).toBeTruthy();
    expect(scope.getByText(/Partnered with Explore Pakistan/)).toBeTruthy();
    expect(scope.getByText('Partnered')).toBeTruthy();
    expect(scope.getByRole('link', { name: /Visit website/ })).toHaveAttribute('href', 'https://s1.example.invalid/');
    expect(scope.getByText('0345-1234567')).toBeTruthy();
    expect(document.body.textContent.includes('/night')).toBe(false);
    expect(/book now/i.test(document.body.textContent)).toBe(false);
    fireEvent.click(scope.getByRole('button', { name: /Send enquiry/ }));
    expect(await screen.findByText(/Enquire — Adventure Hunza Tours/)).toBeTruthy();
  });

  it('does not show a partnered badge or invented contact details for an unpartnered business', async () => {
    listSuppliersMock.mockImplementation(() => Promise.resolve(pageOf([
      mk('s2', 'Quiet Lodge', { partnershipStatus: 'not_partnered', officialWebsite: '', publicContactMethods: { phone: [], whatsapp: [], email: [] } }),
    ])));
    await open('/partners');
    const cardEl = (await screen.findByText('Quiet Lodge')).closest('.partner-card');
    const scope = within(cardEl);
    expect(scope.queryByText('Partnered')).toBeNull();
    expect(scope.queryByRole('link', { name: /Visit website/ })).toBeNull();
    expect(scope.getByText('No public contact details listed yet.')).toBeTruthy();
    expect(scope.getByRole('button', { name: /Send enquiry/ })).toBeTruthy();
  });

  it('keeps loaded cards when the next page fails and retries the same page', async () => {
    listSuppliersMock
      .mockImplementationOnce(() => Promise.resolve(pageOf([mk('s1', 'Alpha Tours')], 2)))
      .mockImplementationOnce(() => Promise.reject(new Error('down')))
      .mockImplementationOnce(() => Promise.resolve({ items: [mk('s2', 'Beta Stays')], pagination: { page: 2, limit: 20, total: 2, totalPages: 2 } }));
    await open('/partners');
    await screen.findByText('Alpha Tours');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const alert = await screen.findByRole('alert');
    expect(screen.getByText('Alpha Tours')).toBeTruthy();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await screen.findByText('Beta Stays');
    expect(screen.getByText('Alpha Tours')).toBeTruthy();
    expect(listSuppliersMock).toHaveBeenCalledTimes(3);
    expect(listSuppliersMock.mock.calls[1][0].page).toBe(2);
    expect(listSuppliersMock.mock.calls[2][0].page).toBe(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('aborts the active request on unmount and ignores late results', async () => {
    const d = defer();
    listSuppliersMock.mockImplementation(() => d.promise);
    const view = await open('/partners?q=x');
    await screen.findByLabelText('Search partners');
    const signal = listSuppliersMock.mock.calls[0][0].signal;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { d.resolve(pageOf([mk('s1', 'Late Tours')])); await d.promise; });
    expect(screen.queryByText('Late Tours')).toBeNull();
  });

  it('never shows cached results for A after A to B to A when the final first-page request fails', async () => {
    const b = defer();
    listSuppliersMock
      .mockImplementationOnce(() => Promise.resolve(pageOf([mk('a1', 'Alpha Tours')])))
      .mockImplementationOnce(() => b.promise)
      .mockImplementationOnce(() => Promise.reject(new Error('down')));
    await open('/partners?q=a');
    await screen.findByText('Alpha Tours');
    fakeTimers();
    await typeInto('b');
    await advance(300);
    expect(listSuppliersMock).toHaveBeenCalledTimes(2);
    expect(listSuppliersMock.mock.calls[1][0]).toMatchObject({ q: 'b', page: 1 });
    await typeInto('a');
    expect(screen.queryByText('Alpha Tours')).toBeNull();
    await advance(300);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(listSuppliersMock).toHaveBeenCalledTimes(3);
    expect(listSuppliersMock.mock.calls[2][0]).toMatchObject({ q: 'a', page: 1 });
    expect(screen.getByText('Couldn’t load partners')).toBeTruthy();
    expect(screen.queryByText('Alpha Tours')).toBeNull();
    expect(screen.queryByText(/Couldn’t load more partners/)).toBeNull();
  });
});

describe('U3 public contact wording and adapter', () => {
  it('does not claim there are no contact details when only email or social profiles exist, and exposes neither', async () => {
    listSuppliersMock.mockImplementation(() => Promise.resolve(pageOf([
      mk('m1', 'Mail Only Lodge', { officialWebsite: '', publicContactMethods: { phone: [], whatsapp: [], email: ['private-mail@example.invalid'] } }),
      mk('m2', 'Social Only Lodge', { officialWebsite: '', publicContactMethods: { phone: [], whatsapp: [], email: [] }, publicSocialProfiles: [{ platform: 'facebook', url: 'https://social.example.invalid/profile' }] }),
    ])));
    await open('/partners');
    const mailCard = (await screen.findByText('Mail Only Lodge')).closest('.partner-card');
    const socialCard = screen.getByText('Social Only Lodge').closest('.partner-card');
    expect(within(mailCard).getByText('No website, phone or WhatsApp number listed publicly.')).toBeTruthy();
    expect(within(socialCard).getByText('No website, phone or WhatsApp number listed publicly.')).toBeTruthy();
    expect(screen.queryByText('No public contact details listed yet.')).toBeNull();
    expect(document.body.textContent.includes('private-mail@example.invalid')).toBe(false);
    expect(document.body.textContent.includes('social.example.invalid')).toBe(false);
    expect(within(mailCard).getByRole('button', { name: /Send enquiry/ })).toBeTruthy();
  });

  it('the real suppliers adapter forwards the AbortSignal to apiFetch', async () => {
    const actual = await vi.importActual('./services/api/suppliers.js');
    apiFetchMock.mockImplementation(() => Promise.resolve({ items: [], pagination: null }));
    const ctl = new AbortController();
    await actual.listSuppliers({ businessType: 'accommodation', q: 'lodge', page: 2, limit: 20, signal: ctl.signal });
    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = apiFetchMock.mock.calls[0];
    expect(url).toContain('/suppliers?');
    expect(url).toContain('businessType=accommodation');
    expect(url).toContain('q=lodge');
    expect(url).toContain('page=2');
    expect(options.signal).toBe(ctl.signal);
    await actual.getSupplier('abc', { signal: ctl.signal });
    const [detailUrl, detailOptions] = apiFetchMock.mock.calls[1];
    expect(detailUrl).toBe('/suppliers/abc');
    expect(detailOptions.signal).toBe(ctl.signal);
  });
});

describe('U3 browse surfaces keep copy, URL state and honesty', () => {
  it('Explore keeps its exact H1 and persists the sort option in the URL', async () => {
    await open('/explore');
    expect(await screen.findByRole('heading', { level: 1, name: 'Find your place in Pakistan' })).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: /Sort by/ }), { target: { value: 'name' } });
    await waitFor(() => expect(window.location.search).toContain('sort=name'));
  });

  it('Packages keeps its exact H1, region filter group and no invented booking or nightly wording', async () => {
    await open('/packages');
    expect(await screen.findByRole('heading', { level: 1, name: 'Published starting rates' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Filter by region' })).toBeTruthy();
    expect(document.body.textContent.includes('/night')).toBe(false);
    expect(/book now/i.test(document.body.textContent)).toBe(false);
  });

  it('Stories keeps its exact H1 and writes the chosen category to the URL', async () => {
    await open('/stories');
    expect(await screen.findByRole('heading', { level: 1, name: 'Heritage, food, festivals and the open road' })).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Story categories' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(1);
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(window.location.search).toContain('category='));
  });
});
