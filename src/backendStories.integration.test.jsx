import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './main.jsx';
import { DESTINATIONS } from './data/destinations.js';
import { TOUR_PACKAGES } from './data/packages.js';
import { STORIES } from './data/stories.js';
import { fetchAllDestinations } from './services/api/destinations.js';
import { fetchAllPackages } from './services/api/packages.js';
vi.mock('./services/api/destinations.js', () => ({ fetchAllDestinations: vi.fn() }));
vi.mock('./services/api/packages.js', () => ({ fetchAllPackages: vi.fn() }));
vi.mock('./services/api/auth.js', () => ({ getCurrentUser: () => Promise.resolve(null) }));
const original = { destinations:[...DESTINATIONS], packages:[...TOUR_PACKAGES], stories:[...STORIES] };
const live = {slug:'db-editorial-story',title:'Live DB Editorial',category:'food',destinationSlugs:['hunza'],dek:'A new published entry',sections:[{heading:'Live section',body:'Content from MongoDB API.'}],isPublished:true,featured:true,authorName:'Editorial team',coverImage:{url:'/images/story.webp',alt:'Cover'}};
let records;
beforeEach(() => {
  records=[live]; localStorage.clear(); vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
  vi.mocked(fetchAllDestinations).mockResolvedValue(original.destinations);
  vi.mocked(fetchAllPackages).mockResolvedValue(original.packages);
  vi.stubGlobal('fetch',vi.fn(async url => {
    if(!String(url).includes('/stories?'))throw new Error('Unexpected network');
    return {ok:true,status:200,json:async()=>({success:true,data:{items:records,pagination:{totalPages:1}}})};
  }));
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  STORIES.splice(0,STORIES.length,...original.stories); DESTINATIONS.splice(0,DESTINATIONS.length,...original.destinations); TOUR_PACKAGES.splice(0,TOUR_PACKAGES.length,...original.packages);
  window.history.replaceState({},'','/'); localStorage.clear();
});
const route=path=>act(()=>{window.history.pushState({},'',path);window.dispatchEvent(new PopStateEvent('popstate'));});
describe('Live public story integration',()=>{
  it('renders API data, navigates by slug and drops a withdrawn story once the catalogue has aged',async()=>{
    let now=Date.now(); vi.spyOn(Date,'now').mockImplementation(()=>now);
    window.history.replaceState({},'','/stories');
    render(<App />);
    const link=await screen.findByRole('link',{name:'Live DB Editorial'});
    expect(screen.queryByText(original.stories[0].title)).toBeNull();
    fireEvent.click(link);
    await screen.findByRole('heading',{name:'Live DB Editorial',level:1});
    expect(screen.getByText('Content from MongoDB API.')).toBeTruthy();
    expect(document.querySelector('link[rel="canonical"]').getAttribute('href')).toContain('/stories/db-editorial-story');
    records=[];
    // Within the same few minutes a page turn uses the catalogue already loaded, with no loader and no new request.
    const calls=vi.mocked(fetch).mock.calls.length;
    route('/stories');
    expect(await screen.findByRole('link',{name:'Live DB Editorial'})).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls);
    now+=6*60*1000;
    route('/explore');
    route('/stories');
    await screen.findByText('No stories match');
    expect(screen.queryByRole('link',{name:'Live DB Editorial'})).toBeNull();
    route('/stories/db-editorial-story');
    await screen.findByRole('heading',{name:/this trail doesn.t lead anywhere/i});
    await waitFor(()=>expect(document.querySelector('meta[name="robots"]')?.content).toBe('noindex'));
  });
});
