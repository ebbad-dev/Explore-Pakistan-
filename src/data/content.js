// Misc content data: packing-list rules, FAQ copy, seasonal picks, curated
// multi-destination routes, and homepage hero media config.
// Extracted from src/main.jsx (Phase 1) — content unchanged.
import MEDIA from './destination-media.json';

export const PACKING_RULES = {
  base: ['CNIC or passport (and copies)', 'Phone charger and power bank', 'Reusable water bottle', 'Basic first-aid kit', 'Personal medication', 'Cash in small notes', 'Sunscreen and sunglasses', 'Hand sanitiser'],
  seasons: {
    winter: ['Insulated jacket', 'Thermal base layers', 'Warm hat and gloves', 'Waterproof boots'],
    summer: ['Light breathable clothes', 'Sun hat', 'Rain shell for the mountains'],
    spring: ['Warm mid-layer', 'Light rain jacket'],
    autumn: ['Warm mid-layer', 'Fleece for cold evenings'],
  },
  activities: {
    trekking: ['Broken-in hiking shoes', 'Daypack', 'Trekking poles', 'Blister plasters', 'Snacks for the trail'],
    culture: ['Modest clothing', 'Scarf for mosque and shrine visits', 'Small notebook'],
    desert: ['Wide-brim hat', 'Extra water', 'Scarf against dust'],
    coast: ['Sandals', 'Quick-dry towel', 'Rubbish bag'],
    city: ['Comfortable walking shoes', 'Mask for smog days'],
    camping: ['Warm sleeping layer', 'Head torch', 'Wet wipes'],
  },
  long: ['Laundry bag', 'Spare batteries', 'Travel-size detergent'],
};


export const FAQ_ITEMS = [
  { id: 'prices', q: 'Where do the package prices come from?', a: 'Each price is a starting rate published by a named tour operator, with a link to the source page and the date we checked it. Rates change, so always confirm the final price, dates and inclusions with the operator before you pay.' },
  { id: 'booking', q: 'Can I book a tour or service here?', a: 'No. Explore Pakistan never takes bookings, holds availability or confirms a reservation on anyone’s behalf. You can submit a travel inquiry for a package, or send an enquiry to a listed supplier — either one is forwarded for a human to review, not an instant or confirmed booking. The actual booking, pricing and confirmation always happen directly with the tour operator or supplier.' },
  { id: 'enquiry-status', q: 'What happens after I send an inquiry or a supplier enquiry?', a: 'It’s saved to your account with a reference number, and you’ll see its status (for example “pending”, “acknowledged” or “supplier contacted”) update as our team reviews it. If you asked us to notify a supplier, we may email them the details you provided — this is never automatic, and it is never a confirmation that the supplier can take you on, has availability, or has agreed to anything. You can cancel an open inquiry or enquiry at any time from your account.' },
  { id: 'saved', q: 'Where are my trips and saved places stored?', a: 'As a guest, your trips and saved places are stored in this browser. When you sign in, trips and saved places are saved to your account and can be accessed on other devices. Guest items that fail to import remain in this browser until you retry. Collections, passport stamps, comparisons and packing lists stay in this browser even when you’re signed in. Clearing browser data removes local items.' },
  { id: 'concierge', q: 'How does the travel concierge make recommendations?', a: 'It matches what you tell it — days, budget, season, interests and starting city — against our curated destination guides and sourced package rates. It does not check live weather, road status or availability.' },
  { id: 'partners', q: 'Are the suppliers on the Partners page verified or vetted?', a: 'Only as far as we say so on each listing. Every supplier shows its own honest status for identity, government registration, licensing and partnership — most are “not checked” or “not independently verified” unless we state otherwise. A supplier appearing on Partners is never a claim that Explore Pakistan has vetted, endorsed or partnered with them.' },
  { id: 'membership', q: 'What does membership include?', a: 'Explorer is free, with no sign-up or payment. Explorer Plus and Trailblazer are a one-time annual payment that raises your account’s trip-plan limit (enforced on our server, not just in your browser) and adds proposed member savings on selected packages — Trailblazer also unlocks the passport regional challenges. These are Explore Pakistan’s own programme terms, not a tour operator’s offer.' },
  { id: 'payment', q: 'How does paying for membership work?', a: 'A package or supplier inquiry is never paid through us — that always happens directly with the operator or supplier. Explorer Plus and Trailblazer are a real one-time annual payment: choosing a plan sends you to our payment provider’s own secure checkout, and Explore Pakistan never collects, sees or stores your card or wallet details. Your membership only activates once the provider confirms the payment actually succeeded. It does not renew automatically — you’d choose to pay again next year.' },
  { id: 'roads', q: 'Are mountain roads open all year?', a: 'No. Several passes and high plateaus — such as Babusar and Deosai — are only open in summer, and landslides can close roads at any time. Check with local authorities or your operator close to your travel dates.' },
  { id: 'foreigners', q: 'Do international visitors need permits?', a: 'Requirements differ by area and change over time, especially near borders. Check the latest official guidance and ask your tour operator before you travel.' },
  { id: 'map', q: 'Why does the map sometimes show a list instead?', a: 'If the interactive map can’t load, you still get every destination with a direct “Open in Google Maps” link, so you can keep planning.' },
];

