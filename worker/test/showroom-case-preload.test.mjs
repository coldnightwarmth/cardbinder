import test from 'node:test';
import assert from 'node:assert/strict';
import {casePreloadJobs,createCasePreloader} from '../../showroom-case-preload.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('case warming preserves space for a selection and skips oversized sprite sheets',()=>{
  const mb=1024*1024;
  const cards=[3,244,5,3,9,1];
  const jobs=casePreloadJobs(cards,size=>size*mb,12*mb,2,()=>true);
  assert.deepEqual(jobs.map(job=>job.card),[3,5,3,1]);
  assert.deepEqual(jobs.map(job=>job.effects),[true,true,false,false]);
});

test('a click stops pending tray uploads, including completed decodes awaiting idle time',async()=>{
  const idle=[],events=[];
  const loader=createCasePreloader({
    idle:()=>new Promise(resolve=>idle.push(resolve)),concurrency:2,
    prepare:async card=>{events.push('read '+card);return card;},
    warm:card=>events.push('upload '+card),
  });
  loader.start([1,2,3,4]);
  assert.equal(idle.length,2);
  idle.shift()();await tick();
  loader.stop();
  for(const run of idle.splice(0))run();
  await tick();
  assert.deepEqual(events,['read 1']);
});

test('switching trays ignores stale results and a failed speculative request does not stop the next card',async()=>{
  const uploaded=[];
  let release;
  const loader=createCasePreloader({
    idle:tick,concurrency:1,
    prepare:async card=>{
      if(card===1)return new Promise(resolve=>{release=resolve;});
      if(card===3)throw Error('offline');
      return card;
    },
    warm:card=>uploaded.push(card),
  });
  loader.start([1,2]);await tick();
  loader.start([3,4]);release(1);
  for(let i=0;i<5;i++)await tick();
  assert.deepEqual(uploaded,[4]);
});
