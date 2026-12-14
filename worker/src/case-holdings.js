import { SHOWROOM_CARD_IDS } from './showroom-catalog.js';
import { SUPPORTED_CARD_COLLECTION_RANGES } from './supported-card-index.js';
import { supportedWalletCardIndexes } from './live-data.js';
import { TENSOR_LISTED_CARD_MINTS } from '../../marketplace-status.js';
import { walletOffers } from '../../showroom-case-inventory.mjs';

// The two generated catalogs use different collection orders. Within a
// collection both follow the same source manifest, including numbering gaps.
let index;
function stableIds() {
  if(index)return index;
  const groups=new Map();
  for(const id of SHOWROOM_CARD_IDS){
    const collection=id.split(':')[0];
    if(!groups.has(collection))groups.set(collection,[]);
    groups.get(collection).push(id);
  }
  index=SUPPORTED_CARD_COLLECTION_RANGES.flatMap(([key,start,end])=>{
    const ids=groups.get(key);
    if(ids?.length!==end-start)throw Error('Showroom catalog is stale for '+key);
    return ids;
  });
  return index;
}

const listed=new Set(TENSOR_LISTED_CARD_MINTS.values());
export function caseHoldings(holdings) {
  const ids=stableIds();
  return {
    cards:[...supportedWalletCardIndexes(holdings)].map(i=>ids[i]).sort(),
    listedMints:holdings.mints.filter(mint=>listed.has(mint)),
  };
}

export function directoryOffers(snapshot,marks) {
  return walletOffers(snapshot,marks,TENSOR_LISTED_CARD_MINTS);
}
