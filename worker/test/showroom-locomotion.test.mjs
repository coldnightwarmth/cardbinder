import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerticalMovement} from '../../showroom-locomotion.mjs';
test('crouch eases down and returns to standing without drift',()=>{
 const m=createVerticalMovement();let y;
 for(let i=0;i<120;i++)y=m.update(1/60,true);
 assert(Math.abs(y-1.36)<1e-6);
 for(let i=0;i<120;i++)y=m.update(1/60,false);
 assert(Math.abs(y-1.65)<1e-6);
});
test('jump is frame-rate independent, cannot double jump, and lands on the floor',()=>{
 for(const dt of [1/30,1/60,1/144]){
  const m=createVerticalMovement();assert(m.jump());assert(!m.jump());let peak=0,y;
  for(let i=0;i<Math.ceil(2/dt);i++){y=m.update(dt,false);peak=Math.max(peak,y);}
  assert(Math.abs(peak-(1.65+2/3))<.005);assert.equal(y,1.65);assert(m.jump());
 }
});
test('jumping from crouch does not stick below the floor or in the air',()=>{
 const m=createVerticalMovement();for(let i=0;i<60;i++)m.update(1/60,true);
 m.jump();let y;for(let i=0;i<180;i++)y=m.update(1/60,true);
 assert(Math.abs(y-1.36)<1e-6);
});
test('jump includes anticipation and landing recovery, and a late press starts a plain jump',()=>{
 const m=createVerticalMovement();m.jump();assert(m.update(.08,false)<1.65);assert(m.pose.jumpTime>0);
 for(let i=0;i<8;i++)m.update(.1,false);
 assert(m.update(.01,false)<1.65);
 for(let i=0;i<4;i++)m.update(.1,false);assert.equal(m.pose.jumpTime,-1);assert(m.jump());assert.equal(m.chain,0);
});
const land=(m,dt=1/120)=>{let guard=0;while(m.landedFor<0&&guard++<1000)m.update(dt,false);};
test('a press at touchdown chains a hop that skips the wind-up and goes higher and faster',()=>{
 const m=createVerticalMovement();m.jump();land(m);
 assert(m.jump());assert.equal(m.chain,1);assert(m.takeHop());assert(!m.takeHop());
 assert(Math.abs(m.boost-1.15)<1e-9);assert(m.pose.jumpTime>=.14);
 let peak=0;while(m.landedFor<0){m.update(1/120,false);peak=Math.max(peak,m.lift);}
 assert(Math.abs(peak-1.07*2/3)<.002);
});
test('a press just before touchdown is remembered, and a late one ends the run',()=>{
 const m=createVerticalMovement();m.jump();
 while(m.pose.jumpTime<.72)m.update(1/120,false);
 assert(m.jump());land(m);m.update(1/120,false);assert.equal(m.chain,1);
 land(m);for(let i=0;i<24;i++)m.update(1/120,false);
 assert(m.jump());assert.equal(m.chain,0);assert.equal(m.boost,1);
});
test('hop height tops out while the chain keeps counting, and a crash ends it',()=>{
 const m=createVerticalMovement();m.jump();
 for(let i=0;i<12;i++){land(m);m.jump();}
 assert.equal(m.chain,12);assert.equal(m.pose.jumpPower,1.42);
 m.crash();assert.equal(m.chain,0);assert.equal(m.boost,1);
});
test('a plain jump falls short of a table top and a chained hop reaches it',async()=>{
 const {groundAt,canWalkAt,tableDepth,TABLE_TOP}=await import('../../showroom-layout.mjs');
 const tables=[{x:3,z:0}],peak=power=>power*2/3;
 assert.equal(groundAt(3,0,tables,peak(1)),0);assert(!canWalkAt(3,0,0,tables,peak(1)));
 assert.equal(groundAt(3,0,tables,peak(1.07)),TABLE_TOP);assert(canWalkAt(3,0,0,tables,peak(1.07)));
 assert.equal(groundAt(0,0,tables,TABLE_TOP),0);
 assert.equal(tableDepth(0,0,tables),0);assert(tableDepth(2.1,0,tables)<tableDepth(2.5,0,tables));
});
