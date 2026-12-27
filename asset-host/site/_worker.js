// Public read-only access to the site's dedicated R2 bucket. Keep these
// routes separate from wallet authentication and the shared showroom.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, If-None-Match",
  "Access-Control-Expose-Headers": "ETag, Content-Length, Content-Range, X-Asset-Cache",
  "Timing-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
};

export default {
  async fetch(request, env, ctx) {
    const { method } = request;
    const reply = status => new Response(null, { status, headers: cors });
    if (method === "OPTIONS") return reply(204);
    if (method !== "GET" && method !== "HEAD") return reply(405);
    const url = new URL(request.url);
    let key;
    try {
      key = decodeURIComponent(url.pathname.slice(1)).normalize("NFC");
    } catch { return reply(400); }
    if (!/^(?:(?:artmtg\/)?assets\/|(?:cardnft(?: back|logo)?\.png|cardnft-back\.webp)$)/.test(key)
      || key.split("/").includes("..")) return reply(404);

    // One edge entry per file version. Respect range downloads without
    // allowing a partial response to become the cached copy.
    const version = url.searchParams.get("v");
    url.search = "";
    if (version) url.searchParams.set("v", version);
    const range = method === "GET" && request.headers.get("Range");
    // Serve the large, losslessly compressed avatar bundles from Pages.
    // Leave range requests on the original R2 bytes.
    if (method === "GET" && !range && key.startsWith("assets/models/avatars-optimized/") && key.endsWith(".glb")) {
      const encoded = await env.ASSETS.fetch(new URL(url.pathname + ".gz", url.origin));
      if (encoded.status === 200) {
        const headers = new Headers(cors);
        headers.set("Content-Type", "model/gltf-binary");
        headers.set("Content-Encoding", "gzip");
        headers.set("Cache-Control", "public, max-age=86400, no-transform");
        headers.set("Vary", "Accept-Encoding");
        return new Response(encoded.body, { headers, encodeBody: "manual" });
      }
    }
    const cache = caches.default;
    const cached = !range && await cache.match(url.href);
    let body, headers, status = 200;
    if (cached) {
      headers = new Headers(cached.headers);
      body = cached.body;
    } else {
      const object = method === "HEAD" ? await env.MEDIA.head(key)
        : await env.MEDIA.get(key, range ? { range: request.headers } : undefined);
      if (!object) return reply(404);
      headers = new Headers(cors);
      object.writeHttpMetadata(headers);
      headers.set("ETag", object.httpEtag);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Content-Length", object.size);
      const hashed = /\/[a-f0-9]{20}\.(webp|json)$/.test(key);
      headers.set("Cache-Control", hashed ? "public, max-age=31536000, immutable"
        : version ? "public, max-age=2592000, immutable" : "public, max-age=86400, s-maxage=604800");
      if (range && object.range) {
        const { offset, length } = object.range;
        status = 206;
        headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
        headers.set("Content-Length", length);
      }
      body = object.body;
    }
    if (request.headers.get("If-None-Match") === headers.get("ETag")) {
      if (body) ctx.waitUntil(body.cancel().catch(() => {}));
      return new Response(null, { status: 304, headers: { ...cors, ETag: headers.get("ETag") } });
    }
    headers.set("X-Asset-Cache", cached ? "HIT" : "MISS");
    if (method === "HEAD") {
      if (body) ctx.waitUntil(body.cancel().catch(() => {}));
      return new Response(null, { headers });
    }
    const response = new Response(body, { status, headers });
    if (!cached && !range && Number(headers.get("Content-Length")) <= 16 * 1024 * 1024) {
      ctx.waitUntil(cache.put(url.href, response.clone()).catch(error => console.warn(error.message)));
    }
    return response;
  },
};
