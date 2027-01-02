// Public homepage: same D1-backed assets as the public bakery.
// Local homepage: same local bakery server as the local app.
export const isStaticMode = Boolean(import.meta.env.VITE_SHARED_PAGES) || import.meta.env.VITE_STATIC_MODE === '1';

export function staticAssetUrl(path) {
  const base = import.meta.env.BASE_URL || '/';
  return (base.endsWith('/') ? base : base + '/') + 'app/static-assets/' + path;
}
