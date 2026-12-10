// Vertical movement shared by the local player and remote peers. The hop
// chain matches the 111k tunnel so a jump feels the same in both places.
export const SHOWROOM_EYE_HEIGHT=1.65;
export const CROUCH_DEPTH=.29;
export const JUMP_DURATION=1.1;
export const JUMP_TAKEOFF=.14;
export const JUMP_FLIGHT=2/3;
export const MAX_HOP_POWER=1.42;
export const HOP_GRACE=.2;      // the ground leaves a hop's shove alone this long after touchdown
const LANDED=JUMP_TAKEOFF+JUMP_FLIGHT;
const HOP_WINDOW=.13;           // press this close to touchdown (either side) for a clean hop
const HOP_GAIN=1.15;            // each clean hop: 15% faster than you already were
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function jumpHeight(time,power=1){
 const flight=time-JUMP_TAKEOFF;
 return flight>0&&flight<JUMP_FLIGHT?(power||1)*(4*flight-6*flight*flight):0;
}
// How far the eye sits above the feet, leaving the jump's own lift aside.
export function eyeAboveFeet(crouch=0,jumpTime=-1){
 const anticipation=jumpTime>=0&&jumpTime<JUMP_TAKEOFF?.075*Math.sin(Math.PI*jumpTime/JUMP_TAKEOFF):0;
 const landing=jumpTime>LANDED&&jumpTime<JUMP_DURATION?.10*Math.sin(Math.PI*(jumpTime-LANDED)/(JUMP_DURATION-LANDED)):0;
 return SHOWROOM_EYE_HEIGHT-clamp(crouch,0,1)*CROUCH_DEPTH-anticipation-landing;
}
// Jumps can chain the moment you touch down. Pressing right at touchdown (or
// just before it: the press is remembered) skips the wind-up, and each clean
// hop carries a little more speed and goes a little higher, up to a cap.
export function createVerticalMovement(){
 let crouch=0,jumpTime=-1,power=1,chain=0,queued=-1,grounded=0,hopped=false;
 let falling=false,pressedAt=-1,clock=0; // dropping off an edge, not part of a jump
 let aloft=false;                        // jumped off an edge: the arc ends in mid-air, so a hop waits for the ground
 function launch(clean){
  chain=clean?chain+1:0;
  power=clean?Math.min(MAX_HOP_POWER,1+.07*chain):1;
  jumpTime=clean?JUMP_TAKEOFF:0; // a clean hop leaves straight away
  grounded=0;queued=-1;hopped=clean;
 }
 return {
  get pose(){return {crouch,jumpTime,jumpPower:power};},
  setAloft(on){aloft=on;},
  get chain(){return chain;},
  // horizontal speed earned by chaining clean hops
  get boost(){return HOP_GAIN**chain;},
  // ran into something at speed: the run is over
  crash(){chain=0;queued=-1;},
  // seconds since the feet touched down (-1 while in the air)
  get landedFor(){return falling||(jumpTime>=0&&jumpTime<LANDED)?-1:grounded;},
  get lift(){return jumpHeight(jumpTime,power);},
  get descending(){return jumpTime>=JUMP_TAKEOFF+JUMP_FLIGHT/2&&jumpTime<LANDED;},
  // the feet met something on the way down (a table): the jump ends here
  touchdown(){if(jumpTime>=JUMP_TAKEOFF&&jumpTime<LANDED)jumpTime=LANDED;},
  // walking off an edge; a press just before the drop ends counts as a hop
  setFalling(on){
   if(falling&&!on&&pressedAt>=0&&clock-pressedAt<HOP_WINDOW){falling=false;pressedAt=-1;grounded=0;launch(true);return;}
   falling=on;if(!on)pressedAt=-1;
  },
  // true once per clean hop, so the caller can add a forward shove
  takeHop(){const h=hopped;hopped=false;return h;},
  jump(){
   if(falling&&(jumpTime<0||jumpTime>=LANDED)){pressedAt=clock;return true;}
   if(jumpTime<0){launch(false);return true;}
   if(jumpTime>=LANDED&&aloft){pressedAt=clock;return true;}
   if(jumpTime>=LANDED){launch(jumpTime-LANDED<HOP_WINDOW);return true;}
   if(jumpTime>=LANDED-HOP_WINDOW){queued=jumpTime;return true;}
   return false;
  },
  update(dt,duck){
   dt=clamp(dt,0,.1);clock+=dt;
   if(jumpTime>=0){
    jumpTime+=dt;
    if(queued>=0&&jumpTime>=LANDED&&(aloft||falling)){pressedAt=clock;queued=-1;} // hop once down
    else if(queued>=0&&jumpTime>=LANDED)launch(true);
    else if(jumpTime>=JUMP_DURATION)jumpTime=-1;
   }
   if(!falling&&(jumpTime<0||jumpTime>=LANDED)){
    grounded+=dt;
    if(grounded>.3&&chain)chain=0; // standing around ends the run
   }
   crouch+=((duck&&jumpTime<0?1:0)-crouch)*(1-Math.exp(-dt*12));
   return this.eye;
  },
  // eye height above the ground under the feet (read again after a touchdown)
  get eye(){return eyeAboveFeet(crouch,jumpTime)+jumpHeight(jumpTime,power);},
 };
}
