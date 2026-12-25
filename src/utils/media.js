// Destination photo resolution from the reviewed media manifest.
// Extracted from src/main.jsx (Phase 1) — behavior unchanged.
import MEDIA from '../data/destination-media.json';
import CLOUDINARY from '../data/cloudinary-catalogue.json';
import { DESTINATIONS } from '../data/destinations.js';

// Media helpers
export const MEDIA_DESTINATIONS = MEDIA.destinations || {};

// Destination media
export function destinationMedia(id) {
  const entry = MEDIA_DESTINATIONS[id];
  const approved = (entry?.images || []).filter((img) => img.approved && img.path).map((img) => {
    const asset = CLOUDINARY[img.path];
    return asset ? { ...img, localPath: img.path, path: asset.url } : img;
  });
  const hero = approved.find((img) => img.id === entry?.hero) || approved[0] || null;
  const gallery = hero ? [hero, ...approved.filter((img) => img !== hero)].slice(0, 8) : [];
  return { hero, gallery };
}
export const extraMedia = (key) => (MEDIA.extras?.[key]?.approved ? MEDIA.extras[key] : null);
/** Every approved photo, for the credits page. */
export const allCreditedMedia = () => [
  ...Object.values(MEDIA.extras || {}).filter((x) => x.approved).map((img) => ({ img, place: 'Site-wide' })),
  ...DESTINATIONS.flatMap((d) => destinationMedia(d.id).gallery.map((img) => ({ img, place: d.name }))),
];
export const hasLicenceUrl = (img) => Boolean(img?.licenseUrl);
