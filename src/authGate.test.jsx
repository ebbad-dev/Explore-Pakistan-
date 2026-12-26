import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

// The rest of the suite runs with the gate off (vitest.config.js); these tests put it back in front of the site.
vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const DEMO_USER = { id: 'demo', name: 'Demo traveller', email: 'demo@explorepakistan.example', createdAt: new Date().toISOString(), emailVerified: true, role: 'traveler' };
const DEMO_ADMIN = { id: 'admin', name: 'Demo administrator', email: 'admin@explorepakistan.example', createdAt: new Date().toISOString(), emailVerified: true, role: 'admin' };

async function mount(path, { user = null, session, login } = {}) {
  vi.resetModules();
  vi.doMock('./services/api/auth.js', () => ({
    getCurrentUser: () => session || Promise.resolve(user),
    googleStatus: () => Promise.resolve({ enabled: false }),
    googleSignInUrl: () => '/api/v1/auth/google/start',
    login: login || vi.fn(() => Promise.resolve(DEMO_USER)),
    logout: vi.fn(() => Promise.resolve()),
  }));
  const { App } = await import('./main.jsx');
  window.history.pushState({}, '', path);
  render(<App />);
}

const drawer = () => screen.getByRole('dialog', { name: 'Welcome aboard' });
// The right-edge tab (the hero and the finale carry their own Sign in buttons too).
const signInTab = () => waitFor(() => { const tab = document.querySelector('.board-tab--signin'); expect(tab).toBeTruthy(); return tab; });

const HINT = 'explorePakistan:v1:session:hint';
beforeEach(() => { vi.stubEnv('VITE_AUTH_GATE', 'on'); window.localStorage.removeItem(HINT); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.resetModules(); });

describe('The way in', () => {
  it('gives a signed-out visitor the landing with two boarding tabs and no site menu', async () => {
    await mount('/');
    expect((await signInTab()).textContent).toMatch(/Sign in/);
    expect(document.querySelector('.board-tab--register').textContent).toMatch(/Create account/);
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: /Watch one trip come together/ })).toBeTruthy();
  });

  it('opens the drawer from a tab, and any other page asked for opens with the drawer already out', async () => {
    await mount('/');
    fireEvent.click(await signInTab());
    expect(await screen.findByRole('heading', { name: 'Welcome aboard' })).toBeTruthy();
    cleanup();
    await mount('/explore');
    expect(await screen.findByRole('heading', { name: 'Welcome aboard' })).toBeTruthy();
    expect(document.title).toMatch(/Sign in/);
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('checks the ticket quietly while the session loads, so a signed-in visitor never sees the gate flash', async () => {
    window.localStorage.setItem(HINT, 'true');
    await mount('/', { session: new Promise(() => {}) });
    expect(screen.getByText(/Checking your ticket/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Welcome aboard' })).toBeNull();
    cleanup();
    window.localStorage.removeItem(HINT);
    await mount('/explore', { session: new Promise(() => {}) });
    expect(screen.getByText(/Checking your ticket/)).toBeTruthy();
  });

  it('opens the front page at once for a newcomer, without waiting on a slow session check', async () => {
    await mount('/', { session: new Promise(() => {}) });
    expect(screen.queryByText(/Checking your ticket/)).toBeNull();
    expect((await signInTab()).textContent).toMatch(/Sign in/);
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('lets a signed-in visitor straight through, with the full menu', async () => {
    await mount('/faq', { user: DEMO_USER });
    await waitFor(() => expect(screen.queryByText(/Checking your ticket/)).toBeNull());
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Welcome aboard' })).toBeNull();
  });

  it('keeps the photo credits open without signing in', async () => {
    await mount('/credits');
    await waitFor(() => expect(screen.queryByText(/Checking your ticket/)).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Welcome aboard' })).toBeNull();
  });

  it('fills in the demo traveller, signs in and opens the page that was asked for', async () => {
    let finish;
    const login = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    await mount('/explore', { login });
    await screen.findByRole('heading', { name: 'Welcome aboard' });
    const demo = within(drawer()).getByRole('group', { name: 'Fill in a demo account' });
    expect(within(demo).getByText('demo@explorepakistan.example')).toBeTruthy();
    expect(within(demo).getByText('DemoTraveller2026')).toBeTruthy();
    fireEvent.click(within(demo).getByRole('button', { name: /Traveller/ }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'demo@explorepakistan.example', password: 'DemoTraveller2026' }));
    // The button really types the account into the form before it signs in.
    expect(within(drawer()).getByLabelText('Email').value).toBe('demo@explorepakistan.example');
    expect(within(drawer()).getByLabelText(/^Password/).value).toBe('DemoTraveller2026');
    finish(DEMO_USER);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Welcome aboard' })).toBeNull());
    expect(window.location.pathname).toBe('/explore');
  });

  it('signs the demo administrator in and goes to the control room', async () => {
    const login = vi.fn(() => Promise.resolve(DEMO_ADMIN));
    await mount('/', { login });
    fireEvent.click(await signInTab());
    await screen.findByRole('heading', { name: 'Welcome aboard' });
    const demo = within(drawer()).getByRole('group', { name: 'Fill in a demo account' });
    expect(within(demo).getByText('admin@explorepakistan.example')).toBeTruthy();
    fireEvent.click(within(demo).getByRole('button', { name: /Administrator/ }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'admin@explorepakistan.example', password: 'DemoAdmin2026' }));
    await waitFor(() => expect(window.location.pathname).toBe('/admin'));
  });

  it('keeps the visitor in the drawer with a readable error when sign-in fails', async () => {
    const login = vi.fn(() => Promise.reject(new Error('offline')));
    await mount('/explore', { login });
    await screen.findByRole('heading', { name: 'Welcome aboard' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'wrong-password' } });
    fireEvent.click(within(drawer()).getByRole('button', { name: /^Sign in/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Something went wrong. Please try again.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Welcome aboard' })).toBeTruthy();
  });
});
