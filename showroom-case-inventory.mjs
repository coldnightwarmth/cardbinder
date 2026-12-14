// The case belongs to the public wallet row. A trade flag belongs to its
// particular owner. A marketplace listing belongs to one specific mint.
export function walletOffers(holdings, tradeCardIds, listings) {
  const owned=new Set(holdings.cards),mints=new Set(holdings.listedMints);
  const offers=new Set();
  for(const id of tradeCardIds)if(owned.has(id))offers.add(id);
  for(const [id,mint] of listings)if(mints.has(mint))offers.add(id);
  return [...offers];
}

// Deal across wallets, preserving each binder's order and showing a print once.
export function caseDeck(rows) {
  const seen=new Set(),cards=[];
  const stacks=rows.slice().sort((a,b)=>a.walletAddress.localeCompare(b.walletAddress));
  for(let i=0;stacks.length;i++){
    for(let j=0;j<stacks.length;){
      const {walletAddress,ids}=stacks[j];
      if(i>=ids.length){stacks.splice(j,1);continue;}
      const stableId=ids[i];
      if(!seen.has(stableId)){cards.push({walletAddress,stableId});seen.add(stableId);}
      j++;
    }
  }
  return cards;
}
