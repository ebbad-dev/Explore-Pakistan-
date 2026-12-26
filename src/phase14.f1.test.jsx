import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './main.jsx';
import { hydrateAppData } from './services/api/hydrateAppData.js';
import { sendConciergeMessage } from './services/api/concierge.js';
import { getCurrentUser } from './services/api/auth.js';
import { fetchAllDestinations } from './services/api/destinations.js';
import { fetchAllPackages } from './services/api/packages.js';
import { DESTINATIONS } from './data/destinations.js';
import { TOUR_PACKAGES } from './data/packages.js';
import { STORIES } from './data/stories.js';

vi.mock('./services/api/hydrateAppData.js', () => ({ hydrateAppData: vi.fn() }));
vi.mock('./services/api/concierge.js', () => ({ sendConciergeMessage: vi.fn() }));
vi.mock('./services/api/auth.js', () => ({ getCurrentUser: vi.fn() }));
vi.mock('./services/api/destinations.js', () => ({ fetchAllDestinations: vi.fn() }));
vi.mock('./services/api/packages.js', () => ({ fetchAllPackages: vi.fn() }));

const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
const href=window.location.href,state=window.history.state;
let auth,catalog,stored;
const home=()=>screen.getByRole('heading',{level:1,name:'Explore Pakistan'});
const search=()=>screen.getByRole('button',{name:'Search destinations and stories'});
const concierge=()=>screen.getByRole('button',{name:'Plan with the concierge'});
const packages=()=>document.querySelector('.pkg-card');
const go=path=>act(()=>{window.history.pushState({},'',path);window.dispatchEvent(new PopStateEvent('popstate'));});
function at(path='/'){window.history.pushState({},'',path);return render(<App/>);}
const settle=async d=>{await act(async()=>{d.resolve(null);await d.promise;});};
beforeEach(()=>{
  stored=Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]));localStorage.clear();
  vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
  vi.spyOn(console,'error').mockImplementation(()=>{});
  vi.stubGlobal('fetch',vi.fn(()=>Promise.reject(new Error('Unexpected network'))));
  vi.stubGlobal('matchMedia',vi.fn(media=>({matches:false,media,onchange:null,addListener:vi.fn(),removeListener:vi.fn(),addEventListener:vi.fn(),removeEventListener:vi.fn()})));
  auth=defer();catalog=defer();
  vi.mocked(getCurrentUser).mockReset().mockImplementation(()=>auth.promise);
  vi.mocked(hydrateAppData).mockReset().mockImplementation(()=>catalog.promise);
  vi.mocked(fetchAllDestinations).mockReset();vi.mocked(fetchAllPackages).mockReset();vi.mocked(sendConciergeMessage).mockReset();
});
afterEach(()=>{cleanup();vi.useRealTimers();localStorage.clear();Object.entries(stored).forEach(([k,v])=>localStorage.setItem(k,v));window.history.replaceState(state,'',href);vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('F1 shell-first catalogue gate',()=>{
  it('renders the real hero and navigation before either unresolved request, no prices or mutable actions',()=>{
    at();expect(home()).toBeTruthy();expect(document.querySelector('.hero__poster')).toBeTruthy();
    expect(screen.getByText('Live tour rates are loading.',{exact:false})).toBeTruthy();
    expect(packages()).toBeNull();expect(document.querySelector('.dest-card')).toBeNull();
    expect(search().disabled).toBe(true);expect(concierge().disabled).toBe(true);
    expect(within(document.querySelector('.site-header__actions')).getByRole('link',{name:'Account',exact:true})).toBeTruthy();
    expect(screen.queryByRole('button',{name:/Ask the concierge/})).toBeNull();
    expect(document.querySelectorAll('#main h1').length).toBe(1);
  });
  it('does not expose catalogue cards until session restoration also finishes, retains the same hero',async()=>{
    at();const first=home();const field=screen.getByRole('textbox',{name:'Search destinations'});
    fireEvent.change(field,{target:{value:'lakes'}});await settle(catalog);
    expect(home()).toBe(first);expect(packages()).toBeNull();expect(search().disabled).toBe(true);
    await settle(auth);await waitFor(()=>expect(packages()).toBeTruthy());
    expect(home()).toBe(first);expect(screen.getByRole('textbox',{name:'Search destinations'})).toBe(field);
    expect(field.value).toBe('lakes');expect(search().disabled).toBe(false);expect(concierge().disabled).toBe(false);
  });
  it('waits for catalogue after guest session resolves, then enables real search',async()=>{
    at();await settle(auth);expect(packages()).toBeNull();
    expect(search().disabled).toBe(true);expect(screen.getByRole('link',{name:'Sign in or create a profile'})).toBeTruthy();
    await settle(catalog);await waitFor(()=>expect(search().disabled).toBe(false));
    fireEvent.click(search());expect(await screen.findByRole('combobox',{name:'Search'})).toBeTruthy();
  });
  it('retains the hero on catalogue failure and retries without displaying bundled prices',async()=>{
    const retry=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>retry.promise);
    at();const first=home();await settle(auth);
    await act(async()=>{catalog.reject(new Error('offline fixture'));try{await catalog.promise}catch{}});
    expect(await screen.findByText(/Couldn.t load the travel catalogue/)).toBeTruthy();
    expect(home()).toBe(first);expect(packages()).toBeNull();expect(search().disabled).toBe(true);
    const retryButton=screen.getByRole('button',{name:'Try again'});retryButton.focus();fireEvent.click(retryButton);
    expect(document.activeElement).toBe(document.getElementById('main'));
    expect(vi.mocked(hydrateAppData).mock.calls[0][0].signal.aborted).toBe(true);
    expect(screen.getByText('Live tour rates are loading.',{exact:false})).toBeTruthy();
    await settle(retry);await waitFor(()=>expect(packages()).toBeTruthy());expect(home()).toBe(first);
  });
  it('keeps direct package routes gated and never renders bundled package rates',async()=>{
    at('/packages');await settle(auth);
    expect(screen.getByText('Live tour rates are loading.',{exact:false})).toBeTruthy();expect(packages()).toBeNull();
    await settle(catalog);await waitFor(()=>expect(packages()).toBeTruthy());
  });
  it('cancels the obsolete route request and ignores its late settlement',async()=>{
    const next=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>next.promise);
    at();await settle(auth);go('/packages');expect(vi.mocked(hydrateAppData).mock.calls[0][0].signal.aborted).toBe(true);
    expect(packages()).toBeNull();expect(search().disabled).toBe(true);
    await settle(next);await waitFor(()=>expect(packages()).toBeTruthy());const card=packages();
    await settle(catalog);expect(packages()).toBe(card);expect(search().disabled).toBe(false);
  });
  it('does not publish obsolete live arrays even if all three API promises finish despite abort',async()=>{
    const real=await vi.importActual('./services/api/hydrateAppData.js'),d=defer(),p=defer(),s=defer(),controller=new AbortController();
    const before=[...DESTINATIONS],beforeP=[...TOUR_PACKAGES],beforeS=[...STORIES];
    vi.mocked(fetchAllDestinations).mockReturnValueOnce(d.promise);vi.mocked(fetchAllPackages).mockReturnValueOnce(p.promise);vi.stubGlobal('fetch',vi.fn(()=>s.promise));
    const result=real.hydrateAppData({signal:controller.signal});const rejection=expect(result).rejects.toMatchObject({name:'AbortError'});
    expect(fetchAllDestinations).toHaveBeenCalledWith({signal:controller.signal});expect(fetchAllPackages).toHaveBeenCalledWith({signal:controller.signal});
    expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);controller.abort();d.resolve([{id:'stale'}]);p.resolve([{id:'stale-package'}]);s.resolve({ok:true,status:200,json:async()=>({success:true,data:{items:[{slug:'stale-story',title:'Stale',isPublished:true,sections:[]}],pagination:{totalPages:1}}})});await rejection;
    expect(DESTINATIONS).toEqual(before);expect(TOUR_PACKAGES).toEqual(beforeP);expect(STORIES).toEqual(beforeS);
  });
  it('surfaces an unexpected AbortError from an unaborted catalogue request',async()=>{
    const next=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>next.promise);
    at();await settle(auth);
    const signal=vi.mocked(hydrateAppData).mock.calls[0][0].signal;expect(signal.aborted).toBe(false);
    await act(async()=>{catalog.reject(new DOMException('foreign abort','AbortError'));try{await catalog.promise}catch{}});
    expect(screen.getByRole('alert')).toBeTruthy();expect(packages()).toBeNull();expect(home()).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Try again'}));await settle(next);await waitFor(()=>expect(packages()).toBeTruthy());
  });
  it('retains the established guest fallback after session restore rejects',async()=>{
    at();await settle(catalog);
    await act(async()=>{auth.reject(new Error('session offline'));try{await auth.promise}catch{}});
    await waitFor(()=>expect(packages()).toBeTruthy());expect(screen.getByRole('link',{name:'Sign in or create a profile'})).toBeTruthy();
  });
  it('bounds hanging auth and ignores a later success without granting signed-in UI',async()=>{
    vi.useFakeTimers();at();await settle(catalog);expect(packages()).toBeNull();
    const signal=vi.mocked(getCurrentUser).mock.calls[0][0].signal;
    await act(async()=>{await vi.advanceTimersByTimeAsync(10000)});
    expect(signal.aborted).toBe(true);expect(packages()).toBeTruthy();expect(screen.getByRole('link',{name:'Sign in or create a profile'})).toBeTruthy();
    await act(async()=>{auth.resolve({id:'late-fixture-user',name:'Late fixture'});await auth.promise});
    expect(screen.getByRole('link',{name:'Sign in or create a profile'})).toBeTruthy();expect(screen.queryByRole('link',{name:'Account: Late fixture'})).toBeNull();
  });
  it('bounds a hanging catalogue, retries, and ignores late settlement after retry is ready',async()=>{
    vi.useFakeTimers();const next=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>next.promise);
    at();await settle(auth);const signal=vi.mocked(hydrateAppData).mock.calls[0][0].signal;
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000)});
    expect(signal.aborted).toBe(true);expect(screen.getByRole('alert')).toBeTruthy();expect(packages()).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Try again'}));await settle(next);
    const card=packages();expect(card).toBeTruthy();await settle(catalog);expect(packages()).toBe(card);
  });
  it('turns the page at once on the catalogue already loaded, without asking for it again',async()=>{
    at();await settle(auth);await settle(catalog);await waitFor(()=>expect(packages()).toBeTruthy());
    go('/packages');expect(packages()).toBeTruthy();expect(screen.queryByText('Live tour rates are loading.',{exact:false})).toBeNull();
    go('/explore');go('/packages');expect(packages()).toBeTruthy();expect(hydrateAppData).toHaveBeenCalledTimes(1);
  });
  it('refreshes an aged catalogue quietly behind the page, and keeps it if the refresh fails',async()=>{
    const next=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>next.promise);
    at();await settle(auth);await settle(catalog);await waitFor(()=>expect(packages()).toBeTruthy());
    const now=Date.now();vi.spyOn(Date,'now').mockImplementation(()=>now+6*60*1000);
    go('/packages');expect(hydrateAppData).toHaveBeenCalledTimes(2);expect(packages()).toBeTruthy();
    await act(async()=>{next.reject(new Error('offline fixture'));try{await next.promise}catch{}});
    expect(packages()).toBeTruthy();expect(screen.queryByText(/Couldn.t load the travel catalogue/)).toBeNull();
  });
  it('preserves the open concierge draft, dialog and launcher across a route change, with its rates still live',async()=>{
    vi.mocked(sendConciergeMessage).mockResolvedValue({reply:'Fixture plan',itinerary:{title:'Fixture Hunza itinerary',durationDays:1,travelerCount:2,destinationSlugs:['hunza'],days:[{id:'fixture-day',dayNumber:1,notes:'Fixture day',stops:[]}],budget:null}});
    at();await settle(auth);await settle(catalog);await waitFor(()=>expect(packages()).toBeTruthy());
    const launcher=screen.getByRole('button',{name:/Ask the concierge/});fireEvent.click(launcher);
    const field=await screen.findByLabelText('Message the concierge');fireEvent.change(field,{target:{value:'Fixture question'}});fireEvent.click(screen.getByLabelText('Send'));
    await screen.findByText('Fixture plan');const mini=document.querySelector('.mini-card__body .muted');expect(mini.textContent).toMatch(/tours from/i);
    fireEvent.change(field,{target:{value:'Draft kept through refresh'}});field.focus();go('/packages');
    expect(screen.getByLabelText('Message the concierge')).toBe(field);expect(field.value).toBe('Draft kept through refresh');expect(document.activeElement).toBe(field);
    expect(screen.getByRole('button',{name:/Ask the concierge/})).toBe(launcher);expect(search().disabled).toBe(false);
    await waitFor(()=>expect(packages()).toBeTruthy());expect(mini.textContent).toMatch(/tours from/i);expect(field.value).toBe('Draft kept through refresh');
  });
  it('keeps the open search and recomputes results from the refreshed live catalogue',async()=>{
    const next=defer();vi.mocked(hydrateAppData).mockImplementationOnce(()=>catalog.promise).mockImplementationOnce(()=>next.promise);
    at();await settle(auth);await settle(catalog);await waitFor(()=>expect(search().disabled).toBe(false));fireEvent.click(search());
    const field=await screen.findByRole('combobox',{name:'Search'});fireEvent.change(field,{target:{value:'Unique refreshed fixture valley'}});field.focus();
    const results=()=>within(screen.getByRole('listbox',{name:'Search results'}));
    expect(results().queryByRole('option',{name:/Unique refreshed fixture valley/})).toBeNull();
    const now=Date.now();vi.spyOn(Date,'now').mockImplementation(()=>now+6*60*1000);go('/packages');
    expect(results().queryByRole('option',{name:/Unique refreshed fixture valley/})).toBeNull();
    expect(screen.getByRole('combobox',{name:'Search'})).toBe(field);expect(search().disabled).toBe(false);
    const index=DESTINATIONS.findIndex(d=>d.id==='hunza'),old=DESTINATIONS[index];expect(old).toBeTruthy();
    try{
      DESTINATIONS[index]={...old,name:'Unique refreshed fixture valley'};await settle(next);await waitFor(()=>expect(results().getByRole('option',{name:/Unique refreshed fixture valley/})).toBeTruthy());
      expect(field.value).toBe('Unique refreshed fixture valley');expect(screen.getByRole('combobox',{name:'Search'})).toBe(field);
    }finally{DESTINATIONS[index]=old;}
  });
});
