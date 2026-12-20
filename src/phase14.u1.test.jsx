import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './main.jsx';

vi.mock('./services/api/hydrateAppData.js', () => ({hydrateAppData: () => Promise.resolve({destinationCount:0,packageCount:0})}));
vi.mock('./services/api/auth.js', () => ({getCurrentUser: () => Promise.resolve(null)}));
vi.mock('./services/api/reviews.js', () => ({
  fetchDestinationReviews: () => Promise.resolve({items:[],pagination:{page:1,limit:10,totalItems:0,totalPages:1},summary:{average:null,count:0,distribution:{1:0,2:0,3:0,4:0,5:0}}}),
  listMyReviews: () => Promise.resolve({items:[]}), findMyReviewForDestination: () => Promise.resolve(null),
  createReview: vi.fn(), updateReview: vi.fn(), deleteReview: vi.fn(),
}));
const originalUrl=window.location.href, originalState=window.history.state;
let store, restored;
const property=(obj,key,value)=>{const prev=Object.getOwnPropertyDescriptor(obj,key);Object.defineProperty(obj,key,{configurable:true,writable:true,value});restored.push(()=>prev?Object.defineProperty(obj,key,prev):delete obj[key]);};
beforeEach(()=>{
  store=Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]));localStorage.clear();restored=[];
  vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
  vi.stubGlobal('fetch',vi.fn(()=>Promise.reject(new Error('Unmapped test request'))));
  vi.stubGlobal('matchMedia',vi.fn(media=>({matches:false,media,onchange:null,addListener:vi.fn(),removeListener:vi.fn(),addEventListener:vi.fn(),removeEventListener:vi.fn(),dispatchEvent:vi.fn()})));
});
afterEach(()=>{
  cleanup();restored.reverse().forEach(f=>f());
  localStorage.clear();Object.entries(store).forEach(([k,v])=>localStorage.setItem(k,v));
  window.history.replaceState(originalState,'',originalUrl);vi.restoreAllMocks();vi.unstubAllGlobals();
});
const bar=()=>screen.getByRole('group',{name:'Destination actions'});
const button=name=>within(bar()).getByRole('button',{name});
const more=()=>button(/^More/);
const panel=()=>document.getElementById(more().getAttribute('aria-controls'));
function openMore(){fireEvent.click(more());expect(more().getAttribute('aria-expanded')).toBe('true');expect(panel().hidden).toBe(false);}
const secondary=name=>within(panel()).getByRole('button',{name});
const speech=()=>{const synth={speak:vi.fn(),cancel:vi.fn()};property(window,'speechSynthesis',synth);property(window,'SpeechSynthesisUtterance',function U(t){this.text=t;});return synth;};
async function renderDestination(){window.history.pushState({},'','/destinations/hunza');render(<App/>);await screen.findByRole('heading',{level:1,name:'Hunza Valley'});await screen.findByText('No reviews yet');}
describe('U1 destination actions',()=>{
  it('keeps primary actions visible and secondary actions hidden, with facts before the story',async()=>{
    speech();await renderDestination();
    for(const n of ['Save','Compare','Listen','Add to trip'])expect(button(n)).toBeTruthy();
    expect(more().getAttribute('aria-expanded')).toBe('false');expect(panel().hidden).toBe(true);expect(bar().classList.contains('no-print')).toBe(true);
    const facts=screen.getByRole('complementary',{name:'Key facts'}),overview=screen.getByRole('heading',{name:'Overview'});
    expect(facts.compareDocumentPosition(overview)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(facts).getByText('At a glance')).toBeTruthy();
    openMore();for(const n of ['Add to collection','Mark visited','Share','Print'])expect(secondary(n)).toBeTruthy();
  });
  it('Escape closes More and returns focus to its toggle without consuming the event',async()=>{
    await renderDestination();openMore();secondary('Share').focus();expect(fireEvent.keyDown(document.activeElement,{key:'Escape'})).toBe(true);
    expect(more().getAttribute('aria-expanded')).toBe('false');expect(document.activeElement).toBe(more());
  });
  it('dismisses on outside pointer and focus without trapping or stealing focus',async()=>{
    await renderDestination();openMore();fireEvent.pointerDown(screen.getByRole('heading',{level:1}));expect(panel().hidden).toBe(true);
    openMore();const target=button('Add to trip');target.focus();await waitFor(()=>expect(panel().hidden).toBe(true));expect(document.activeElement).toBe(target);
  });
  it('retains Save, Compare and visited toggles and collapsed visited state',async()=>{
    await renderDestination();fireEvent.click(button('Save'));expect(button('Saved').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Compare'));expect(button('In comparison').getAttribute('aria-pressed')).toBe('true');
    openMore();fireEvent.click(secondary('Mark visited'));expect(panel().hidden).toBe(true);expect(more().textContent).toContain('marked visited');
    openMore();expect(secondary('Visited').getAttribute('aria-pressed')).toBe('true');fireEvent.click(secondary('Visited'));expect(more().textContent).not.toContain('marked visited');
  });
  it('invokes native printing and restores focus',async()=>{
    const print=vi.spyOn(window,'print').mockImplementation(()=>{});await renderDestination();openMore();fireEvent.click(secondary('Print'));
    expect(print).toHaveBeenCalledTimes(1);expect(panel().hidden).toBe(true);expect(document.activeElement).toBe(more());
  });
  it('retains native Share and clipboard fallback',async()=>{
    const share=vi.fn().mockResolvedValue(undefined),copy=vi.fn().mockResolvedValue(undefined);property(navigator,'share',share);property(navigator,'clipboard',{writeText:copy});
    await renderDestination();openMore();fireEvent.click(secondary('Share'));await waitFor(()=>expect(share).toHaveBeenCalledWith({title:'Hunza Valley',url:window.location.href}));
    property(navigator,'share',undefined);openMore();fireEvent.click(secondary('Share'));await waitFor(()=>expect(copy).toHaveBeenCalledWith(window.location.href));
  });
  it('opens collection picker then restores focus to visible More on close',async()=>{
    await renderDestination();openMore();fireEvent.click(secondary('Add to collection'));
    const dialog=await screen.findByRole('dialog',{name:/Save Hunza Valley to a collection/i});expect(panel().hidden).toBe(true);
    await waitFor(()=>expect(dialog.contains(document.activeElement)).toBe(true));fireEvent.keyDown(document.activeElement,{key:'Escape'});
    await waitFor(()=>expect(screen.queryByRole('dialog',{name:/Save Hunza Valley/i})).toBeNull());await waitFor(()=>expect(document.activeElement).toBe(more()));
  });
  it('retains trip picker action',async()=>{
    await renderDestination();fireEvent.click(button('Add to trip'));const dialog=await screen.findByRole('dialog',{name:'Add to a trip'});expect(within(dialog).getByText('Hunza Valley')).toBeTruthy();
  });
  it('resets More on a new destination route',async()=>{
    await renderDestination();openMore();window.history.pushState({},'','/destinations/skardu');fireEvent.popState(window);
    await screen.findByRole('heading',{level:1,name:/Skardu/i});expect(panel().hidden).toBe(true);
  });
  it('preserves narration and transcript while More opens and closes',async()=>{
    const synth=speech();await renderDestination();fireEvent.click(button('Listen'));const transcript=screen.getByRole('region',{name:/Transcript: Hunza Valley/i}),cancels=synth.cancel.mock.calls.length;
    expect(synth.speak).toHaveBeenCalledTimes(1);openMore();more().focus();fireEvent.keyDown(more(),{key:'Escape'});
    expect(screen.getByRole('region',{name:/Transcript: Hunza Valley/i})).toBe(transcript);expect(synth.cancel.mock.calls.length).toBe(cancels);fireEvent.click(button('Stop reading'));expect(synth.cancel.mock.calls.length).toBeGreaterThan(cancels);
  });
  it('keeps the seven other actions when speech is unsupported',async()=>{
    const prev=Object.getOwnPropertyDescriptor(window,'speechSynthesis');if(prev?.configurable){delete window.speechSynthesis;restored.push(()=>Object.defineProperty(window,'speechSynthesis',prev));}
    const u=Object.getOwnPropertyDescriptor(window,'SpeechSynthesisUtterance');if(u?.configurable){delete window.SpeechSynthesisUtterance;restored.push(()=>Object.defineProperty(window,'SpeechSynthesisUtterance',u));}
    await renderDestination();expect(within(bar()).queryByRole('button',{name:'Listen'})).toBeNull();for(const n of ['Save','Compare','Add to trip'])expect(button(n)).toBeTruthy();openMore();expect(within(panel()).getAllByRole('button')).toHaveLength(4);
  });
});