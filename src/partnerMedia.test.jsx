import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import PARTNERS from './data/partner-media.json';
import { partnerMedia, allCreditedMedia } from './utils/media.js';

vi.mock('./services/api/hydrateAppData.js', () => ({
  hydrateAppData: () => Promise.resolve({ destinationCount: 0, packageCount: 0 }),
}));

const listing = (canonicalName, businessType) => ({
  _id: canonicalName, canonicalName, businessType, location: { province: 'Gilgit-Baltistan', district: 'Shigar', locality: 'Shigar' },
  publicContactMethods: { phone: [], whatsapp: [], email: [] }, officialWebsite: '', publicSocialProfiles: [],
  identityStatus: 'partially_corroborated', governmentRegistrationStatus: 'not_checked', licenceStatus: 'not_checked', licenceIdentifiers: [], partnershipStatus: 'no_agreement',
});
vi.mock('./services/api/suppliers.js', () => ({
  listSuppliers: () => Promise.resolve({
    items: [listing('Serena Shigar Fort', 'accommodation'), listing('Bookme', 'travel_agency'), listing('Nobody Tours', 'travel_agency')],
    pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
  }),
  getSupplier: vi.fn(),
}));

afterEach(cleanup);

const root = path.resolve(__dirname, '..');
const seedSource = fs.readFileSync(path.join(root, 'server/src/services/directorySeed.js'), 'utf8');
const entries = Object.entries(PARTNERS.partners);

describe('directory listing photos', () => {
  it('are freely licensed Commons photos with a named author, a caption and files on disk', () => {
    const photos = entries.filter(([, img]) => !img.isGenerated);
    expect(photos.length).toBeGreaterThan(15);
    for (const [name, img] of photos) {
      expect(img.approved, name).toBe(true);
      expect(img.license, name).toMatch(/^CC BY-SA [234]\.0$/);
      expect(img.licenseUrl, name).toMatch(/^https:\/\/creativecommons\.org\/licenses\/by-sa\//);
      expect(img.filePage, name).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(img.author.trim(), name).not.toBe('');
      expect(img.alt.trim(), name).not.toBe('');
      expect(img.caption.trim(), name).not.toBe('');
      expect(['business', 'location'], name).toContain(img.shows);
      for (const f of [img.path, img.thumb]) expect(fs.existsSync(path.join(root, 'public', f)), f).toBe(true);
    }
  });

  it('marks an illustration as one, in its caption and record, and never as a photo of the business', () => {
    const drawn = entries.filter(([, img]) => img.isGenerated);
    expect(drawn.map(([name]) => name).sort()).toEqual(['Bookme', 'Faisal Movers', 'Sastaticket.pk']);
    for (const [name, img] of drawn) {
      expect(img.shows, name).toBe('illustration');
      expect(img.caption, name).toMatch(/^Illustration: /);
      expect(img.alt, name).toMatch(/^An illustration /);
      expect(img.license, name).toBe('');
      for (const f of [img.path, img.thumb]) expect(fs.existsSync(path.join(root, 'public', f)), f).toBe(true);
    }
  });

  it('belong to real directory listings', () => {
    for (const [name] of entries) expect(seedSource.includes(`name: '${name}'`), name).toBe(true);
  });

  it('are credited on the credits page and looked up by listing name', () => {
    expect(partnerMedia('Serena Shigar Fort')?.path).toBe('/images/partners/serena-shigar-fort.webp');
    expect(partnerMedia('Nobody Tours')).toBeNull();
    const credited = allCreditedMedia().filter((x) => x.place === 'Partners & suppliers');
    expect(credited).toHaveLength(entries.length);
    expect(credited[0].img.title).toContain(':');
  });

  it('show on the listing card with caption and credit, and a station board where there is no photo', async () => {
    const { App } = await import('./main.jsx');
    window.history.pushState({}, '', '/partners');
    render(<App />);
    await waitFor(() => expect(screen.getByText('Serena Shigar Fort')).toBeTruthy());
    const shigar = screen.getByText('Serena Shigar Fort').closest('article');
    expect(within(shigar).getByAltText(PARTNERS.partners['Serena Shigar Fort'].alt)).toBeTruthy();
    expect(within(shigar).getByText(PARTNERS.partners['Serena Shigar Fort'].caption)).toBeTruthy();
    expect(within(shigar).getByRole('link', { name: 'CC BY-SA 4.0' })).toBeTruthy();
    const bookme = screen.getByText('Bookme').closest('article');
    expect(within(bookme).getByText(PARTNERS.partners.Bookme.caption)).toBeTruthy();
    expect(within(bookme).getByText('Digital illustration')).toBeTruthy();
    const unlisted = screen.getByText('Nobody Tours').closest('article');
    expect(unlisted.querySelector('img')).toBeNull();
    expect(unlisted.querySelector('.partner-card__board')).toBeTruthy();
  });
});
