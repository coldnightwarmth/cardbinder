import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURED_WALLET, chairsFor, canWalkAt, groundAt, CHAIR_SEAT, seatFor, walletSeatIndex, walletTableCount } from '../../showroom-layout.mjs';
import { caseDeck, walletOffers } from '../../showroom-case-inventory.mjs';
import { caseHoldings, directoryOffers } from '../src/case-holdings.js';
import { testing } from '../src/index.js';
import { TENSOR_LISTED_CARD_MINTS } from '../../marketplace-status.js';
import { CARD_NFTS } from '../../cardnft-data.js';
import { CARD_NFT_2S } from '../../cardnft2-data.js';

test('the first two wallet slots stay reserved and the featured wallet faces the aisle on the right',()=>{
  for(const seats of [[],['a','b','c','d'],['b',FEATURED_WALLET,'a','c','d'],[FEATURED_WALLET]]){
    const occupied=new Set();
    for(const address of seats){
      const index=walletSeatIndex(address,seats,occupied);
      assert.ok(!occupied.has(index));
      occupied.add(index);
      assert.ok(index>=3||address===FEATURED_WALLET);
      assert.ok(seatFor(index).row<walletTableCount(seats));
    }
    assert.equal(walletSeatIndex(FEATURED_WALLET,seats,new Set()),2);
    assert.deepEqual(seatFor(2),{side:-1,row:0,slot:0});
    assert.ok(walletSeatIndex('late',seats,occupied)>=3);
    assert.equal(walletTableCount(seats),1+Math.ceil(seats.filter(id=>id!==FEATURED_WALLET).length/3));
  }
});

test('the second wallet table adds one permanent chair to the seeded layout',()=>{
  assert.equal(chairsFor(-1,0).length,2);
  assert.equal(chairsFor(-1,1).length,1);
  assert.equal(chairsFor(-1,1)[0].z,-5);
  assert.equal(chairsFor(-1,2).length,0);
});

test('the seeded chairs are consistent across visits and all seats are reachable',()=>{
  const counts=new Set();
  for(const side of [-1,1])for(let row=0;row<60;row+=3){
    const group=[0,1,2].map(i=>chairsFor(side,row+i));
    assert.equal(group.filter(chairs=>chairs.length>0).length,side===-1 && row===0 ? 2 : 1);
    for(const [i,chairs] of group.entries()){
      assert.deepEqual(chairsFor(side,row+i),chairs);
      if(chairs.length)counts.add(chairs.length);
      const tables=[{x:side*3,z:-5*(row+i),chairs}];
      for(const c of chairs){
        assert.ok(c.x*side>4.2 && Math.sin(c.yaw)*side<-.9);
        assert.ok(Math.abs(c.z-tables[0].z)<1.5);
        assert.equal(canWalkAt(c.x,c.z,-90,tables),false);
        assert.equal(groundAt(c.x,c.z,tables,.6),CHAIR_SEAT);
        assert.equal(canWalkAt(0,c.z,-90,tables),true);
      }
    }
  }
  assert.deepEqual([...counts].sort(),[1,2]);
});

test('only a held trade mark or the actual listed mint qualifies in each wallet',()=>{
  const listings=new Map([['print-a','mint-a'],['print-b','mint-b']]);
  const owned={cards:['print-a','print-b','trade','ordinary'],listedMints:['mint-b']};
  assert.deepEqual(walletOffers(owned,['trade','former','print-b'],listings),['trade','print-b']);
  const grouped=caseDeck([
    {walletAddress:'b',ids:['print-b','trade']},
    {walletAddress:'a',ids:['print-a','trade']},
  ]);
  assert.deepEqual(grouped.map(c=>c.stableId),['print-a','print-b','trade']);
  assert.equal(grouped.at(-1).walletAddress,'a');
  assert.deepEqual(caseDeck([]),[]);
});

test('case snapshots match mints and numbered references, and keep unrelated holdings private',()=>{
  const [id,mint]=TENSOR_LISTED_CARD_MINTS.entries().next().value;
  const first=CARD_NFTS[0],stableId='cardnft1:'+first.mint;
  const second=CARD_NFT_2S.find(c=>c.title==='card 10023');
  const snapshot=caseHoldings({mints:[first.mint,mint,'unrelated'],cardRefs:[['cardnft2',10023,'ref-mint']]});
  assert.ok(snapshot.cards.includes(stableId));
  assert.ok(snapshot.cards.includes(second.stableId));
  const marks=[stableId,'cardnft2:card-5'];
  assert.deepEqual(directoryOffers(snapshot,marks),[stableId,id]);
  const row={wallet_address:'a',trade_card_ids_json:JSON.stringify(marks),case_holdings_json:JSON.stringify(snapshot)};
  const old=testing.binderDirectoryEntry(row);
  const current=testing.binderDirectoryEntry(row,true);
  assert.ok(!('caseCardIds' in old));
  assert.deepEqual(current.caseCardIds,[stableId,id]);
  assert.ok(!JSON.stringify(current).includes(second.stableId));
  assert.ok(!JSON.stringify(current).includes(mint));
  assert.deepEqual(testing.binderDirectoryEntry({...row,trade_card_ids_json:'[]'},true).caseCardIds,[id]);
});
