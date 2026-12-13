import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { MINOTE_CARD_COUNT, MINOTE_COLLECTION_MINT, buildMiNoteStatusCards, getMiNoteCardRecord } from '../../minote-collection.mjs';
import { MINOTE_CARDS } from '../../minote-data.js';
import { MINOTE_TRAITS, MINOTE_TRAIT_CATEGORIES } from '../../minote-traits.js';
import { COLLECTION_CARD_COUNTS } from '../../collection-card-counts.mjs';
import { CARD_PREVIEW_MANIFESTS } from '../../card-preview-index.mjs';
import { SHOWROOM_CARD_IDS } from '../src/showroom-catalog.js';
import { fetchLiveWalletHoldings, summarizeSupportedWalletCards, validateMiNoteSnapshot, readLiveCardStatuses } from '../src/live-data.js';

const asset = (id, file, type, number = 27) => ({
  id, grouping: [{ group_key: 'collection', group_value: MINOTE_COLLECTION_MINT }],
  content: { json_uri: 'https://cdn.lil.org/nft/mi_note_cards/json/' + file + number + '.json',
    metadata: { name: 'card ' + number, attributes: type ? [{ trait_type: 'type', value: type }] : [] } },
});
const pack = asset('sealed', 'b', '2 card pack');
const receipt = asset('redeemed-pack', 'rb', 'pack receipt');
const card = asset('original', 'f', 'card');
const redeemed = asset('new-receipt', 'rf', 'card receipt');

test('Mi Note binder and showroom contain one front per design, never pack art or receipts', () => {
  assert.equal(MINOTE_CARD_COUNT, 1430);
  assert.equal(MINOTE_CARDS.length, MINOTE_CARD_COUNT);
  assert.equal(COLLECTION_CARD_COUNTS.minote, MINOTE_CARD_COUNT);
  assert.equal(MINOTE_TRAITS.length, MINOTE_CARD_COUNT);
  assert.equal([...SHOWROOM_CARD_IDS].filter(id => id.startsWith('minote:')).length, MINOTE_CARD_COUNT);
  const manifests = {};
  for (const [prefix, path] of Object.entries(CARD_PREVIEW_MANIFESTS)) {
    if (prefix.startsWith('assets/minote/')) Object.assign(manifests, JSON.parse(readFileSync(new URL('../../' + path, import.meta.url))));
  }
  const mints = new Set();
  for (const [i, c] of MINOTE_CARDS.entries()) {
    const n = i + 1;
    assert.equal(c.number, n);
    assert.equal(c.stableId, 'minote:card-' + n);
    assert.ok(SHOWROOM_CARD_IDS.has(c.stableId));
    assert.equal(c.file, 'assets/minote/cards/' + (n > 1000 ? '1000' : '0000') + '/card-' + n + '.webp');
    assert.ok(manifests[c.file]);
    assert.equal(Boolean(c.mint), c.status !== 'in pack');
    if (c.mint) {
      assert(!mints.has(c.mint)); mints.add(c.mint);
      assert.deepEqual(summarizeSupportedWalletCards({mints:[c.mint]}).supportedCollectionIds, ['minote']);
    }
    const entries = MINOTE_TRAITS[i].entries;
    assert.equal(entries[0].value, {'in pack':'Still in pack',pulled:'Pulled',redeemed:'Redeemed'}[c.status]);
    assert(entries.every(t => MINOTE_TRAIT_CATEGORIES.includes(t.category)));
    assert(entries.some(t => t.category === 'name' && c.title.endsWith(t.value)));
  }
  assert(mints.size >= 944);
});

test('sealed packs, pack receipts, burns, unrelated mints and invalid numbers cannot reveal a card', () => {
  const excluded = [pack, receipt, asset('no-attrs','b'), asset('no-attrs','rb'), {...card,burnt:true},
    {...card,grouping:[]}, asset('zero','f','card',0), asset('outside','f','card',1431)];
  for (const item of excluded) assert.equal(getMiNoteCardRecord(item), null);
  assert(buildMiNoteStatusCards(excluded).every(([, status, mint]) => status === 'in pack' && mint === ''));
  assert.throws(() => validateMiNoteSnapshot(buildMiNoteStatusCards([card])), /incomplete/);
});

