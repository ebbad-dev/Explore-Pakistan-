// Route-independent same-origin terrain assets. No renderer import or network side effect.
export const ASSET_DIR = 'terrain/hunza/';
export function terrainAssetUrl(name, baseUrl = '/') {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  const root = new URL('/', origin);
  const base = new URL(typeof baseUrl === 'string' && baseUrl ? baseUrl : '/', root);
  if (base.origin !== root.origin) throw new Error('Terrain assets must be served from this origin.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error('Invalid terrain asset name.');
  const prefix = base.pathname.endsWith('/') ? base.pathname : base.pathname + '/';
  return new URL(prefix + ASSET_DIR + name, root);
}
