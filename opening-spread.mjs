// These two numbered binders have large catalogs. Resolve the opening spread
// in parallel with the catalog and Three.js, sharing the viewer's manifest.
import { cardPreviewUrl } from "./card-preview-loader.mjs?v=4";

function preloadOpeningSpread() {
  const id = document.documentElement.dataset.collectionId;
  const second = id === "cardnft2";
  if (location.search || location.hash) return;
  if (second ? location.pathname !== "/" : !/^\/cardnft1\/?$/.test(location.pathname)) return;
  try {
    if (sessionStorage.getItem("cardnft:" + id + ":sessionView:v1")
      || sessionStorage.getItem("cardnft:evilBinderTableSwap:v1")) return;
  } catch { return; }

  const prefix = second ? "assets/cardnft2/cards/0000/" : "assets/cards/0000/";
  for (let slot = 0; slot < 9; slot++) {
    const path = prefix + "card-" + (second ? slot + 1 : slot) + ".webp";
    cardPreviewUrl(path).then(url => {
      if (url === path) return; // Let the viewer own any original-art fallback.
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.crossOrigin = "anonymous";
      link.href = url;
      document.head.append(link);
    }).catch(() => {});
  }
}
preloadOpeningSpread();
