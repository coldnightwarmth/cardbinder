import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCardNft2StatusCards,
  buildClearStatusCards,
  buildPonchoStatusCards,
  fetchLiveWalletHoldings,
  readLiveCardStatuses,
  testing,
} from "../src/live-data.js";

test("a single-collection request only reads and checks freshness for that collection", async () => {
  const queries = [];
  const DB = { prepare(sql) {
    assert.match(sql, /WHERE collection_id = \?/);
    return { bind(id) {
      queries.push(id);
      return { all: async () => ({ results: [
        { collection_id: id, snapshot_json: "[]", refreshed_at: Date.now() },
      ] }) };
    } };
  } };
  const result = await readLiveCardStatuses({ DB }, "clear");
  assert.deepEqual(queries, ["clear"]);
  assert.deepEqual(Object.keys(result.collections), ["clear"]);
});

test("Card NFT 2 live assets replace in-pack status and current mint", () => {
  const cards = buildCardNft2StatusCards([
    {
      id: "pulled-mint",
      content: { metadata: { name: "card 1", attributes: [
        { trait_type: "type", value: "card" },
        { trait_type: "redeemed", value: false },
      ] } },
    },
    {
      id: "receipt-mint",
      content: { metadata: { name: "receipt · card 2", attributes: [
        { trait_type: "type", value: "card receipt" },
        { trait_type: "redeemed", value: true },
      ] } },
    },
  ]);
  assert.equal(cards.length, 11_132);
  assert.deepEqual(cards[0], [1, "pulled", "pulled-mint"]);
  assert.deepEqual(cards[1], [2, "redeemed", "receipt-mint"]);
  assert.deepEqual(cards[2], [3, "in pack", ""]);
  assert.equal(cards.some(([number]) => number === 10_022), false);
});

test("Poncho live assets produce a complete authoritative status snapshot", () => {
  const cards = buildPonchoStatusCards([
    {
      onchainId: "poncho-card-mint",
      name: "Poncho Drifella #201",
      attributes: [{ trait_type: "type", value: "card" }],
    },
    {
      onchainId: "poncho-receipt-mint",
      name: "Poncho Drifella #168 Receipt",
      attributes: [{ trait_type: "type", value: "card receipt" }],
    },
  ]);
  assert.equal(cards.length, 207);
  assert.deepEqual(cards[167], [168, "redeemed", "poncho-receipt-mint"]);
  assert.deepEqual(cards[200], [201, "pulled", "poncho-card-mint"]);
  assert.deepEqual(cards[0], [1, "in pack", ""]);
  assert.equal(testing.LIVE_STATUS_REFRESH_MS, 12 * 60 * 60 * 1000);
});

test("Clear Cards live assets map cards and redemption receipts to catalog numbers", () => {
  const cards = buildClearStatusCards([
    {
      id: "clear-card-mint",
      content: {
        json_uri: "https://cdn.lil.org/nft/clear_cards/json/f1.json",
        metadata: { name: "card 1", attributes: [
          { trait_type: "type", value: "card" },
          { trait_type: "redeemed", value: false },
        ] },
      },
    },
    {
      id: "clear-receipt-mint",
      content: {
        json_uri: "https://cdn.lil.org/nft/clear_cards/json/rf2.json",
        metadata: { name: "receipt · card 2", attributes: [
          { trait_type: "type", value: "card receipt" },
          { trait_type: "redeemed", value: true },
        ] },
      },
    },
    {
      id: "redeemed-clear-card-mint",
      content: {
        json_uri: "https://cdn.lil.org/nft/clear_cards/json/f2.json",
        metadata: { name: "card 2", attributes: [
          { trait_type: "type", value: "card" },
          { trait_type: "redeemed", value: true },
        ] },
      },
    },
  ]);
  assert.equal(cards.length, 192);
  assert.deepEqual(cards[0], [1, "pulled", "clear-card-mint"]);
  assert.deepEqual(cards[1], [2, "redeemed", "clear-receipt-mint"]);
  assert.deepEqual(cards[2], [3, "in pack", ""]);
});