/** Season guide copy and curated routes for the toolkit. */

export const SEASON_GUIDE = {
  spring: { picks: ['hunza', 'skardu', 'islamabad', 'lahore'], note: 'Blossom in the north from late March; lower mountain roads reopen. Higher passes may still be closed.' },
  summer: { picks: ['deosai', 'fairy-meadows', 'naran-kaghan', 'kumrat', 'neelum'], note: 'The north is at its most accessible. Avoid the plains’ heat; monsoon rain can affect roads from July.' },
  autumn: { picks: ['hunza', 'skardu', 'kalash', 'lahore'], note: 'Golden poplars in the north through October–November, and comfortable city weather returns.' },
  winter: { picks: ['mohenjo-daro', 'makli-thatta', 'hingol', 'derawar-cholistan', 'lahore'], note: 'Best for Sindh, Balochistan’s coast and the Punjab desert. Northern roads and flights can be disrupted by snow.' },
};


export const CURATED_ROUTES = [
  { id: 'kkh-north', title: 'Up the Karakoram Highway', days: '8–10 days', stops: ['islamabad', 'naran-kaghan', 'fairy-meadows', 'hunza'], note: 'A summer route via the Babusar Pass; outside summer, use the highway through Besham instead.' },
  { id: 'baltistan', title: 'Baltistan circuit', days: '6–8 days', stops: ['skardu', 'deosai'], note: 'Fly or drive to Skardu, then a Deosai crossing in July–September.' },
  { id: 'heritage-punjab-sindh', title: 'Indus heritage trail', days: '6–8 days', stops: ['lahore', 'derawar-cholistan', 'mohenjo-daro', 'makli-thatta'], note: 'A winter road trip down the plains, from Mughal Lahore to Indus-era Mohenjo-daro.' },
  { id: 'makran', title: 'Makran coast weekend', days: '2 days', stops: ['makli-thatta', 'hingol'], note: 'From Karachi: Makli one way, the coastal highway the other.' },
  { id: 'swat-dir', title: 'Swat and Dir forests', days: '5–7 days', stops: ['swat-kalam', 'kumrat'], note: 'Summer valleys, forest camps and Gandhara heritage.' },
];


const heroRecord = MEDIA.extras?.['home-hero'];
const approvedPoster = heroRecord?.approved === true ? heroRecord : null;

export const HERO_MEDIA = {
  // The photograph and its caption share the approved manifest record.
  poster: approvedPoster?.path || '',
  posterAlt: approvedPoster?.alt || '',
  posterCaption: approvedPoster?.caption || '',
  posterWidth: approvedPoster?.width,
  posterHeight: approvedPoster?.height,
  posterThumb: approvedPoster?.thumb || '',
  posterMobile: approvedPoster?.mobileVariant?.path || '',
  posterThumbWidth: 640,
  posterThumbHeight: 412,
  // Pexels clip (Pexels licence: free to use, attribution not required). Source kept as an internal record.
  video: 'https://videos.pexels.com/video-files/29278952/12628629_3840_2160_30fps.mp4',
  videoSource: 'https://www.pexels.com/video/stunning-aerial-view-of-mountain-road-in-pakistan-29278952/',
  audio: '/audio/nature-peaceful.m4a',
};

