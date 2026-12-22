import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchAllStories, normalizeStory, safeStoryCoverUrl, selectHomeStories } from './stories.js';
const fixture = { slug:'db-story', title:'Database story', category:'food', destinationSlugs:['hunza'], sections:[{heading:'One',body:'Text'}], isPublished:true, featured:true, coverImage:{url:'/images/story.webp',alt:'Story cover'} };
afterEach(() => vi.unstubAllGlobals());
describe('Published stories API', () => {
  it('normalizes live content, cover metadata and editorial flags', () => {
    expect(normalizeStory(fixture)).toMatchObject({id:'db-story',destinationIds:['hunza'],featured:true,coverImage:{path:'/images/story.webp',alt:'Story cover'}});
    expect(() => normalizeStory({...fixture,isPublished:false})).toThrow();
  });
  it('rejects unsafe cover URLs', () => {
    for (const value of ['javascript:alert(1)','http://example.com/x','//example.com/x','https://user:pass@example.com/x','data:image/png,xx']) expect(safeStoryCoverUrl(value)).toBeNull();
    expect(safeStoryCoverUrl('https://example.com/x.webp')).toBe('https://example.com/x.webp');
  });
  it('paginates published stories and rejects duplicate slugs', async () => {
    const envelope = data => ({ok:true,status:200,json:async()=>({success:true,data})});
    const fetch = vi.fn().mockResolvedValueOnce(envelope({items:[fixture],pagination:{totalPages:2}})).mockResolvedValueOnce(envelope({items:[{...fixture,slug:'second'}],pagination:{totalPages:2}}));
    vi.stubGlobal('fetch',fetch);
    expect((await fetchAllStories()).map(s=>s.id)).toEqual(['db-story','second']);
    expect(fetch.mock.calls[1][0]).toContain('/stories?page=2');
    fetch.mockResolvedValue(envelope({items:[fixture,fixture],pagination:{totalPages:1}}));
    await expect(fetchAllStories()).rejects.toThrow('Duplicate story');
  });
  it('prioritizes database featured items and safely handles zero or one story', () => {
    expect(selectHomeStories([])).toEqual([]);
    expect(selectHomeStories([{id:'only'}])).toEqual([{id:'only'}]);
    expect(selectHomeStories([{id:'lahore-walled-city-after-dark'},{id:'new',featured:true}]).map(x=>x.id)).toEqual(['new','lahore-walled-city-after-dark']);
  });
});
