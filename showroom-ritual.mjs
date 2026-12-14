import {DRIFELLA_IDS,PIXEL_MOSAIC_IDS} from './showroom-ritual-catalog.mjs';

// The connected room and the local showroom use the same combinations.
export const WALL_ART_MS = 60*60*1000;
export function ritualRecipe(cards) {
  if(cards.length!==3||cards.some(card=>!card?.stableId))return null;
  const ids=cards.map(card=>card.stableId);
  if(ids.every(id=>DRIFELLA_IDS.has(id)) || (DRIFELLA_IDS.has(ids[1]) && [ids[0],ids[2]].every(id=>/^cardnft[12]:/.test(id))))return 'drif-triptych';
  if(ids.every(id=>id.startsWith('clear:')))return 'native';
  if(ids.every(id=>PIXEL_MOSAIC_IDS.has(id)))return 'quarter';
  return null;
}

// Seconds: rise for five, grow for one, then quickly contract and disappear.
export function ritualPose(elapsed) {
  const t=Math.max(0,elapsed);
  if(t<5)return {rise:2.6*(t/5),scale:1,done:false};
  if(t<6)return {rise:2.6,scale:1+(t-5),done:false};
  if(t<6.35)return {rise:2.6,scale:2*(1-(t-6)/.35)**2,done:false};
  return {rise:2.6,scale:0,done:true};
}