test('a receipt replaces the original mint in either order, even before DAS indexes traits', () => {
  for (const items of [[card,redeemed],[redeemed,card],[{...card,burnt:true},asset('new-receipt','rf')]]) {
    assert.deepEqual(buildMiNoteStatusCards(items)[26], [27,'redeemed','new-receipt']);
  }
  assert.deepEqual(getMiNoteCardRecord(asset('fresh','f')), [27,'pulled','fresh']);
  assert.deepEqual(getMiNoteCardRecord({ ...card, content: { metadata: card.content.metadata } }), [27,'pulled','original']);
});

test('wallet scans include fresh card and receipt mints by number, excluding both kinds of pack', async t => {
  let items = [pack, receipt];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (!init.body) return Response.json({mints:[]});
    const { method } = JSON.parse(init.body);
    return Response.json({result: method === 'getAssetsByOwner' ? {items} : {value:[]}});
  });
  const lookup = () => fetchLiveWalletHoldings('public-test-wallet', {HELIUS_RPC_URL:'https://rpc.test'});
  const packsOnly = await lookup();
  assert.equal(packsOnly.supportedCardCount,0);
  assert.deepEqual(packsOnly.cardRefs,[]);
  items = [pack, receipt, {...card,burnt:true}, redeemed, asset('fresh','f',undefined,1430)];
  const mixed = await lookup();
  assert.deepEqual(mixed.cardRefs,[['minote',27,'new-receipt','redeemed'],['minote',1430,'fresh','pulled']]);
  assert.equal(mixed.supportedCardCount,2);
  assert.deepEqual(mixed.supportedCollectionIds,['minote']);
  assert.equal(mixed.supportedCollectionsComplete,true);
  assert(!mixed.mints.includes('original'));
});

test('a stale unrelated feed does not rescan a fresh Mi Note snapshot', async t => {
  const now = Date.now();
  const results = ['minote','cardnft2','clear','poncho'].map(id => ({
    collection_id:id, snapshot_json:'[]', refreshed_at:id === 'poncho' ? 0 : now,
  }));
  const db = {prepare: () => ({all:async()=>({results})})};
  const calls = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async url => { calls.push(String(url)); return new Response('',{status:403}); });
  const saved = await readLiveCardStatuses({DB:db,HELIUS_RPC_URL:'https://rpc.test'});
  assert.deepEqual(calls,['https://graphql.tensor.trade/graphql']);
  assert.equal(saved.collections.minote.refreshedAt, now);
});

test('a wallet pull updates status and mint without waiting for a new snapshot or losing its stable ID', () => {
  const app = readFileSync(new URL('../../app.js', import.meta.url),'utf8');
  const cards = [{collection:'minote',number:27,stableId:'minote:card-27',status:'in pack',mint:''}];
  const ctx = vm.createContext({CARDS:cards, CLEAR_CARD_COLLECTION_MINT:"clear", PONCHO_COLLECTION_MINT:"poncho", CARD_NFT_MINT_TO_INDEX:new Map(), CARD_NUMBER_TO_INDEX:new Map([['minote:27',0]]),
    COLLECTION_CONFIGS:{minote:{cardsLoaded:true}}, getMiNoteCardRecord,
    liveCardStatusSnapshot:{collections:{minote:{cards:[[27,'in pack','']]}}}});
  for (const fn of ['updateCardStatus','applyLiveCardStatusCollection','applyMiNoteWalletStatus','getCardMatchesForReferences','getCardMatchForDasAsset']) {
    const start = app.indexOf('function '+fn+'(');
    assert(start >= 0);
    vm.runInContext(app.slice(start,app.indexOf('\n}',start)+2),ctx);
  }
  assert.equal(ctx.getCardMatchForDasAsset(pack),null);
  assert.equal(ctx.getCardMatchForDasAsset(card).index,0);
  assert.equal(cards[0].status,'pulled');
  assert.equal(ctx.getCardMatchesForReferences([['minote',27,'new-receipt','redeemed']])[0].index,0);
  ctx.applyLiveCardStatusCollection('minote');
  assert.equal(cards[0].status,'redeemed');
  assert.equal(cards[0].stableId,'minote:card-27');
  assert.deepEqual([...ctx.CARD_NFT_MINT_TO_INDEX],[['new-receipt',0]]);
});