test("wallet holdings include Clear references and owned Swag Pack sticker assets", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options = {}) => {
    const request = options.body ? JSON.parse(options.body) : null;
    if (request?.method === "getAssetsByOwner") {
      return new Response(JSON.stringify({
        result: {
          total: 2,
          items: [{
            id: "new-clear-card-mint",
            grouping: [{
              group_key: "collection",
              group_value: "3fYe95cviaHzka38Q82q64JLhhddKQm37Jt4dQSxPKxz",
            }],
            content: {
              json_uri: "https://cdn.lil.org/nft/clear_cards/json/f192.json",
              metadata: { name: "card 192", attributes: [
                { trait_type: "type", value: "card" },
              ] },
            },
          }, {
            id: "12FHUPi4u9sGyXwVvbJ1QcMNteSVKL4sUE8BJFjdcmta",
            grouping: [{
              group_key: "collection",
              group_value: "C22esis7kQMbX9JGWsMaKvsh1X5GeBmHPju28jiKDyAP",
            }],
            content: {
              metadata: { json_name: "Golem", name: "swag pack" },
              links: { image: "https://gateway.irys.xyz/sticker.png" },
              files: [{ uri: "https://gateway.irys.xyz/sticker.png", mime: "image/png" }],
            },
          }],
        },
      }), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: { message: "unavailable" } }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const holdings = await fetchLiveWalletHoldings("wallet-address", {
      HELIUS_RPC_URL: "https://helius.test",
    });
    assert.deepEqual(holdings.mints, [
      "12FHUPi4u9sGyXwVvbJ1QcMNteSVKL4sUE8BJFjdcmta",
      "new-clear-card-mint",
    ]);
    assert.deepEqual(holdings.cardRefs, [["clear", 192, "new-clear-card-mint"]]);
    assert.equal(holdings.supportedCardCount, 1);
    assert.deepEqual(holdings.supportedCollectionIds, ["clear"]);
    assert.equal(holdings.supportedCollectionsComplete, false);
    assert.match(holdings.supportedCatalogVersion, /^[a-f0-9]{64}$/);
    assert.deepEqual(holdings.swagPackAssets, [{
      mint: "12FHUPi4u9sGyXwVvbJ1QcMNteSVKL4sUE8BJFjdcmta",
      name: "Golem",
      imageUrl: "https://gateway.irys.xyz/sticker.png",
    }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("wallet holdings continue past a misleading full-page total and include Poncho references", async () => {
  const originalFetch = globalThis.fetch;
  const requestedAssetPages = [];
  globalThis.fetch = async (_url, options = {}) => {
    const request = options.body ? JSON.parse(options.body) : null;
    if (request?.method === "getAssetsByOwner") {
      const page = Number(request.params?.page);
      requestedAssetPages.push(page);
      const items = page === 1
        ? Array.from({ length: 1000 }, (_, index) => ({ id: `page-one-${index}` }))
        : [{
          id: "poncho-card-113-mint",
          grouping: [{
            group_key: "collection",
            group_value: "JCTP3kK3xGtWs5mDHxJBuRro38HftaiCDdKsfkXuK2gH",
          }],
          content: {
            json_uri: "https://cdn.lil.org/nft/poncho_drifella/json/figures/113.json",
            metadata: { name: "card 113", attributes: [
              { trait_type: "type", value: "card" },
            ] },
          },
        }, {
          id: "clear-card-64-mint",
          grouping: [{
            group_key: "collection",
            group_value: "3fYe95cviaHzka38Q82q64JLhhddKQm37Jt4dQSxPKxz",
          }],
          content: {
            json_uri: "https://cdn.lil.org/nft/clear_cards/json/f64.json",
            metadata: { name: "card 64", attributes: [
              { trait_type: "type", value: "card" },
            ] },
          },
        }];
      return new Response(JSON.stringify({
        result: {
          total: items.length,
          items,
        },
      }), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: { message: "unavailable" } }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const holdings = await fetchLiveWalletHoldings("large-wallet-address", {
      HELIUS_RPC_URL: "https://helius.test",
    });
    assert.deepEqual(requestedAssetPages, [1, 2]);
    assert.equal(holdings.mints.length, 1002);
    assert.ok(holdings.mints.includes("poncho-card-113-mint"));
    assert.ok(holdings.mints.includes("clear-card-64-mint"));
    assert.deepEqual(holdings.cardRefs, [
      ["clear", 64, "clear-card-64-mint"],
      ["poncho", 113, "poncho-card-113-mint"],
    ]);
    assert.equal(holdings.supportedCardCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("wallet supplemental sources begin before DAS completes and retain all successful mints", async () => {
  const originalFetch = globalThis.fetch;
  const started = [];
  let releaseDas;
  globalThis.fetch = async (_url, options = {}) => {
    const request = options.body ? JSON.parse(options.body) : null;
    started.push(request?.method ?? "card-nft-2");
    if (request?.method === "getAssetsByOwner") {
      return await new Promise(resolve => {
        releaseDas = () => resolve(Response.json({ result: { items: [{ id: "das-mint" }], total: 1 } }));
      });
    }
    if (request?.method === "getTokenAccountsByOwner") {
      return Response.json({ result: { value: [{ account: { data: { parsed: { info: {
        mint: "token-mint", tokenAmount: { amount: "1", decimals: 0 },
      } } } } }] } });
    }
    return Response.json({ mints: ["indexer-mint", "das-mint"] });
  };
  try {
    const pending = fetchLiveWalletHoldings("wallet-address", { HELIUS_RPC_URL: "https://helius.test" });
    // No source depends on a different provider's latency or paginated response.
    assert.equal(started.filter(method => method === "getAssetsByOwner").length, 1);
    assert.equal(started.filter(method => method === "getTokenAccountsByOwner").length, 2);
    assert.ok(started.includes("card-nft-2"));
    releaseDas();
    const holdings = await pending;
    assert.deepEqual(holdings.mints, ["das-mint", "indexer-mint", "token-mint"]);
    assert.deepEqual(holdings.supportedCollectionIds, ["cardnft2"]);
    assert.equal(holdings.supportedCollectionsComplete, true);
    assert.equal(holdings.supportedCardCount, 0); // New mints can precede the static index.
  } finally {
    releaseDas?.();
    globalThis.fetch = originalFetch;
  }
});

test("DAS remains required even if optional wallet providers succeed", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options = {}) => {
    const request = options.body ? JSON.parse(options.body) : null;
    if (request?.method === "getAssetsByOwner") {
      return Response.json({ error: { message: "DAS unavailable" } }, { status: 503 });
    }
    return Response.json(request ? { result: { value: [] } } : { mints: ["partial-mint"] });
  };
  try {
    await assert.rejects(fetchLiveWalletHoldings("wallet-address", { HELIUS_RPC_URL: "https://helius.test" }), /DAS unavailable/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an invalid optional wallet response cannot certify selective collection hints", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options = {}) => {
    const request = options.body ? JSON.parse(options.body) : null;
    if (request?.method === "getAssetsByOwner") return Response.json({ result: { items: [], total: 0 } });
    if (request) return Response.json({ result: { value: [] } });
    return Response.json({ temporaryError: "index rebuilding" });
  };
  try {
    const holdings = await fetchLiveWalletHoldings("wallet-address", { HELIUS_RPC_URL: "https://helius.test" });
    assert.equal(holdings.supportedCollectionsComplete, false);
    assert.deepEqual(holdings.supportedCollectionIds, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
