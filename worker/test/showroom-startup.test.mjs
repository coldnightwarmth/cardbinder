import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../app.js',import.meta.url),'utf8');
function section(first,next){const a=source.indexOf(first),b=source.indexOf(next,a+first.length);assert.ok(a>=0&&b>a);return source.slice(a,b);}
test('showroom skips the initial catalog import while ordinary collection pages still load it',async()=>{
 for(const showroom of [true,false]){
  let imports=0;const cards=[{stableId:'cardnft2:1'}];
  const context=vm.createContext({IS_SHOWROOM:showroom,REQUESTED_COLLECTION_ID:'cardnft2',INITIAL_COLLECTION_DATA_SPEC:{module:'cards.js',exportName:'cards'},loadModule:async()=>{imports++;return {cards};}});
  vm.runInContext('async function run(){'+section('const INITIAL_COLLECTION_DATA_MODULE =','function getInitialCollectionCards(').replace('await import(INITIAL_COLLECTION_DATA_SPEC.module)','await loadModule(INITIAL_COLLECTION_DATA_SPEC.module)')+'return INITIAL_COLLECTION_CARDS;}',context);
  const loaded=await context.run();assert.equal(imports,showroom?0:1);assert.equal(loaded.length,showroom?0:1);if(!showroom)assert.equal(loaded,cards);
 }
});
test('showroom initializes controls and the room without restoring or rendering a hidden default binder',async()=>{
 const calls=[],context=vm.createContext({IS_SHOWROOM:true,galleryOpen:false,els:{body:{classList:{add:value=>calls.push(value)}}},
  updateAppViewportVars:()=>calls.push('viewport'),applyTheme:light=>{assert.equal(light,false);},
  updateGalleryViewModeButton(){},populateTraitSortOptions(){},initCardScene:()=>calls.push('card-scene'),initEvents:()=>calls.push('events'),
  initShowroomExperience:async()=>calls.push('room'),initializeLiveDataRefresh:()=>calls.push('live'),initializeWalletAuth:async()=>calls.push('auth'),updateWalletAuthUi(){},
  installWalletBinderDirectoryArrivalBridge(){throw Error('ordinary startup reached');},
 });
 vm.runInContext(section('async function init() {','async function initShowroomExperience('),context);await context.init();
 assert.deepEqual(calls,['viewport','card-scene','events','is-gallery','room','live','auth']);assert.equal(context.galleryOpen,true);
});
test('background gallery refreshes and animation requests do not construct hidden showroom binders',()=>{
 const context=vm.createContext({IS_SHOWROOM:true,showroomBinderEntry:null});
 const gallery=section('function renderGallery() {','\nfunction ').split('\n');
 // Execute the real early guard without mocking the ordinary gallery work.
 vm.runInContext(gallery.join('\n'),context);
 vm.runInContext(section('function startBinderRenderLoop() {','\nfunction '),context);
 assert.doesNotThrow(()=>context.renderGallery());assert.doesNotThrow(()=>context.startBinderRenderLoop());
});

const room=readFileSync(new URL('../../showroom.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('entry waits for both rows, all covers, wood and exhibits, then paints before revealing the room',async()=>{
 const start=room.indexOf('  for(const entry of bridge.collections)');
 const end=room.indexOf('  setInterval(',start);
 assert.ok(start>0 && end>start);
 const events=[],frames=[],finish={};
 const pending=id=>new Promise(resolve=>{finish[id]=resolve;});
 const context=vm.createContext({
  bridge:{collections:['a','b','c'],collectionCoversReady:()=>pending('emblems')},
  addBinder:id=>events.push(id),endZ:0,previous:0,busy:true,woodReady:pending('wood'),
  portal:{prepare:async()=>{}},frame:now=>events.push(now),
  ritualEffects:{artworkReady:null},
  refresh:initial=>{assert.equal(initial,true);return pending('directory');},
  requestAnimationFrame:fn=>frames.push(fn),
  addClearDisplay:()=>pending('clear'),addReflectionDisplay:()=>pending('reflection'),
  addValkyrieDisplay:()=>pending('valkyrie'),addPackDisplay:()=>pending('pack'),
 });
 const ready=vm.runInContext('(async()=>{'+room.slice(start,end)+'})()',context).then(()=>events.push('ready'));
 assert.deepEqual(events,['a','b','c']);
 for(const part of ['wood','emblems','clear','reflection','valkyrie','directory'])finish[part]();
 await tick();
 assert.equal(frames.length,0);
 assert.equal(context.busy,true);
 context.ritualEffects.artworkReady=pending('triptych');
 finish.pack();
 await tick();
 assert.equal(frames.length,0,'artwork announced during seating must be ready before the reveal');
 finish.triptych();
 await tick();
 assert.equal(frames.length,1);
 frames.shift()(123);
 await ready;
 assert.deepEqual(events,['a','b','c',123,'ready']);
 assert.equal(context.busy,false);
});

test('initial directory waits for pagination, shared seats, artwork and tabletop displays',async()=>{
 const start=room.indexOf('  async function refresh('),end=room.indexOf('  const pointerControls=',start);
 const inserted=[],finish={};
 const pending=key=>new Promise(resolve=>{finish[key]=resolve;});
 const context=vm.createContext({
  directoryLoading:false,active:null,busy:true,addresses:new Set(),binders:[],endZ:0,
  count:{},status:{},touchMode:false,seatFor:i=>({row:0}),
  bridge:{list:async cursor=>cursor?pending('page2'):{binders:[{walletAddress:'a'}],nextCursor:'next'}},
  multiplayer:{registerSeats:()=>pending('seats'),seats:['b','a']},
  addBinder:entry=>{inserted.push(entry.walletAddress);return {displayReady:pending(entry.walletAddress)};},
  updateTradeCase:entries=>{assert.equal(entries.length,2);return pending('offers');},
  loadFloorFronts:items=>{assert.equal(items.length,2);return pending('covers');},
 });
 vm.runInContext(room.slice(start,end),context);
 const ready=context.refresh(true);
 await tick();
 assert.deepEqual(inserted,[]);
 finish.page2({binders:[{walletAddress:'b'}]});
 await tick();
 assert.deepEqual(inserted,[]);
 finish.seats();
 await tick();
 assert.deepEqual(inserted,['b','a']);
 finish.a();finish.covers();finish.offers();
 await tick();
 assert.equal(context.directoryLoading,true);
 finish.b();
 await ready;
 assert.equal(context.directoryLoading,false);
 context.bridge.list=async()=>{throw new Error('offline');};
 await assert.rejects(context.refresh(true),/offline/);
 assert.equal(context.directoryLoading,false);
 await context.refresh();
 assert.match(context.count.textContent,/Could not refresh/);
});
