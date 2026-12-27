import { ASSET_BASE } from './asset-origin.mjs';

// Avoid waiting for the Three.js and catalog imports, manifest and first
// render before the browser can request the artwork it will actually draw.
function preloadOpeningSpread() {
  const id = document.documentElement.dataset.collectionId;
  if (location.search || location.hash || navigator.connection?.saveData) return;
  const path = id === 'cardnft2' ? '' : '/' + id;
  if (location.pathname.replace(/\/$/, '') !== path) return;
  try {
    if (sessionStorage.getItem('cardnft:' + id + ':sessionView:v1')
      || sessionStorage.getItem('cardnft:evilBinderTableSwap:v1')) return;
  } catch { return; }

  const hashes = document.querySelector('script[data-opening]')?.dataset.opening;
  if (!hashes) return;
  for (const hash of new Set(hashes.split(' '))) {
    if (!/^[0-9a-f]{20}$/.test(hash)) continue;
    const folder = id === 'clear' ? 'view-previews/clear' : 'card-previews/' + hash.slice(0, 2);
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.crossOrigin = 'anonymous';
    link.href = ASSET_BASE + 'assets/' + folder + '/' + hash + '.webp';
    document.head.append(link);
  }
}
preloadOpeningSpread();
