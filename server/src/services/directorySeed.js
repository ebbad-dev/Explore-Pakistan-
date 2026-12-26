// The public directory's starting entries: real businesses and public bodies, each checked on its own official website
// (and, where marked, one independent source) on 2026-12-26. Contact details are copied from those pages only.
// None has an agreement with Explore Pakistan. Each entry is added once: an existing listing of the same name and type,
// or one seeded earlier and since renamed or unpublished by an admin, is left alone.
import { Supplier } from '../modules/suppliers/supplier.model.js';
import { SourceEvidence } from '../modules/evidence/sourceEvidence.model.js';

const CHECKED = new Date('2026-12-26T00:00:00Z');
const GB = 'Gilgit-Baltistan';
const ICT = 'Islamabad Capital Territory';

const WIKI_SERENA = { name: 'Wikipedia: Serena Hotels', url: 'https://en.wikipedia.org/wiki/Serena_Hotels', note: 'Property table lists this hotel among Serena\'s Pakistan properties.' };
const EMBASSY = { name: 'Embassy of Pakistan, Denmark: tour operators from Pakistan', url: 'https://www.pakistanembassy.dk/tourism-in-pakistan/offers-and-promotions/', note: 'Lists this operator with a Skardu address.' };

// type, name, where, contact, web (the official page that was read), second (an independent page that was read).
export const DIRECTORY = [
  // Stays
  { type: 'accommodation', name: 'Serena Altit Fort Residence', where: [GB, 'Hunza', 'Altit', 'hunza'], phone: ['+92 581 345 7692'], email: ['reservation.saf@serena.com.pk'], web: 'https://www.serenahotels.com/altit-fort', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Hunza Serena Hotel', where: [GB, 'Hunza', 'Karimabad', 'hunza'], web: 'https://www.serenahotels.com/hunza', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Serena Shigar Fort', where: [GB, 'Shigar', 'Shigar', 'skardu'], phone: ['+92 581 546 7108'], email: ['reservation.ssf@serena.com.pk'], web: 'https://www.serenahotels.com/shigar-fort', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Serena Khaplu Palace', where: [GB, 'Ganche', 'Khaplu', 'skardu'], phone: ['+92 581 645 0891'], email: ['reservation.skp@serena.com.pk'], web: 'https://www.serenahotels.com/khaplu-palace', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Islamabad Serena Hotel', where: [ICT, 'Islamabad', 'G-5/1', 'islamabad'], phone: ['+92 51 111 133 133'], email: ['sales@serena.com.pk'], web: 'https://www.serenahotels.com/islamabad', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Gilgit Serena Hotel', where: [GB, 'Gilgit', 'Jutial', ''], phone: ['+92 581 145 5894'], email: ['reservation.gsh@serena.com.pk'], web: 'https://www.serenahotels.com/gilgit', second: WIKI_SERENA },
  { type: 'accommodation', name: 'Pearl-Continental Hotel Lahore', where: ['Punjab', 'Lahore', 'The Mall', 'lahore'], web: 'https://www.pchotels.com/hotel-and-resort/pearl-continental-hotel-lahore', second: { name: 'Wikipedia: Pearl-Continental Hotels & Resorts', url: 'https://en.wikipedia.org/wiki/Pearl-Continental_Hotels_%26_Resorts', note: 'Lists Lahore among the chain\'s locations.' } },
  // The site carries unrelated injected links, so it is recorded as evidence but not linked from the card.
  { type: 'accommodation', name: 'Raikot Sarai', where: [GB, 'Diamer', 'Fairy Meadows', 'fairy-meadows'], phone: ['+92 310 5220564'], email: ['raikotsarai@yahoo.co.uk'], web: 'https://raikotsarai.com/contact/', link: false, second: { name: 'Wikipedia: Fairy Meadows', url: 'https://en.wikipedia.org/wiki/Fairy_Meadows', note: 'Names the campsite visitors lodge at as "Raikot Serai".' }, notes: 'Official site footer carries unrelated gambling links; website deliberately not shown publicly.' },
  // Food
  { type: 'restaurant', name: 'Andaaz Restaurant', where: ['Punjab', 'Lahore', 'Fort Road, Walled City', 'lahore'], whatsapp: ['+92 300 0263229'], web: 'https://andaazrestaurant.com/', second: { name: 'Dawn: Eating out by the Badshahi Mosque', url: 'https://dawn.com/news/1264312/eating-out-amazing-iftari-in-the-shadow-of-a-historic-setting', note: 'Reviews Andaaz on Fort Road beside the Badshahi Mosque.' } },
  { type: 'restaurant', name: 'Kha Basi Cafe', where: [GB, 'Hunza', 'Altit', 'hunza'], phone: ['+92 581 345 7693'], email: ['fnb.safr@serena.com.pk'], web: 'https://www.serenahotels.com/altit-fort', notes: 'Cafe of Serena Altit Fort Residence, listed on its official page.' },
  { type: 'restaurant', name: 'Fong Khar Restaurant', where: [GB, 'Shigar', 'Shigar', 'skardu'], phone: ['05815 467107'], web: 'https://www.serenahotels.com/shigar-fort', notes: 'Restaurant of Serena Shigar Fort, listed on its official page.' },
  { type: 'restaurant', name: 'Sarfa Khar Restaurant', where: [GB, 'Ganche', 'Khaplu', 'skardu'], phone: ['05816 450891'], web: 'https://www.serenahotels.com/khaplu-palace', notes: 'Restaurant of Serena Khaplu Palace, listed on its official page.' },
  { type: 'restaurant', name: 'Zamana', where: [ICT, 'Islamabad', 'G-5/1', 'islamabad'], phone: ['051 111 133 133'], email: ['reservations.ish@serena.com.pk'], web: 'https://www.serenahotels.com/islamabad', notes: 'Restaurant of Islamabad Serena Hotel, listed on its official page.' },
  // Tour operators
  { type: 'tour_operator', name: 'Adventure Tours Pakistan', where: [GB, 'Skardu', 'Kashu Bagh', 'skardu'], phone: ['+92 5815 452249', '+92 347 410 0004'], whatsapp: ['+92 311 111 2666'], email: ['info@atp.com.pk'], web: 'https://atp.com.pk/contact-us/', site: 'https://atp.com.pk', second: EMBASSY },
  { type: 'tour_operator', name: 'Baltistan Tours Pakistan', where: [GB, 'Skardu', 'Sher Ali Chowk', 'skardu'], phone: ['+92 5815 455528'], whatsapp: ['+92 345 512 1866'], email: ['info@baltistantours.com'], web: 'https://baltistantours.com/contact-us/', site: 'https://www.baltistantours.com', second: EMBASSY },
  { type: 'tour_operator', name: 'Jasmine Tours', where: [GB, 'Skardu', 'Sadpara Road', 'skardu'], phone: ['+92 333 5109753'], email: ['info@jasminetours.com'], web: 'https://jasminetours.com/contact-us/', site: 'https://jasminetours.com', second: EMBASSY },
  // Travel agencies
  { type: 'travel_agency', name: 'Bookme', where: ['', '', '', ''], phone: ['042 111 266563'], email: ['contact@bookme.pk'], web: 'https://bookme.pk/contact-us', site: 'https://bookme.pk' },
  { type: 'travel_agency', name: 'Sastaticket.pk', where: ['Sindh', 'Karachi', '', ''], phone: ['021 111 172 782'], whatsapp: ['+92 304 777 2782'], web: 'https://www.sastaticket.pk/pages/contact-us/', site: 'https://www.sastaticket.pk' },
  // Transport
  { type: 'transport', name: 'Northern Areas Transport Corporation (NATCO)', where: [GB, 'Gilgit', 'Jutial', ''], phone: ['05811 920820'], email: ['feedback@natco.gov.pk'], web: 'https://natco.gov.pk/contact', site: 'https://natco.gov.pk' },
  { type: 'transport', name: 'Daewoo Express', where: ['Punjab', 'Lahore', 'Ferozepur Road', ''], phone: ['042 111 007 008'], email: ['info@daewoo.com.pk'], web: 'https://www.daewoo.com.pk/', second: { name: 'Wikipedia: Daewoo Express', url: 'https://en.wikipedia.org/wiki/Daewoo_Express', note: 'Pakistani intercity bus company headquartered in Lahore.' } },
  { type: 'transport', name: 'Faisal Movers', where: ['', '', '', ''], phone: ['061 111 22 44 88'], web: 'https://faisalmovers.com/' },
  { type: 'transport', name: 'Pakistan Railways', where: ['', '', '', ''], phone: ['+92 51 9272117'], web: 'https://www.pakrail.gov.pk/ContactUs.aspx', site: 'https://www.pakrail.gov.pk', second: { name: 'Wikipedia: Pakistan Railways', url: 'https://en.wikipedia.org/wiki/Pakistan_Railways', note: 'Pakistan\'s state-owned railway company.' } },
  { type: 'transport', name: 'Pakistan International Airlines (PIA)', where: ['Sindh', 'Karachi', 'Jinnah International Airport', ''], phone: ['021 111 786 786'], web: 'https://www.piac.com.pk/help-contact/help-contact', site: 'https://www.piac.com.pk', second: { name: 'Wikipedia: Pakistan International Airlines', url: 'https://en.wikipedia.org/wiki/Pakistan_International_Airlines', note: 'National flag carrier headquartered at Jinnah International Airport, Karachi.' } },
  // Guided tours
  { type: 'local_guide', name: 'Punjab Walled Cities and Heritage Areas Authority', aka: ['Walled City of Lahore Authority (WCLA)'], where: ['Punjab', 'Lahore', 'Lawrence Road', 'lahore'], phone: ['042 99204237'], email: ['walledcitylahoreauthority@gmail.com'], web: 'https://walledcitylahore.gop.pk/', second: { name: 'Dawn: WCLA organises Taxali Gate tour', url: 'https://dawn.com/news/1877366/wcla-organises-taxali-gate-tour', note: 'Reports a guided tour run by the authority.' }, notes: 'Government of Punjab authority that runs guided walks of the Walled City and Lahore Fort.' },
  // Public bodies
  { type: 'other', name: 'Pakistan Tourism Development Corporation (PTDC)', where: [ICT, 'Islamabad', '', ''], web: 'https://tourism.gov.pk/', second: { name: 'Wikipedia: Pakistan Tourism Development Corporation', url: 'https://en.wikipedia.org/wiki/Pakistan_Tourism_Development_Corporation', note: 'Government tourism corporation headquartered in Islamabad.' } },
  { type: 'other', name: 'Gilgit-Baltistan Tourism, Sports, Culture, Archaeology & Museums Department', where: [GB, 'Gilgit', 'Jutial', ''], phone: ['05811 920173'], email: ['tourismsecretariatgb@gmail.com'], web: 'https://visitgilgitbaltistan.gov.pk/pages/contact', site: 'https://visitgilgitbaltistan.gov.pk' },
];

const officialName = (name) => `${name}: official website`;

async function evidenceFor(src, match = { sourceUrl: src.url }) {
  const existing = await SourceEvidence.findOne(match).select('_id').lean();
  if (existing) return existing._id;
  const doc = await SourceEvidence.create({
    sourceType: src.type,
    sourceName: src.name,
    sourceUrl: src.url,
    observationDate: CHECKED,
    dataFieldsSupported: src.fields,
    accessibilityStatus: 'accessible',
    verificationMethod: 'direct_page_inspection',
    evidenceNotes: src.note || '',
  });
  return doc._id;
}

export async function ensureDirectory(log = console) {
  let created = 0;
  for (const e of DIRECTORY) {
    // The entry's own evidence record outlives a rename, so it marks an entry as already seeded.
    if (await Supplier.exists({ canonicalName: e.name, businessType: e.type })) continue;
    if (await SourceEvidence.exists({ sourceName: officialName(e.name) })) continue;
    const refs = [];
    if (e.second) refs.push(await evidenceFor({ type: 'other', name: e.second.name, url: e.second.url, fields: ['identity'], note: e.second.note }));
    const official = { type: 'official_business_website', name: officialName(e.name), url: e.web, fields: ['identity', 'location', 'contact'], note: 'Opened and read; name, location and contact details taken from this page.' };
    refs.unshift(await evidenceFor(official, { sourceName: official.name, sourceUrl: official.url }));
    const [province, district, locality, destinationSlug] = e.where;
    await Supplier.create({
      canonicalName: e.name,
      alternativeNames: e.aka || [],
      businessType: e.type,
      location: { province, district, locality, destinationSlug },
      publicContactMethods: { phone: e.phone || [], whatsapp: e.whatsapp || [], email: e.email || [] },
      officialWebsite: e.link === false ? '' : (e.site || e.web),
      evidenceRefs: refs,
      identityStatus: e.second ? 'partially_corroborated' : 'single_source_only',
      governmentRegistrationStatus: 'not_checked',
      licenceStatus: 'not_checked',
      partnershipStatus: 'no_agreement',
      publicationEligibility: 'eligible_for_publication',
      moderationState: 'approved',
      isPublished: true,
      internalNotes: [`Directory seed, checked ${CHECKED.toISOString().slice(0, 10)}.`, e.notes].filter(Boolean).join(' '),
    });
    created += 1;
  }
  if (created) log.log(`[directory] added ${created} verified listing${created === 1 ? '' : 's'}`);
  return created;
}
