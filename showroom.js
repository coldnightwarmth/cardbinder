import { ASSET_BASE } from "./asset-origin.mjs";
import {createPoseState} from './drifmaker-poses.mjs?v=5';
import {createVerticalMovement,HOP_GRACE} from './showroom-locomotion.mjs?v=3';
import {createShowroomPointerLock} from './showroom-pointer-lock.mjs';
import {createChatInput} from './showroom-chat.js?v=5';
import {createShowroomRitualEffects,ritualPixelRatio} from './showroom-ritual-effects.js?v=6';
import { createExhibitBudget } from './showroom-exhibit-lod.js?v=4';
import { createSceneIndex } from './showroom-scene-index.mjs';
import { createShowroomPickupLayer, createPickupView } from './showroom-pickup-layer.mjs?v=3';
import { createShowroomMultiplayer } from './showroom-multiplayer.js?v=54';
import { createShowroomSky } from './showroom-sky.js?v=5';
import * as THREE from 'three';
import { createShowroomColumns } from './showroom-columns.js?v=14';
import { createShowroomPortal } from './showroom-portal.js?v=11';
import { createShowroomSpeech } from './showroom-speech.js?v=7';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { createResolutionBudget, createShowroomQuality } from './showroom-performance.mjs?v=2';
import { createContactShadows } from './showroom-contact-shadows.mjs?v=3';
import { createShowroomRipples } from './showroom-ripples.js?v=players-1';
import { createShowroomNameplate } from './showroom-nameplate.js?v=compact-3';
import { createShowroomStars } from './showroom-stars.js?v=subfloor-2';

import { Reflector } from './vendor/Reflector.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js?v=three-r165-room-env-1';

import { seatFor, canWalkAt, groundAt, tableDepth, facingStart, FEATURED_WALLET,
  walletSeatIndex, walletTableCount, chairsFor } from './showroom-layout.mjs?v=collection-rows-5';
import { createChairInstaller } from './showroom-furniture.js?v=3';
import { createTradeCase } from './showroom-trade-case.js?v=8';
import { caseDeck } from './showroom-case-inventory.mjs?v=1';

export async function initShowroom(bridge) {
  // Capture before normalizing /show's URL; diagnostics never affect ordinary visits.
  const diagnosticsRequested=new URLSearchParams(location.search).has('perf');
  const multiplayerLocal=location.hostname==='localhost'&&new URLSearchParams(location.search).has('multiplayerLocal');
  const canvas = document.createElement('canvas');
  canvas.id = 'showroomCanvas'; canvas.setAttribute('aria-label', 'First person card show floor');
  document.body.prepend(canvas);
  const hud = document.createElement('div'); hud.id = 'showroomHud';
  hud.innerHTML = `<div id="showroomTop"><div class="showroom-title"><small>CARDS.ART / COMMUNITY</small><strong>The show floor</strong><span id="showroomCount">Loading public binders…</span></div><a href="/">Home</a><button id="showroomReturn">Back to table</button></div><div id="showroomCrosshair"></div><div id="showroomHint"><span id="showroomStatus" role="status">WASD to walk · Mouse to look · Esc to release mouse</span> <button id="showroomEnter">Enter show floor</button></div><div id="showroomTouchJoystick" role="application" aria-label="Movement joystick" hidden><div id="showroomTouchJoystickBase"><span id="showroomTouchJoystickThumb"></span></div></div><button id="showroomOpenBinder" type="button" hidden>Open</button>`;
  document.body.append(hud);
  const leave = document.createElement('a');
  leave.id='showroomLeave'; leave.textContent='Leave Show Room'; leave.hidden=true;
  leave.href='/';
  const legacyReturn=new URLSearchParams(location.search).get('returnTo');
  let savedReturn='';
  try {
    if(legacyReturn) sessionStorage.setItem('cards:showroom-return',legacyReturn);
    savedReturn=sessionStorage.getItem('cards:showroom-return') || '';
  } catch {}
  const returnTo=legacyReturn || savedReturn || document.referrer;
  if(location.pathname!=='/show/' || location.search || location.hash) {
    history.replaceState(history.state,'','/show/');
  }
  try {
    const destination=new URL(returnTo || '/',location.origin);
    if(destination.origin===location.origin && !/^\/show\/?$/.test(destination.pathname)) {
      leave.href=destination.pathname+destination.search+destination.hash;
    }
  } catch { /* Invalid return destinations go to the main page. */ }
  hud.append(leave);
  let resumeOnEscapeRelease=false;
  document.addEventListener('keyup',event=>{if(event.code==='Escape'&&resumeOnEscapeRelease){resumeOnEscapeRelease=false;if(!active&&!busy&&!columns?.selecting)lock();}},true);
  document.addEventListener('keydown',event=>{
    if(!['Escape','Tab','Enter'].includes(event.code)||active||busy||columns?.selecting||event.isComposing)return;
    const menuOpen=!leave.hidden;
    // The open menu uses normal keyboard focus; Escape and Enter still resume.
    if(menuOpen&&event.code==='Tab')return;
    // Let focused menu links retain their native keyboard navigation.
    if(menuOpen&&event.code!=='Escape'&&event.target.closest?.('select,option'))return;
    if(menuOpen&&event.code==='Enter'&&event.target.closest?.('a[href]'))return;
    // Enter in the menu belongs to the focused chat input/send control.
    if(event.code==='Enter'&&menuOpen&&hud.querySelector('#showroomChat input')?.value.trim())return;
    event.preventDefault();event.stopPropagation();if(event.repeat)return;
    // Some browsers deliver Escape after its native unlock event. Do not
    // interpret that same press as a request to capture the mouse again.
    if(event.code==='Escape'&&performance.now()-lastNativeUnlockAt<100)return;
    if(menuOpen&&event.code==='Escape'){resumeOnEscapeRelease=true;return;}
    if(menuOpen)lock();else releaseControls();
  },true);
  const status = hud.querySelector('#showroomStatus'), count = hud.querySelector('#showroomCount');
  const touchJoystick = hud.querySelector('#showroomTouchJoystick');
  const touchJoystickBase = hud.querySelector('#showroomTouchJoystickBase');
  const touchJoystickThumb = hud.querySelector('#showroomTouchJoystickThumb');
  const openBinderButton = hud.querySelector('#showroomOpenBinder');
  let favoritesReady=false;
  const favoritesButton=document.createElement('button');favoritesButton.id='showroomFavorites';
  favoritesButton.type='button';favoritesButton.hidden=true;favoritesButton.setAttribute('aria-label','Open favorite cards binder');
  favoritesButton.title='Favorite cards';favoritesButton.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.78 5.63 6.22.91-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.93 1.06-6.2L3 9.54l6.22-.91Z"/></svg>';
  hud.append(favoritesButton);favoritesButton.onclick=()=>void openFavorites();
  const favoritesEmpty=document.createElement('div');favoritesEmpty.id='showroomFavoritesEmpty';favoritesEmpty.hidden=true;
  favoritesEmpty.setAttribute('role','status');favoritesEmpty.textContent='No favorites yet. Star a card to add it to this local binder';hud.append(favoritesEmpty);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, stencil:true });
  const diagnostics=diagnosticsRequested
    ? (await import('./showroom-diagnostics.mjs')).createShowroomDiagnostics({renderer,canvas}) : null;
  const showroomMaxRatio=Math.min(devicePixelRatio,2);
  const resolution=createResolutionBudget(showroomMaxRatio);
  const quality=createShowroomQuality(1),exhibitBudget=createExhibitBudget();
  let qualitySettings=quality.settings,lastExhibitUpdate=0;
  // A finer pixel grid retains small exhibit artwork. Keep a quality floor so
  // adaptive resolution cannot turn cards into unreadable blocks on Retina screens.
  // Nearest-neighbor presentation includes the portal without another render pass.
  // Expanded binders and card viewers retain their independent full-res canvases.
  let ritualCameraMode=null;
  // The canvas is presented with nearest-neighbour scaling. When one rendered
  // pixel covers a whole number of device pixels the blocks are all the same size
  // and stop shimmering as the camera turns, so snap to that grid whenever a
  // block is at least two device pixels wide. (At 1x density the nearest whole
  // number is one device pixel, which would remove the pixelated look, so 1x
  // screens keep the original 0.75 ratio.)
  const snapPixelGrid=ratio=>{const block=Math.round(devicePixelRatio/ratio);return block>=2?devicePixelRatio/block:ratio;};
  const showroomPixelRatio=ratio=>ritualPixelRatio(ritualCameraMode,devicePixelRatio,snapPixelGrid(Math.max(.6,ratio/showroomMaxRatio*.75)));
  canvas.style.imageRendering='pixelated';
  renderer.setPixelRatio(showroomPixelRatio(resolution.ratio)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  // The reflective floor supplies grounding without unstable shadow-map passes.
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, .05, 600);
  const sceneIndex=createSceneIndex(scene);
  const sky=createShowroomSky();scene.add(sky.object);
  // The room itself never moves. Static descendants can keep their world
  // matrices between the main and reflection passes.
  scene.updateMatrix();scene.matrixAutoUpdate=false;
  camera.position.set(0, 1.65, 3.5); camera.rotation.order = 'YXZ';
  camera.rotation.x = -.12;
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, .025).texture;
  environment.dispose(); pmrem.dispose();
  const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x867766, 2.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffeedb, 3.3); sun.position.set(-3, 9, 4); scene.add(sun, sun.target);

  const fill=new THREE.DirectionalLight(0xc8dcff,1.3); fill.position.set(4,5,-8);scene.add(fill);
  const wood = new THREE.MeshStandardMaterial({ roughness:.82, metalness:0, envMapIntensity:.16 });
  const metal = new THREE.MeshStandardMaterial({ color:0x5e6369, metalness:.85, roughness:.27 });
  const trim = new THREE.MeshStandardMaterial({ color:0x383533, metalness:.4, roughness:.42 });
  function box(w,h,d,mat,x,y,z,parent=scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); mesh.position.set(x,y,z);
    mesh.castShadow=true; mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  function createEvilTableGhost() {
    const count=1400;
    const positions=new Float32Array(count*3);
    const phases=new Float32Array(count);
    const drifts=new Float32Array(count);
    const sizes=new Float32Array(count);
    const veils=new Float32Array(count);
    let seed=0x51a7e1;
    const random=()=>{
      seed|=0;seed=seed+0x6D2B79F5|0;
      let value=Math.imul(seed^seed>>>15,1|seed);
      value=value+Math.imul(value^value>>>7,61|value)^value;
      return ((value^value>>>14)>>>0)/4294967296;
    };
    const spread=radius=>(random()+random()+random()-1.5)*radius;
    const write=(index,x,y,z,veil=1,drift=.025,size=8)=>{
      const offset=index*3;
      positions[offset]=x;positions[offset+1]=y;positions[offset+2]=z;
      phases[index]=random()*Math.PI*2;
      drifts[index]=drift*(.55+random()*.9);
      sizes[index]=size*(.72+random()*.62);
      veils[index]=veil*(.72+random()*.28);
    };
    // Roughly eight head lengths tall, with a defined neck, shoulders,
    // hips, knees, wrists and planted feet. Local +Z is the face direction.
    const ellipsoid=(index,cx,cy,cz,rx,ry,rz,drift=.012)=>{
      const angle=random()*Math.PI*2, v=1-2*random();
      const radial=.65+random()*.35, ring=Math.sqrt(1-v*v);
      write(index,cx+Math.cos(angle)*ring*rx*radial,cy+v*ry*radial,
        cz+Math.sin(angle)*ring*rz*radial,1,drift,6.5);
    };
    for(let index=0;index<count;index++) {
      const part=random(), side=random()<.5?-1:1;
      if(part<.14) {
        ellipsoid(index,0,1.905,.015,.10,.135,.115);
      } else if(part<.18) {
        ellipsoid(index,0,1.735,0,.065,.065,.065);
      } else if(part<.47) {
        const t=random(), y=1.03+t*.66;
        const width=t<.35 ? .155-t*.05 : .137+(t-.35)/.65*.10;
        const angle=random()*Math.PI*2, radial=.6+random()*.4;
        write(index,Math.cos(angle)*width*radial,y,
          Math.sin(angle)*(.105+.025*t)*radial,1,.012,6.8);
      } else if(part<.66) {
        const t=random(), upper=t<.5;
        const x=side*(upper ? .235+t*.09 : .28-(t-.5)*.025);
        const radius=upper ? .055-t*.025 : .042-(t-.5)*.026;
        const angle=random()*Math.PI*2;
        write(index,x+Math.cos(angle)*radius,1.62-t*.68,
          .015+Math.sin(angle)*radius+t*.045,1,.013,6.2);
      } else if(part<.70) {
        ellipsoid(index,side*.267,.91,.07,.037,.075,.028);
      } else if(part<.94) {
        const t=random(), angle=random()*Math.PI*2;
        const radius=t<.5 ? .09-t*.075 : .065-(t-.5)*.06;
        write(index,side*(.105+t*.045)+Math.cos(angle)*radius,
          1.04-t*.94,Math.sin(angle)*radius*.9,1,.009,6.5);
      } else if(part<.99) {
        // The sole remains at floor level, including during particle drift.
        ellipsoid(index,side*.15,.045,.075,.057,.043,.125,.003);
      } else {
        write(index,spread(.40),.12+random()*1.86,spread(.22),.32,.035,5.5);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geometry.setAttribute('phase',new THREE.BufferAttribute(phases,1));
    geometry.setAttribute('drift',new THREE.BufferAttribute(drifts,1));
    geometry.setAttribute('pointSize',new THREE.BufferAttribute(sizes,1));
    geometry.setAttribute('veil',new THREE.BufferAttribute(veils,1));
    const material=new THREE.ShaderMaterial({
      uniforms:{
        time:{value:0},
        pixelRatio:{value:Math.min(devicePixelRatio,2)},
        coreColor:{value:new THREE.Color(0x030306)},
        edgeColor:{value:new THREE.Color(0x222331)},
      },
      vertexShader:`
        uniform float time;
        uniform float pixelRatio;
        attribute float phase;
        attribute float drift;
        attribute float pointSize;
        attribute float veil;
        varying float vVeil;
        varying float vPulse;
        void main() {
          vec3 shifted=position;
          shifted.x+=sin(time*.58+position.y*3.7+phase)*drift;
          shifted.z+=cos(time*.43+position.y*2.9+phase*.73)*drift*.8;
          shifted.y=max(.002,shifted.y+sin(time*.71+phase*.41)*drift*.24);
          vec4 viewPosition=modelViewMatrix*vec4(shifted,1.);
          gl_Position=projectionMatrix*viewPosition;
          gl_PointSize=pointSize*pixelRatio*clamp(2./max(1.,-viewPosition.z),.32,1.3);
          vVeil=veil;
          vPulse=.5+.5*sin(time*.82+phase);
        }
      `,
      fragmentShader:`
        uniform vec3 coreColor;
        uniform vec3 edgeColor;
        varying float vVeil;
        varying float vPulse;
        void main() {
          float distanceFromCenter=length(gl_PointCoord-vec2(.5));
          float particle=1.-smoothstep(.19,.5,distanceFromCenter);
          if(particle<.01) discard;
          float core=1.-smoothstep(.03,.35,distanceFromCenter);
          vec3 color=mix(edgeColor,coreColor,core);
          gl_FragColor=vec4(color,particle*vVeil*(.58+vPulse*.24));
        }
      `,
      transparent:true,
      depthWrite:false,
      blending:THREE.NormalBlending,
      toneMapped:false,
    });
    const ghost=new THREE.Points(geometry,material);
    ghost.name='evil-biscuit-table-ghost';
    // The three evil binders occupy the first right-hand table at x=3, z=0.
    // Moving farther from the aisle places the figure immediately behind it.
    ghost.position.set(4.28,0,.04);
    ghost.rotation.y=-Math.PI/2;
    ghost.frustumCulled=false;
    return ghost;
  }
  const evilTableGhost=createEvilTableGhost();scene.add(evilTableGhost);
  const speech=createShowroomSpeech(evilTableGhost);
  // Planar reflection uses the r165 Reflector bundled alongside the site's Three.js.
  const ripples=createShowroomRipples();
  let floorReflectionSize=qualitySettings.reflectionSize;
  const shader = THREE.UniformsUtils.clone(Reflector.ReflectorShader.uniforms);
  shader.footsteps={value:ripples.steps};
  shader.rippleTime={value:0};
  shader.horizonColor={value:new THREE.Color()};
  shader.strength={value:.27}; shader.texel={value:new THREE.Vector2(1/floorReflectionSize,1/floorReflectionSize)};
  const floor = new Reflector(new THREE.PlaneGeometry(2000,2000), {
    textureWidth:floorReflectionSize,textureHeight:floorReflectionSize,multisample:0,color:0x25272b,
    shader:{ uniforms:shader, vertexShader:Reflector.ReflectorShader.vertexShader
      .replace('void main()', 'varying vec3 floorWorld;\nvoid main()')
      .replace('void main() {', 'void main() {\nfloorWorld = (modelMatrix * vec4(position, 1.)).xyz;'),
      fragmentShader:`
        varying vec3 floorWorld;
        uniform vec4 footsteps[16];
        uniform float rippleTime;
        uniform vec3 color;
        uniform vec3 horizonColor;
        uniform sampler2D tDiffuse;
        uniform float strength;
        uniform vec2 texel;
        varying vec4 vUv;
        void main() {
          vec2 rippleSlope=vec2(0.);
          float rippleLight=0.;
          for(int i=0;i<16;i++) {
            float age=rippleTime-footsteps[i].z;
            if(age<0. || age>2.9 || footsteps[i].w<.5) continue;
            vec2 delta=floorWorld.xz-footsteps[i].xy;
            // Outside the wave band its contribution is below display precision.
            float radius=length(delta);
            if(abs(radius-(.06+age*.65))>.6) continue;
            float wave=radius-(.06+age*.65);
            float envelope=exp(-wave*wave/ .018)
              * smoothstep(0.,.16,age)*pow(1.-age/2.9,2.);
            float crest=cos(wave*42.);
            rippleSlope+=delta/max(radius,.001)*sin(wave*42.)*envelope;
            rippleLight+=crest*envelope;
          }
          vec2 uv=vUv.xy/vUv.w + rippleSlope*.0018;

          vec3 reflected=texture2D(tDiffuse,uv).rgb*.28;
          reflected+=texture2D(tDiffuse,uv+texel*vec2(2.,0.)).rgb*.18;
          reflected+=texture2D(tDiffuse,uv-texel*vec2(2.,0.)).rgb*.18;
          reflected+=texture2D(tDiffuse,uv+texel*vec2(0.,2.)).rgb*.18;
          reflected+=texture2D(tDiffuse,uv-texel*vec2(0.,2.)).rgb*.18;
          float fade=1.-smoothstep(12.,65.,vUv.w);
          gl_FragColor=vec4(mix(color,reflected,strength*fade),1.);
          gl_FragColor.rgb += vec3(.065,.08,.09)*max(0.,rippleLight) - vec3(.009)*max(0.,-rippleLight);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb=mix(gl_FragColor.rgb,horizonColor,smoothstep(18.,85.,vUv.w));
        }`,
    },
  });
  // Let the submerged stars show through while tables and binders still occlude them.
  floor.material.uniforms.footsteps.value=ripples.steps;
  floor.material.depthWrite=false;
  floor.rotation.x=-Math.PI/2;scene.add(floor);
  const stars=createShowroomStars();scene.add(stars.object);
  // Keep the interaction outline and particles out of the reflection pass.
  const reflect=floor.onBeforeRender;
  const reflectedView=new THREE.Matrix4(), reflectedProjection=new THREE.Matrix4();
  let reflectionReady=false, reflectionAt=0;
  floor.onBeforeRender=function(...args) {
    const viewCamera=args[2] || camera;
    // A moving camera needs a matching reflected view every frame. Throttling
    // it reuses an old projection and makes sharp doorway edges jump.
    const viewUnchanged=reflectedView.equals(viewCamera.matrixWorld) && reflectedProjection.equals(viewCamera.projectionMatrix);
    // Picking a card changes only the tray, above the opaque table top.
    if(reflectionReady && viewUnchanged && active?.tradeCase && active.viewing)return;
    if(reflectionReady && viewUnchanged && performance.now()-reflectionAt<qualitySettings.reflectionInterval && !busy)return;
    if(reflectionReady && performance.now()-reflectionAt<1000 && !sceneDirty && !busy && reflectedView.equals(viewCamera.matrixWorld)
      && reflectedProjection.equals(viewCamera.projectionMatrix)) return;
    reflectedView.copy(viewCamera.matrixWorld);reflectedProjection.copy(viewCamera.projectionMatrix);reflectionReady=true;reflectionAt=performance.now();
    const visible=outline.visible, ghostVisible=evilTableGhost.visible;
    outline.visible=false;stars.object.visible=false;evilTableGhost.visible=false;
    const portalVisible=portal.surface.visible;portal.surface.visible=false;
    const hiddenPlayers=[];
    for(const object of sceneIndex.reflectionExcluded)if(object.visible){hiddenPlayers.push(object);object.visible=false;}
    const stencilMaterials=[];
    for(const object of sceneIndex.renderables) {
      for(const material of (Array.isArray(object.material)?object.material:[object.material])) {
        if(material?.stencilWrite) {stencilMaterials.push(material);material.stencilWrite=false;}
      }
    }
    const restoreExhibits=exhibitBudget.reflection();
    try { reflect.apply(this,args); }
    finally {
      restoreExhibits();
      for(const player of hiddenPlayers)player.visible=true;
      for(const material of stencilMaterials)material.stencilWrite=true;
      outline.visible=visible;stars.object.visible=true;evilTableGhost.visible=ghostVisible;portal.surface.visible=portalVisible;
    }
  };
  let sceneDirty=true, multiplayerDirty=false, lastViewKey=NaN, lastDrawAt=0;
  const IDLE_FRAME_MS=46;
  // Additive star sprites are pure overdraw; thin them out on tiers that are struggling.
  const STAR_COUNT_BY_TIER=[14000,24000,36000];
  const contactShadows=createContactShadows({scene,light:sun.position,onChange:()=>{sceneDirty=true;}});
  // The binder whose shadow is following it through a pickup or a return.
  let shadowFollow=null;
  let showroomBuffersSuspended=false;
  function suspendShowroomBuffers() {
    if(showroomBuffersSuspended)return;
    showroomBuffersSuspended=true;
    // The binder and individual card use their own WebGL contexts. Release the
    // showroom's largest offscreen target while either is active so multi-million
    // vertex clear-card models fit reliably on mobile GPUs.
    floor.getRenderTarget().setSize(1,1);
    portal.suspend();
    renderer.renderLists.dispose();
  }
  function restoreShowroomBuffers() {
    if(!showroomBuffersSuspended)return;
    showroomBuffersSuspended=false;
    floor.getRenderTarget().setSize(floorReflectionSize,floorReflectionSize);
    reflectionReady=false;sceneDirty=true;
  }
  // The showroom has only a dark theme; don't fetch/decode the unused light map.
  const woodReady=new THREE.TextureLoader().loadAsync(new URL('/assets/ui/table-wood-seamless.png',ASSET_BASE).href).then(texture=>{
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(1,2);
    wood.map=texture;wood.needsUpdate=true;sceneDirty=true;
  }).catch(error=>console.warn('Using the table wood tint',error));
  let currentTheme;
  function theme() {
    const light=false;
    if(light===currentTheme)return;
    currentTheme=light;sceneDirty=true;
    stars.theme(light);
    scene.background=new THREE.Color(light ? 0xe4e2de:0x181d23);
    sky.setTheme(scene.background,light);
    scene.fog=new THREE.Fog(scene.background, 14, 75);
    floor.material.uniforms.horizonColor.value.copy(scene.background).convertLinearToSRGB();
    floor.material.uniforms.color.value.set(light?0xb7b6b3:0x15191f);
    floor.material.uniforms.strength.value=light?.23:.34;
    metal.color.set(light?0x73787c:0x555d66);
    wood.color.set(light?0xf2e5d2:0xb09376); wood.needsUpdate=true;
    evilTableGhost.material.uniforms.coreColor.value.set(light?0x161b24:0xf1f7ff);
    evilTableGhost.material.uniforms.edgeColor.value.set(light?0x505b70:0xa6c7ed);
    hemi.intensity=light?2.8:2.1;
    sun.intensity=light?3.3:3.8;
  }
  new MutationObserver(theme).observe(document.body,{attributes:true,attributeFilter:['class']}); theme();

  const tables=[], binders=[], addresses=new Set(), keys=new Set();
  const verticalMovement=createVerticalMovement(),poseState=createPoseState();
  // Where the feet are: the surface under them, a drop in progress, the eased
  // view after a step or landing, and the shove left over from clean hops.
  const body={ground:0,feet:0,fall:0,stepLag:0,leapt:false,kx:0,kz:0};
  const cancelPose=()=>{poseState.cancel();camera.userData.pose=poseState.value;};
  let endZ=-8, active=null, hovered=null, busy=true, directoryLoading=false;
  let columns=null, hoveredColumn=null, sharedRowsBuilt=0;
  const portal=createShowroomPortal({renderer,scene,camera,
    canWalkOutside:(x,z)=>canWalkAt(x,z,endZ,tables,body.feet)||(tableDepth(x,z,tables)<tableDepth(camera.position.x,camera.position.z,tables)&&canWalkAt(x,z,endZ,[],0)),
    canWalkRoom:(x,z)=>columns?.canWalk(x,z) ?? true,
    onCross:()=>{outline.visible=false;hovered=null;},
  });
  columns=createShowroomColumns({room:portal.room,camera,renderer,bridge,
    resume:()=>{if(!touchMode)lock(true);},
    onLocalRitual:(kind,done)=>ritualEffects.localRitual(kind,done,portal.inside,multiplayer.network.now()),
  });
  function activateColumn(column=hoveredColumn) {
    if(!column)return false;
    if(column.card || column.ritual)return columns.activate(column);
    keys.clear();releaseTouchInputs();document.exitPointerLock?.();
    return columns.activate(column);
  }
  const ritualEffects=createShowroomRitualEffects({room:portal.room,renderer,onDirty:()=>{sceneDirty=true;},onCameraChange:mode=>{
    ritualCameraMode=mode;canvas.style.imageRendering=mode==='native'?'auto':'pixelated';
    renderer.setPixelRatio(showroomPixelRatio(resolution.ratio));sceneDirty=true;
  }});
  const multiplayer=createShowroomMultiplayer({local:multiplayerLocal,scene,room:portal.room,camera,portal,bridge,columns,ripples,onDirty:()=>{multiplayerDirty=true;},
    onRoomState:(state,id,now)=>ritualEffects.sync(state,id,now),onOwnChat:text=>chat.record(text),onOtherChat:text=>chat.record(text,false)});
  const chat=createChatInput(hud,multiplayer.network,{resume:()=>lock(true)});
  function releaseControls(){
    fallback=false;dragging=false;keys.clear();releaseTouchInputs();
    pointerControls.release();leave.hidden=false;hud.querySelector('#showroomEnter').hidden=false;chat.focus();
  }
  const roomLighting={scene,renderer,lights:[hemi,sun,fill]};
  const pickupLayer=createShowroomPickupLayer(roomLighting);
  const renderWorld=()=>portal.render();
  let pickupView=null;
  const renderShowroom=(landing=false)=>{
    diagnostics?.begin();
    try {
      if(pickupView && !landing) {
        renderWorld();
        if(active?.group.visible)pickupView.render();
      } else pickupLayer.render(renderWorld,camera);
    } finally {diagnostics?.end({inside:portal.inside});}
  };
  let fallback=false, dragging=false, dragged=false, touchMode=false, touchLook=null;
  let suppressTouchClickUntil=0;
  let touchJoystickPointerId=null;
  const touchMove={x:0,y:0};
  let lastNativeUnlockAt=-Infinity;
  const ray=new THREE.Raycaster(), center=new THREE.Vector2(), mousePoint=new THREE.Vector2();
  const outline=new THREE.Group(); outline.visible=false; scene.add(outline);
  const outlineBounds=new THREE.Box3();
  const outlineBox=new THREE.Box3Helper(outlineBounds,0xffdd8c);outline.add(outlineBox);
  const outlineInverse=new THREE.Matrix4(),outlineTransform=new THREE.Matrix4(),outlineMeshBounds=new THREE.Box3();
  function fitBinderOutline(group,localBounds) {
    group.updateWorldMatrix(true,!localBounds);
    outlineInverse.copy(group.matrixWorld).invert();outlineBounds.makeEmpty();
    if(localBounds)outlineBounds.copy(localBounds);
    else group.traverseVisible(object=>{
      if(!object.isMesh || !object.geometry)return;
      // Instanced page geometry is centered at the origin; its instances are
      // shifted into the closed binder. Bound the instances, not the template.
      if(object.isInstancedMesh && !object.boundingBox)object.computeBoundingBox();
      if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
      outlineTransform.multiplyMatrices(outlineInverse,object.matrixWorld);
      outlineMeshBounds.copy(object.isInstancedMesh ? object.boundingBox : object.geometry.boundingBox).applyMatrix4(outlineTransform);
      outlineBounds.union(outlineMeshBounds);
    });
    outlineBounds.expandByScalar(.008);
    group.matrixWorld.decompose(outline.position,outline.quaternion,outline.scale);
  }
  const installChairs=createChairInstaller(scene);
  const tradeCase=createTradeCase({renderer,onDirty:()=>{sceneDirty=true;}});
  tradeCase.group.rotation.y=Math.PI/2;
  tradeCase.group.position.set(-3.057,.834,.7);
  scene.add(tradeCase.group);
  contactShadows.add(tradeCase.group,tradeCase.closedBounds);
  let caseKey='';
  async function updateTradeCase(entries) {
    const rows=[];
    let next=0;
    await Promise.all(Array.from({length:Math.min(4,entries.length)},async()=>{
      while(next<entries.length){
        const entry=entries[next++];
        try {
          const ids=await bridge.walletOffersForEntry(entry);
          rows.push({walletAddress:entry.walletAddress,ids});
        } catch(error){console.warn('Wallet offers unavailable',error);}
      }
    }));
    const cards=caseDeck(rows);
    const key=JSON.stringify(cards);
    if(key===caseKey)return;
    const complete=await tradeCase.setCards(cards,card=>bridge.loadCaseCard(card),items=>bridge.primeCasePage(items));
    updateCaseControls();
    // Retry failed images at the next directory refresh.
    caseKey=complete?key:'';
  }
  function roundedSlab(width,length,depth,radius,material,x,y,z) {
    const shape=new THREE.Shape(), w=width/2, h=length/2, r=radius;
    shape.moveTo(-w+r,-h);shape.lineTo(w-r,-h);shape.quadraticCurveTo(w,-h,w,-h+r);
    shape.lineTo(w,h-r);shape.quadraticCurveTo(w,h,w-r,h);shape.lineTo(-w+r,h);
    shape.quadraticCurveTo(-w,h,-w,h-r);shape.lineTo(-w,-h+r);shape.quadraticCurveTo(-w,-h,-w+r,-h);
    const geometry=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.006,bevelSize:.006,bevelSegments:2,steps:1,curveSegments:8});
    // Match the table view's broad grain without stretching a box face UV.
    const positions=geometry.attributes.position, uvs=geometry.attributes.uv;
    for(let i=0;i<uvs.count;i++)uvs.setXY(i,(positions.getX(i)+w)/width,(positions.getY(i)+h)/length);
    const mesh=new THREE.Mesh(geometry,material);mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);
    mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh;
  }
  const tableTemplates=[],tableChunks=new Map(),tableInstanceMatrix=new THREE.Matrix4();
  const tableChunkRows=4;
  function instanceTable(side,row) {
    const chunkRow=Math.floor(row/tableChunkRows)*tableChunkRows,key=`${side}:${chunkRow}`;
    let chunk=tableChunks.get(key);
    if(!chunk) {
      chunk=tableTemplates.map(template=>{
        const mesh=new THREE.InstancedMesh(template.geometry,template.material,tableChunkRows);
        mesh.count=0;mesh.position.set(side*3,0,-chunkRow*5);mesh.updateMatrix();mesh.matrixAutoUpdate=false;
        mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh;
      });
      tableChunks.set(key,chunk);
    }
    tableInstanceMatrix.makeTranslation(0,0,-(row-chunkRow)*5);
    for(const mesh of chunk) {
      mesh.setMatrixAt(mesh.count++,tableInstanceMatrix);mesh.instanceMatrix.needsUpdate=true;
      // Each four-row chunk keeps tight, updated bounds in both normal and
      // mirrored views; distant table rows can still be frustum-culled.
      mesh.computeBoundingBox();mesh.computeBoundingSphere();
    }
    const chairs=chairsFor(side,row);
    tables.push({x:side*3,z:-row*5,chairs});
    installChairs(side,row,chairs);
  }
  function addTable(side,row) {
    if(tableTemplates.length) {instanceTable(side,row);return;}
    const firstMesh=scene.children.length;
    const x=0, z=0;
    roundedSlab(1.7,4.5,.046,.13,wood,x,.78,z);
    roundedSlab(1.68,4.48,.017,.12,trim,x,.757,z);
    const rubber=new THREE.MeshStandardMaterial({color:0x171a1d,roughness:.96});
    function tube(start,end,radius,material=metal) {
      const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end);
      const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,a.distanceTo(b),12),material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.sub(a).normalize());
      mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
    }
    for (const dz of [-1.65,1.65]) {
      for (const direction of [-1,1]) {
        tube([x+direction*.64,.035,z+dz],[x+direction*.58,.746,z+dz],.025);
        tube([x+direction*.64,.008,z+dz],[x+direction*.637,.065,z+dz],.034,rubber);
      }
      tube([x-.623,.23,z+dz],[x+.623,.23,z+dz],.020);
      // Endpoints lie on the actual leg centerlines, so both diagonals fully connect.
      tube([x-.623,.23,z+dz],[x+.584,.70,z+dz],.014);
      tube([x+.623,.23,z+dz],[x-.584,.70,z+dz],.014);
    }
    box(.038,.055,3.65,metal,x-.57,.714,z);
    box(.038,.055,3.65,metal,x+.57,.714,z);
    // Bake static components by material: 18 meshes become four per table.
    // Four-row instance chunks retain spatial camera/reflection culling.
    const batches=new Map();
    for(const mesh of scene.children.slice(firstMesh)) {
      mesh.updateMatrix();
      const geometry=mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrix);
      if(!batches.has(mesh.material))batches.set(mesh.material,[]);
      batches.get(mesh.material).push(geometry);
      mesh.removeFromParent();mesh.geometry.dispose();
    }
    for(const [material,parts] of batches) {
      const geometry=mergeGeometries(parts,false);
      parts.forEach(part=>part.dispose());
      const mesh=new THREE.Mesh(geometry,material);
      geometry.computeBoundingSphere();
      mesh.matrixAutoUpdate=false;tableTemplates.push(mesh);
    }
    instanceTable(side,row);
  }
  const modelQueue=[];let modelWorkers=0;
  const modelTasks=[];
  function scheduleModelWork(task) {
    return new Promise((resolve,reject)=>modelTasks.push({task,resolve,reject}));
  }
  function flushModelWork() {
    if(active || busy || portal.nearThreshold || document.hidden || !modelTasks.length)return;
    // One build, texture upload, or model insertion per frame. Promise
    // completions must not upload several newly arrived covers in one paint.
    const {task,resolve,reject}=modelTasks.shift();
    try {resolve(task());} catch(error) {reject(error);}
  }
  function freezeModel(model) {
    model.traverse(object=>{
      object.updateMatrix();object.matrixAutoUpdate=false;
      if(object.geometry && !object.geometry.boundingSphere)object.geometry.computeBoundingSphere();
    });
  }
  const uploadedTextures=new WeakMap();
  async function prepareModel(model) {
    const textures=new Set();
    model.traverse(object=>{
      for(const material of [].concat(object.material || [])) {
        for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
      }
    });
    for(const texture of textures) {
      if(uploadedTextures.get(texture)===texture.version)continue;
      await scheduleModelWork(()=>{
        if(uploadedTextures.get(texture)===texture.version)return;
        renderer.initTexture(texture);uploadedTextures.set(texture,texture.version);
      });
    }
    freezeModel(model);
    // Compile against the room's real lights/environment before the model
    // becomes visible; supported drivers can finish this off the main thread.
    await scheduleModelWork(()=>renderer.compileAsync(model,camera,scene));
  }
  function disposeModel(model) {
    model.traverse(o=>{o.userData.showroomTitleTexture?.dispose();if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose();});
    for(const texture of model.userData.ownedTextures || []) texture.dispose();
  }
  function updateNearbyModels() {
    if(active || busy || portal.inside || document.hidden)return;
    for(const item of binders) {
      // Collection placeholders already have the complete shell and load
      // their own emblem. Only wallet books need a second model with artwork.
      if(item===active || item.entry.collectionId)continue;
      const distance=item.home.distanceTo(camera.position);
      if(distance<24 && !item.modelLoaded && !item.modelQueued && performance.now()>(item.retryAt||0)) {
        item.modelQueued=true;modelQueue.push(item);
      } else if(distance>36 && item.modelLoaded && !item.unloadQueued) {
        item.unloadQueued=true;
        void scheduleModelWork(()=>{
          item.unloadQueued=false;
          if(item.removed || item.home.distanceToSquared(camera.position)<=36*36)return;
          const placeholder=bridge.placeholder(item.entry);
          if(item.preview)setFloorFront(placeholder,item.preview);
          freezeModel(placeholder);
          item.group.remove(item.model);disposeModel(item.model);
          item.model=placeholder;item.group.add(placeholder);
          placeholder.traverse(o=>o.userData.binder=item);item.modelLoaded=false;sceneDirty=true;
        });
      }
    }
    modelQueue.sort((a,b)=>a.home.distanceToSquared(camera.position)-b.home.distanceToSquared(camera.position));
    pumpModels();
  }
  function pumpModels() {
    if(active || busy || portal.inside || document.hidden)return;
    while(modelWorkers<3 && modelQueue.length) {
      const item=modelQueue.shift();
      if(item.removed || item.home.distanceToSquared(camera.position)>36*36) {item.modelQueued=false;continue;}
      modelWorkers++;
      bridge.model(item.entry,scheduleModelWork).then(async model=>{
        try {
          await prepareModel(model);
          await scheduleModelWork(()=>{
            // A load queued before pickup must not replace the moving model
            // with a fresh copy lit for the tabletop.
            if(item.removed || item===active || item.home.distanceToSquared(camera.position)>36*36) {disposeModel(model);return;}
            const old=item.model;
            item.group.remove(old);item.group.add(model);item.model=model;item.modelLoaded=true;sceneDirty=true;
            model.traverse(o=>o.userData.binder=item);
            // Shared cover textures survive; model-owned artwork is released.
            disposeModel(old);
          });
        } catch(error) {disposeModel(model);throw error;}
      }).catch(()=>{item.retryAt=performance.now()+30000;}).finally(()=>{item.modelQueued=false;modelWorkers--;pumpModels();});
    }
  }
  let sunSlab=null,sunSlabLoading=false;
  async function addSunSlab(item) {
    if(sunSlab || sunSlabLoading)return;
    sunSlabLoading=true;
    let display;
    try {
      const {createShowroomSlab}=await import('./showroom-slab.js?v=4');
      display=await bridge.createSunSlabCard();
      if(item.removed){display.dispose();return;}
      sunSlab=createShowroomSlab(display,scene.environment);
      sunSlab.group.scale.setScalar(.95);
      sunSlab.group.position.set(item.home.x+.38,.85,item.home.z-.63);
      const bounds=new THREE.Box3().setFromObject(sunSlab.group);
      sunSlab.group.position.y+=.834-bounds.min.y;
      scene.add(sunSlab.group);exhibitBudget.register(sunSlab.group);sceneDirty=true;
    } catch(error){display?.dispose();console.warn('Unable to load the Sun slab',error);}
    finally{sunSlabLoading=false;}
  }
  let drifellaSlab=null,drifellaSlabLoading=false;
  async function addDrifellaSlab(item) {
    if(drifellaSlab || drifellaSlabLoading)return;
    drifellaSlabLoading=true;
    let display;
    try {
      const {createShowroomSlabStand}=await import('./showroom-slab-stand.js?v=3');
      display=await bridge.createDrifellaSlabCard();
      if(item.removed){display.dispose();return;}
      drifellaSlab=createShowroomSlabStand(display,scene.environment);
      drifellaSlab.group.position.set(item.home.x-.12,.834,item.home.z-.67);
      scene.add(drifellaSlab.group);exhibitBudget.register(drifellaSlab.group);sceneDirty=true;
    } catch(error){display?.dispose();console.warn('Unable to load the Drifella slab stand',error);}
    finally{drifellaSlabLoading=false;}
  }
  function addBinder(entry) {
    const side=entry.collectionId ? 1 : -1;
    const occupied=new Set(binders.filter(item=>item.side===side).map(item=>item.seatIndex));
    let i=entry.walletAddress?walletSeatIndex(entry.walletAddress,multiplayer.seats,occupied):0;
    while(occupied.has(i))i++;
    const seat=seatFor(i,side);
    if (!tables.some(table=>table.x===seat.side*3 && table.z===-seat.row*5)) addTable(seat.side,seat.row);
    const group=new THREE.Group(); scene.add(group);
    const x=seat.side*3,z=-seat.row*5+(seat.slot-1)*1.4;
    group.position.set(x,.838,z);
    group.rotation.order='YXZ';group.rotation.set(-Math.PI/2,facingStart(x,z,i),0);
    if(entry.collectionId==='clear') {
      group.rotation.y+=THREE.MathUtils.degToRad(17);
      group.position.z-=.20;
    }
    if(entry.collectionId==='reflection2')group.position.z+=.12;
    if(entry.collectionId==='cardnft2') {
      group.position.z+=.06;
      group.rotation.y-=THREE.MathUtils.degToRad(4);
    }
    const model=bridge.placeholder(entry);freezeModel(model);group.add(model);
    group.updateMatrix();group.matrixAutoUpdate=false;
    const nameplate=createShowroomNameplate(entry,side,z);freezeModel(nameplate);scene.add(nameplate);
    const item={group,model,nameplate,entry,side,seatIndex:i,home:group.position.clone(),rotation:group.quaternion.clone()};binders.push(item);
    item.shadowIndex=contactShadows.add(group);
    group.traverse(o=>o.userData.binder=item);
    if(entry.walletAddress===FEATURED_WALLET)item.displayReady=addSunSlab(item);
    if(entry.walletAddress?.startsWith('7A5BtUh'))item.displayReady=addDrifellaSlab(item);
    return item;
  }
  function setFloorFront(model,texture) {
    const face=model.getObjectByName('showroom-front-cover');
    face.material.map=texture;
    face.material.needsUpdate=true;
    face.visible=true;
  }
  async function loadFloorFronts(items) {
    // Limit concurrent artwork decodes. Distant books retain a small front
    // when their full-resolution model is swapped out again.
    let next=0;
    async function load() {
      while(next<items.length) {
        const item=items[next++];
        const nearby=item.home.distanceToSquared(camera.position)<24*24;
        try {
          const front=await bridge.floorFront(item.entry,nearby);
          if(front) {
            setFloorFront(item.model,front);
            if(nearby)item.model.userData.ownedTextures=[front];
            else item.preview=front;
          }
          item.modelLoaded=nearby;
        } catch(error) {
          item.retryAt=performance.now()+30000;
          console.warn('Using the base cover for an unavailable image',error);
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(6,items.length)},load));
  }
  let prefetching=0;
  const warmed=new Map();
  function warmNearby() {
    if(active || portal.inside || document.hidden || prefetching>=2) return;
    const nearby=binders.filter(item=>item.home.distanceToSquared(camera.position)<49)
      .sort((a,b)=>a===hovered?-1:b===hovered?1:a.home.distanceToSquared(camera.position)-b.home.distanceToSquared(camera.position));
    for(const item of nearby) {
      if(prefetching>=2) break;
      if(Date.now()-(warmed.get(item)||0)<45000)continue;
      warmed.set(item,Date.now());prefetching++;
      bridge.prefetch(item.entry).catch(()=>warmed.set(item,Date.now()-35000)).finally(()=>{
        prefetching--;if(!active && !document.hidden)setTimeout(warmNearby,0);
      });
    }
  }
  function touchExploreStatus() {
    return binders.length
      ? 'Drag to look · Use the joystick to walk · Tap a highlighted binder'
      : 'No public binders yet. New binders will appear here automatically.';
  }
  function resetTouchJoystick() {
    touchJoystickPointerId=null;
    touchMove.x=0;touchMove.y=0;
    touchJoystickThumb.style.transform='translate(-50%, -50%)';
    touchJoystick.classList.remove('is-active');
  }
  function releaseTouchInputs() {
    touchLook=null;dragging=false;dragged=false;
    resetTouchJoystick();
  }
  function activateTouchMode() {
    if(touchMode)return;
    touchMode=true;fallback=false;pointerControls.release();
    document.body.classList.add('showroom-touch');
    touchJoystick.hidden=false;
    hud.querySelector('#showroomEnter').hidden=true;
    if(document.pointerLockElement===canvas)document.exitPointerLock?.();
    status.textContent=touchExploreStatus();
  }
  window.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch')activateTouchMode();
  },{capture:true,passive:true});
  function updateTouchJoystick(event) {
    const rect=touchJoystickBase.getBoundingClientRect();
    const radius=Math.max(24,Math.min(rect.width,rect.height)*.34);
    let dx=event.clientX-(rect.left+rect.width/2);
    let dy=event.clientY-(rect.top+rect.height/2);
    const distance=Math.hypot(dx,dy);
    if(distance>radius){dx*=radius/distance;dy*=radius/distance;}
    touchMove.x=THREE.MathUtils.clamp(dx/radius,-1,1);
    touchMove.y=THREE.MathUtils.clamp(dy/radius,-1,1);
    touchJoystickThumb.style.transform=`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
  touchJoystick.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch' || active || busy)return;
    activateTouchMode();touchJoystickPointerId=event.pointerId;
    touchJoystick.classList.add('is-active');
    touchJoystick.setPointerCapture?.(event.pointerId);
    updateTouchJoystick(event);event.preventDefault();event.stopPropagation();
  });
  touchJoystick.addEventListener('pointermove',event=>{
    if(event.pointerId!==touchJoystickPointerId)return;
    updateTouchJoystick(event);event.preventDefault();event.stopPropagation();
  });
  const finishTouchJoystick=event=>{
    if(event.pointerId!==touchJoystickPointerId)return;
    resetTouchJoystick();event.preventDefault();event.stopPropagation();
  };
  touchJoystick.addEventListener('pointerup',finishTouchJoystick);
  touchJoystick.addEventListener('pointercancel',finishTouchJoystick);
  touchJoystick.addEventListener('lostpointercapture',event=>{
    if(event.pointerId===touchJoystickPointerId)resetTouchJoystick();
  });
  async function refresh(initial=false) {
    if (directoryLoading || active) return;
    directoryLoading=true;
    try {
      let cursor='', seen=new Set();
      const eligible=new Map();
      do {
        const payload=await bridge.list(cursor);
        for (const entry of payload.binders || []) {
          if(entry.walletAddress) eligible.set(entry.walletAddress,entry);
        }
        cursor=payload.nextCursor || '';
        if(cursor && seen.has(cursor)) throw new Error('Repeated directory cursor');
        seen.add(cursor);
      } while(cursor);
      // Reconcile only a complete successful snapshot. A failed page must not
      // remove valid binders, and an open binder must stay stable until returned.
      if(!initial && (active || busy)) await scheduleModelWork(()=>{});
      for(let i=binders.length-1;i>=0;i--) {
        const item=binders[i];
        if(item.entry.collectionId || eligible.has(item.entry.walletAddress))continue;
        if(item.entry.walletAddress===FEATURED_WALLET && sunSlab){exhibitBudget.unregister(sunSlab.group);scene.remove(sunSlab.group);sunSlab.dispose();sunSlab=null;}
        if(item.entry.walletAddress?.startsWith('7A5BtUh') && drifellaSlab){exhibitBudget.unregister(drifellaSlab.group);scene.remove(drifellaSlab.group);drifellaSlab.dispose();drifellaSlab=null;}
        item.removed=true;scene.remove(item.group,item.nameplate);disposeModel(item.model);disposeModel(item.nameplate);
        item.preview?.dispose();
        warmed.delete(item);addresses.delete(item.entry.walletAddress);contactShadows.show(item.shadowIndex,false);binders.splice(i,1);
      }
      const entries=[...eligible.values()];
      if(initial)bridge.warmFloorCovers?.(entries);
      const caseReady=updateTradeCase(entries);
      await multiplayer.registerSeats([...eligible.keys()]);
      const sharedSeats=multiplayer.seats;
      const initialItems=[];
      for(const entry of [...eligible.values()].sort((a,b)=>{
        const ai=sharedSeats.indexOf(a.walletAddress),bi=sharedSeats.indexOf(b.walletAddress);
        return (ai<0?Infinity:ai)-(bi<0?Infinity:bi)||a.walletAddress.localeCompare(b.walletAddress);
      })) {
        if(addresses.has(entry.walletAddress))continue;
        if(initial) {
          addresses.add(entry.walletAddress);
          initialItems.push(addBinder(entry));
        } else await scheduleModelWork(()=>{addresses.add(entry.walletAddress);addBinder(entry);sceneDirty=true;});
      }
      if(initial)await Promise.all([caseReady,loadFloorFronts(initialItems),...initialItems.map(item=>item.displayReady)]);
      else {updateNearbyModels();await caseReady;}
      endZ=-Math.max(1,...binders.map(item=>seatFor(item.seatIndex).row+1))*5-3;
      sceneDirty=true;
      count.textContent=`${binders.length} public binders · An open collection`;
      status.textContent=touchMode
        ? touchExploreStatus()
        : binders.length?'WASD to walk · Mouse to look · Click an outlined binder':'No public binders yet. New binders will appear here automatically.';
    } catch(error) {
      // The first directory defines a whole side of the room. Use the
      // loader's retry action instead of revealing an incomplete layout.
      if(initial)throw error;
      count.textContent='Could not refresh binders'; status.textContent='Retrying shortly. You can still explore the room.';
    }
    finally { directoryLoading=false; }
  }
  const pointerControls=createShowroomPointerLock({element:canvas,document,
    onChange:(locked,reason)=>{
      fallback=false;dragging=false;dragged=false;keys.clear();
      if(reason==='native')lastNativeUnlockAt=performance.now();
      leave.hidden=touchMode||locked||Boolean(active||busy);
      hud.querySelector('#showroomEnter').hidden=touchMode||locked;
      if(!leave.hidden)chat.focus();
    },
    onError:()=>{status.textContent='Click the scene to resume mouse look';},
  });
  function lock(resuming=false) {
    if(((active||busy)&&!resuming)||touchMode)return;
    fallback=false;dragging=false;dragged=false;keys.clear();releaseTouchInputs();
    leave.hidden=true;chat.update(false);
    if(!canvas.requestPointerLock){fallback=true;return;}
    pointerControls.request();
  }
  hud.querySelector('#showroomEnter').onclick=()=>lock();
  // Share the binder controls' SVGs, sizing, hover tilt and mobile styles.
  const caseControls=document.createElement('div');
  caseControls.id='showroomCaseControls';caseControls.hidden=true;
  const buttons=document.createElement('div');
  buttons.className='binder-page-controls';
  buttons.setAttribute('role','group');buttons.setAttribute('aria-label','Trade case');
  const trayLabel=document.createElement('div');
  trayLabel.className='binder-page-status';trayLabel.setAttribute('role','status');
  const slotOutline=document.createElement('div');
  slotOutline.className='case-slot-outline';slotOutline.hidden=true;
  // The outline can respond while the controls are still fading back in.
  caseControls.append(buttons,trayLabel);document.body.append(caseControls,slotOutline);
  function caseButton(source,label){
    const button=document.createElement('button');
    button.type='button';button.className='icon-button';
    button.setAttribute('aria-label',label);
    button.append(document.querySelector(source+' svg').cloneNode(true));
    buttons.append(button);
    return button;
  }
  const closeCase=caseButton('#binderTableViewButton','Close case');
  const prevTray=caseButton('#binderPreviousPageButton','Previous tray');
  const nextTray=caseButton('#binderNextPageButton','Next tray');
  const caseTargets=[];
  tradeCase.group.traverse(object=>{if(object.isMesh && object.visible)caseTargets.push(object);});
  const caseBounds=new THREE.Box3().setFromObject(tradeCase.group);
  let caseOutlined=false;
  prevTray.onclick=()=>void changeTray(-1);
  nextTray.onclick=()=>void changeTray(1);
  closeCase.onclick=()=>void close();
  function updateCaseControls(){
    prevTray.hidden=nextTray.hidden=tradeCase.pages<2;
    prevTray.disabled=nextTray.disabled=tradeCase.loading||busy;
    const count=hand?.cards.length;
    const page=tradeCase.pages>1?`Tray ${tradeCase.page+1} of ${tradeCase.pages}`:'';
    trayLabel.textContent=tradeCase.loading?'Loading tray…':!tradeCase.cards.length?'No cards available':
      [page,count?`${count} in hand`:''].filter(Boolean).join(' · ');
  }
  async function changeTray(direction){
    if(busy || tradeCase.loading || !active?.tradeCase || active.viewing)return;
    hoverSlot(null);
    bridge.stopCasePreload(true);
    const pending=tradeCase.step(direction);
    updateCaseControls();
    try{
      await pending;
      if(active?.tradeCase && !busy)bridge.prewarmCaseTray(tradeCase.cards);
    }finally{updateCaseControls();}
  }
  function aimedAtCase(point){
    if(portal.inside || active || busy || columns.selecting)return false;
    camera.updateMatrixWorld();
    ray.setFromCamera(point,camera);ray.far=2.7;
    // Only the closed shell and pane take hits, never the high-detail contents.
    return ray.ray.intersectsBox(caseBounds) && ray.intersectObjects(caseTargets,false).length>0;
  }
  function canPickCaseCard(){
    return active?.tradeCase && (active.returning ? !active.nextSlot : !busy && !active.viewing);
  }
  function caseSlot(point){
    camera.updateMatrixWorld();
    ray.setFromCamera(point,camera);ray.far=Infinity;
    return tradeCase.pick(ray);
  }
  function selectInCase(pointer){
    const slot=caseSlot(pointer);
    if(slot)void inspectSlot(slot);
    // The ray is already set by caseSlot. Test the open shell, including
    // the raised glass lid, empty tray and handle, before dismissing.
    else if(!ray.intersectObjects(caseTargets,false).length)void close();
  }
  function frameCase(t){
    const {position:eye,rotation}=active.player;
    const center=tradeCase.group.localToWorld(new THREE.Vector3(0,.11,.11));
    // Look down from the aisle along the normal of the tilted rows. Leave
    // room below the front edge for tray controls, even on short screens.
    const halfHeight=Math.max(.94,.705/Math.max(.32,1-204/innerHeight),1.22/camera.aspect);
    const distance=halfHeight/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))+.2;
    camera.position.set(Math.sin(.32),Math.cos(.32),0).multiplyScalar(distance).add(center);
    camera.lookAt(center);
    const ease=THREE.MathUtils.smoothstep(t,0,1);
    camera.position.lerp(eye,1-ease);
    camera.quaternion.slerp(new THREE.Quaternion().setFromEuler(rotation),1-ease);
    tradeCase.setOpen(t);
    sceneDirty=true;
  }
  function animateCase(opening){
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    return new Promise(resolve=>{
      const start=performance.now();
      function step(now){
        const t=reduced?1:THREE.MathUtils.clamp((now-start)/620,0,1);
        frameCase(opening?t:1-t);
        if(t<1)requestAnimationFrame(step);else resolve();
      }
      requestAnimationFrame(step);
    });
  }
  function browseCase(point){
    if(!aimedAtCase(point))return false;
    active={tradeCase:true,player:{position:camera.position.clone(),rotation:camera.rotation.clone()},
      locked:document.pointerLockElement===canvas,viewing:false};
    busy=true;keys.clear();releaseTouchInputs();dragging=false;
    document.exitPointerLock?.();leave.hidden=true;outline.visible=false;
    document.body.classList.add('showroom-case-open');
    // The tray stays still while browsing. Give the small print more pixels
    // than the walking view, with an upper bound on the render target.
    canvas.style.imageRendering='auto';setRoomResolution();
    bridge.prewarmCaseTray(tradeCase.cards);
    void animateCase(true).then(()=>{
      busy=false;updateCaseControls();caseControls.hidden=false;
    });
    return true;
  }
  let warmSlot=null,warmTimer;
  function hoverSlot(slot){
    if(warmSlot===slot)return;
    clearTimeout(warmTimer);warmSlot=slot;
    // The open tray faces the camera. Position its outline in screen space
    // instead of re-rendering the entire room on every pointer crossing.
    slotOutline.hidden=!slot;
    if(slot){
      const {x,y,width,height}=tradeCase.slotBounds(slot,camera,canvas.getBoundingClientRect());
      Object.assign(slotOutline.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
      warmTimer=setTimeout(()=>bridge.prewarmCaseCard(slot.card),75);
    }
    canvas.style.cursor=slot?'pointer':'';
  }
  function drawCaseWithLiftedCard(index){
    active.lifted=index;
    tradeCase.setLifted(index);
    renderShowroom();
    sceneDirty=false;
  }
  async function moveCaseCard(returning){
    const index=bridge.caseCardIndex();
    const source=tradeCase.cardPose(index,camera,canvas.getBoundingClientRect());
    if(active.lifted!==index)drawCaseWithLiftedCard(index);
    caseControls.inert=true;
    document.body.classList.add('showroom-case-flight');
    document.body.classList.toggle('showroom-case-inspecting',!returning);
    document.body.classList.remove('showroom-walking');
    try{await bridge.moveCaseCard(source,returning);}
    finally{document.body.classList.remove('showroom-case-flight');}
  }
  function restoreTray(){
    restoreShowroomBuffers();
    document.body.classList.add('showroom-walking');
    document.body.classList.remove('showroom-case-inspecting');
    bridge.closeCaseCard();
    active.viewing=false;
    caseControls.inert=false;
    refreshCaseHand();
    drawCaseWithLiftedCard(null);
    if(!active.nextSlot)bridge.prewarmCaseTray(tradeCase.cards);
  }
  async function inspectSlot(slot){
    if(!slot || !canPickCaseCard())return;
    hoverSlot(slot);clearTimeout(warmTimer);
    if(active.returning){
      // Start work on the next pick immediately. Both cards use the same
      // live canvas, so only hand it over after the old flight cleans up.
      active.nextSlot=slot;
      canvas.style.cursor='progress';
      bridge.hurryCaseReturn();
      bridge.prewarmCaseCard(slot.card);
      return;
    }
    bridge.stopCasePreload();
    active.preparingCard=true;
    busy=true;canvas.style.cursor='progress';
    updateCaseControls();closeCase.disabled=true;
    const timer=setTimeout(()=>{trayLabel.textContent='Loading card…';},180);
    try{
      await loadSettling;
      await bridge.openCaseCard(slot.card,tradeCase.cards);
      clearTimeout(timer);hoverSlot(null);
      active.viewing=true;
      await moveCaseCard(false);
      suspendShowroomBuffers();
    }catch(error){
      restoreTray();
      console.warn('Case card could not open',error);
    }finally{
      clearTimeout(timer);active.preparingCard=false;busy=false;canvas.style.cursor='';closeCase.disabled=false;
      updateCaseControls();
      if(!active.viewing)trayLabel.textContent='Could not load card. Try again.';
    }
  }
  async function returnFromCase(toHand=false){
    if(active.viewing){
      busy=true;
      try{
        // A borrow has its own viewer-to-hand flight.
        if(!toHand){
          active.returning=true;
          await moveCaseCard(true);
        }
      }finally{
        active.returning=false;
        busy=false;restoreTray();
        const next=active.nextSlot;
        active.nextSlot=null;
        if(next)void inspectSlot(next);
      }
      return;
    }
    busy=true;caseControls.hidden=true;hoverSlot(null);
    bridge.stopCasePreload(true);
    if(active.locked && !touchMode)lock(true);
    await animateCase(false);
    document.body.classList.remove('showroom-case-open');
    active=null;busy=false;
    canvas.style.imageRendering='pixelated';setRoomResolution();sceneDirty=true;
    leave.hidden=touchMode||fallback||document.pointerLockElement===canvas;
    hud.querySelector('#showroomEnter').hidden=leave.hidden;
    updateNearbyModels();warmNearby();
  }
  let hand=null;
  function refreshCaseHand(){
    tradeCase.refreshHeld(card=>hand?.has(card,card.stableId));
    if(active?.tradeCase && !busy)updateCaseControls();
  }
  function touchBinderAt(clientX,clientY) {
    const pointer=new THREE.Vector2(clientX/innerWidth*2-1,1-clientY/innerHeight*2);
    return pickBinder(pointer);
  }
  function beginTouchLook(event) {
    const inCase=canPickCaseCard();
    if(event.pointerType!=='touch' || ((active || busy) && !inCase) || touchLook || columns.selecting)return false;
    activateTouchMode();
    if(inCase){
      const slot=caseSlot(new THREE.Vector2(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2));
      if(slot)bridge.prewarmCaseCard(slot.card);
    }
    touchLook={
      pointerId:event.pointerId,inCase,
      startX:event.clientX,startY:event.clientY,
      lastX:event.clientX,lastY:event.clientY,
      startedAt:performance.now(),moved:false,
    };
    dragging=true;dragged=false;
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    return true;
  }
  function moveTouchLook(event) {
    if(!touchLook || event.pointerId!==touchLook.pointerId)return false;
    const dx=event.clientX-touchLook.lastX,dy=event.clientY-touchLook.lastY;
    touchLook.lastX=event.clientX;touchLook.lastY=event.clientY;
    if(Math.hypot(event.clientX-touchLook.startX,event.clientY-touchLook.startY)>8) {
      touchLook.moved=true;dragged=true;
    }
    if(touchLook.inCase)return true;
    camera.rotation.y-=dx*.0034;
    camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x-dy*.0034,-1.35,1.35);
    sceneDirty=true;event.preventDefault();
    return true;
  }
  function finishTouchLook(event,cancelled=false) {
    if(!touchLook || event.pointerId!==touchLook.pointerId)return false;
    const look=touchLook;
    const isTap=!cancelled && !look.moved && performance.now()-look.startedAt<650;
    suppressTouchClickUntil=performance.now()+700;
    touchLook=null;dragging=false;dragged=false;
    if(isTap && look.inCase && canPickCaseCard()){
      selectInCase(new THREE.Vector2(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2));
    } else if(isTap && !active && !busy && portal.inside) {
      const pointer=new THREE.Vector2(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2);
      activateColumn(columns.pick(pointer) || hoveredColumn);
    } else if(isTap && !active && !busy) {
      if(!browseCase(new THREE.Vector2(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2))) {
        const target=touchBinderAt(event.clientX,event.clientY) || hovered;
        if(target)void open(target);
      }
    }
    event.preventDefault();
    return true;
  }
  function updatePointer(event){
    mousePoint.set(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2);
    if(canPickCaseCard() && event.pointerType!=='touch'){
      hoverSlot(caseSlot(mousePoint));
    }
  }
  // Dismissing the viewer can uncover a slot under a stationary pointer.
  canvas.addEventListener('pointerenter',updatePointer);
  canvas.addEventListener('pointermove',event=>{
    updatePointer(event);
    if(event.pointerType==='touch')moveTouchLook(event);
  },{passive:false});
  canvas.addEventListener('pointerleave',()=>{
    if(canPickCaseCard())hoverSlot(null);
  });
  canvas.addEventListener('pointerdown',event=>{
    if(beginTouchLook(event))return;
    if(event.pointerType!=='touch' && event.button===0){dragging=true;dragged=false;}
  },{passive:false});
  canvas.addEventListener('pointerup',event=>finishTouchLook(event));
  canvas.addEventListener('pointercancel',event=>finishTouchLook(event,true));
  canvas.addEventListener('lostpointercapture',event=>finishTouchLook(event,true));
  document.addEventListener('pointerup',event=>{
    if(event.pointerType!=='touch')dragging=false;
  });
  document.addEventListener('mousemove',e=>{
    if ((document.pointerLockElement!==canvas && !(fallback && dragging)) || active) return;
    if (Math.abs(e.movementX)+Math.abs(e.movementY)>2) dragged=true;
    camera.rotation.y-=e.movementX*.002;
    camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x-e.movementY*.002,-1.35,1.35);
  });
  document.addEventListener('keydown',e=>{
    if(active?.tradeCase && !busy && !e.repeat){
      if(e.code==='Escape'){e.preventDefault();void close();return;}
      if(!active.viewing && ['ArrowLeft','ArrowRight'].includes(e.code)){
        e.preventDefault();void changeTray(e.code==='ArrowLeft'?-1:1);return;
      }
    }
    if (active || (document.pointerLockElement!==canvas && !fallback)) return;
    if(e.code==='Space'){e.preventDefault();if(!e.repeat){cancelPose();verticalMovement.jump();}}
    if(['ControlLeft','ControlRight'].includes(e.code))cancelPose();
    if (['ShiftLeft','ShiftRight','ControlLeft','ControlRight'].includes(e.code)) {keys.add(e.code);e.preventDefault();}
    if (['KeyW','KeyA','KeyS','KeyD'].includes(e.code)) {keys.add(e.code);if(!e.repeat) move(1/60);e.preventDefault();}
  });
  document.addEventListener('keyup',e=>keys.delete(e.code)); window.addEventListener('blur',()=>{keys.clear();releaseTouchInputs();});
  function beginPickup(item) {
    const release=pickupLayer.begin(item.group);
    let viewer;
    try {
      viewer=bridge.beginPickup();
      pickupView=createPickupView(THREE,item.model,camera,viewer,roomLighting);
    } catch(error) {
      // Keep the normal foreground pass usable on a context allocation failure.
      viewer?.finish();
      console.warn('Viewer lighting unavailable during pickup',error);
      return release;
    }
    return ()=>{
      const view=pickupView;
      pickupView=null;
      release();
      view.finish();
    };
  }
  function pickupPosition(item,frame=bridge.pickupFrame()) {
    const tangent=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
    const ndcHeight=Math.abs(frame.top.y-frame.bottom.y);
    const distance=.94 / (Math.max(.01,ndcHeight)*tangent);
    const center=camera.localToWorld(new THREE.Vector3(
      frame.center.x*distance*tangent*camera.aspect,frame.center.y*distance*tangent,-distance,
    ));
    item.group.updateWorldMatrix(true,true);
    const face=item.model.getObjectByName('showroom-front-cover');
    const offset=item.group.worldToLocal(face.getWorldPosition(new THREE.Vector3()));
    return center.sub(offset.applyQuaternion(camera.quaternion));
  }
  function tween(item,returning=false,target=null,duration=550) {
    const from=item.group.position.clone(), q=item.group.quaternion.clone();
    const to=returning?item.home:(target||pickupPosition(item));
    const rot=returning?item.rotation:camera.quaternion.clone();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coverShade=item.model?.userData.showroomCoverShade;
    const initialScale=coverShade?.scale ?? coverShade?.restScale;
    return new Promise((resolve,reject)=>{
      const start=performance.now();
      function step(now) {
        try {
          const t=reduced?1:THREE.MathUtils.clamp((now-start)/duration,0,1), ease=t*t*(3-2*t);
          item.group.position.lerpVectors(from,to,ease); item.group.quaternion.slerpQuaternions(q,rot,ease);
          // Lifted clear of the table in a shallow arc, not slid along a line.
          item.group.position.y+=Math.min(.11,from.distanceTo(to)*.1)*Math.sin(Math.PI*ease);
          if(coverShade) {
            const scale=THREE.MathUtils.lerp(initialScale,returning?coverShade.restScale:1,ease);
            coverShade.scale=scale;
            for(const entry of coverShade.materials) {
              entry.material.color.copy(entry.originalColor).multiplyScalar(scale);
              entry.material.emissive.copy(entry.originalEmissive).multiplyScalar(scale);
            }
          }
          item.group.updateMatrix();
          if(t<1) requestAnimationFrame(step);
          else {
            // On return, paint the book on the floor canvas before the
            // viewer is hidden, including when a slow pickup was cancelled.
            renderShowroom(returning);
            resolve();
          }
        } catch(error) { reject(error); }
      } requestAnimationFrame(step);
    });
  }
  async function open(item) {
    if(active || busy) return;
    active=item;busy=true; openBinderButton.hidden=true; leave.hidden=true; keys.clear(); releaseTouchInputs(); document.exitPointerLock?.(); outline.visible=false;
    status.textContent='Opening binder…';
    // Keep the book above nameplates for the entire pickup, including a
    // slow load, any final alignment and a possible early return.
    const finishPickup=beginPickup(item);
    try {
      // Lift it straight away; the viewer loads behind the flight and the
      // binder simply waits in the hand until it can be opened.
      renderShowroom();
      const target=bridge.pickupTarget();
      const flight=tween(item,false,pickupPosition(item,target));
      let loaded=false,putDown=false,release;
      const released=new Promise(resolve=>{release=()=>{putDown=true;resolve('put');};});
      // Checked when the viewer is about to take over, so a binder that was
      // put back never opens behind the visitor's back.
      const settled={then:(resolve,reject)=>flight.then(()=>putDown?reject(new Error('Binder was put back')):resolve(),reject)};
      const loading=(loadSettling||Promise.resolve()).then(()=>bridge.open(item.entry,settled)).then(()=>{loaded=true;});
      loading.catch(()=>{});
      await flight;
      if(!loaded) {
        showHeldLoader(target,release);
        const outcome=await Promise.race([loading,released]);
        hideHeldLoader();
        if(outcome==='put') {
          // Whatever the load still does is undone before the next pickup.
          loadSettling=loading.then(()=>{bridge.close();},()=>{});
          await tween(item,true);active=null;
          updateNearbyModels();warmNearby();
          status.textContent=touchMode?touchExploreStatus():'WASD to walk · Mouse to look · Click an outlined binder';
          hud.querySelector('#showroomEnter').hidden=touchMode || fallback || document.pointerLockElement===canvas;
          return;
        }
      }
      await loading;
      // A resize during loading can change the actual viewer projection.
      const exact=pickupPosition(item,bridge.pickupFrame());
      if(exact.distanceTo(item.group.position)>.0001)await tween(item,false,exact,180);
      item.group.visible=false;
      // Remove the moving shell from the backdrop before revealing the viewer.
      renderShowroom(); sceneDirty=false;
      document.body.classList.remove('showroom-walking');
      suspendShowroomBuffers();
      status.textContent='Browse the binder · Back to table to keep exploring';
    } catch (error) {
      console.warn("Showroom binder could not load", error);
      hideHeldLoader();
      await tween(item,true); bridge.close(); active=null;
      status.textContent='This binder could not load. Click it to retry.';
    } finally {finishPickup();hideHeldLoader();busy=false;}
  }
  // Stands in for the viewer's page buttons while a held binder loads. As
  // in the viewer, a click anywhere off the binder (or Escape) puts it back.
  let loadSettling=null,heldRelease=null;
  const heldCatcher=document.createElement('div');heldCatcher.id='showroomHeldCatcher';heldCatcher.hidden=true;
  const heldLoader=document.createElement('div');
  heldLoader.id='showroomHeldLoader';heldLoader.hidden=true;heldLoader.setAttribute('role','status');heldLoader.setAttribute('aria-label','Loading binder');
  heldLoader.innerHTML='<i></i><i></i><i></i><i></i>';
  document.body.append(heldCatcher,heldLoader);
  const heldRect={left:0,right:0,top:0,bottom:0};
  function putHeldBack(event) {
    if(!heldRelease)return;
    if(event?.type==='pointerdown') {
      if(event.clientX>heldRect.left&&event.clientX<heldRect.right&&event.clientY>heldRect.top&&event.clientY<heldRect.bottom)return;
      // Capture again inside the gesture, as the viewer's own return does.
      if(!fallback && !touchMode) lock(true);
    }
    event?.preventDefault();event?.stopPropagation();
    const release=heldRelease;heldRelease=null;release();
  }
  heldCatcher.addEventListener('pointerdown',putHeldBack);
  window.addEventListener('keydown',event=>{if(event.code==='Escape'&&heldRelease)putHeldBack(event);},true);
  function showHeldLoader(frame,release) {
    const px=point=>({x:(point.x+1)/2*innerWidth,y:(1-point.y)/2*innerHeight});
    const top=px(frame.top),bottom=px(frame.bottom),half=(bottom.y-top.y)*.375;
    Object.assign(heldRect,{left:top.x-half,right:top.x+half,top:top.y,bottom:bottom.y});
    heldLoader.style.left=`${px(frame.center).x}px`;
    heldLoader.style.top=`${Math.min(innerHeight-44,bottom.y+34)}px`;
    heldRelease=release;
    heldLoader.hidden=heldCatcher.hidden=false;document.body.classList.add('showroom-holding');
  }
  function hideHeldLoader() {heldRelease=null;heldLoader.hidden=heldCatcher.hidden=true;document.body.classList.remove('showroom-holding');}
  async function openFavorites() {
    if(active || busy || columns.selecting)return;
    busy=true;
    try {
      if(!await bridge.hasFavorites()){favoritesEmpty.hidden=false;return;}
    } catch(error){status.textContent='Favorites could not load. Please try again.';return;}
    finally {busy=false;}
    favoritesEmpty.hidden=true;
    active={favorites:true};busy=true;favoritesButton.hidden=true;openBinderButton.hidden=true;leave.hidden=true;
    keys.clear();releaseTouchInputs();document.exitPointerLock?.();outline.visible=false;
    try {
      await bridge.open({favorites:true});
      renderShowroom();sceneDirty=false;
      document.body.classList.remove('showroom-walking');suspendShowroomBuffers();
      status.textContent='Your favorite cards · Back to table to keep exploring';
    } catch(error) {
      console.warn('Favorites binder could not load',error);bridge.close();active=null;leave.hidden=false;
      status.textContent='Favorites could not load. Please try again.';
    } finally {busy=false;}
  }
  async function close() {
    if(!active || active.hand || busy) return;
    if(active.tradeCase){
      if(!active.viewing || !bridge.caseCardMoving())return returnFromCase();
      return;
    }
    busy=true; const item=active;
    restoreShowroomBuffers();
    // Request capture inside the return-button gesture, before the animation awaits.
    // Movement stays frozen until the binder has landed.
    if(!fallback && !touchMode) lock(true);
    document.body.classList.add('showroom-walking'); bridge.close();
    if(!item.favorites) {
      const finishPickup=beginPickup(item);
      try {
        item.group.position.copy(pickupPosition(item,bridge.pickupTarget()));
        item.group.quaternion.copy(camera.quaternion);
        item.group.updateMatrix();
        item.group.visible=true;
        renderShowroom();
        await tween(item,true);
      }
      finally {finishPickup();sceneDirty=true;}
    }
    active=null;busy=false;
    updateNearbyModels();warmNearby();
    status.textContent=touchMode
      ? touchExploreStatus()
      : 'WASD to walk · Mouse to look · Click an outlined binder';
    hud.querySelector('#showroomEnter').hidden=touchMode || fallback || document.pointerLockElement===canvas;
  }
  async function releaseBinderToHand() {
    if (!active || active.hand || busy) throw new Error('Binder is not ready');
    if(active.tradeCase){await returnFromCase(true);return;}
    if(active.favorites){await close();return;}
    busy=true;
    const item=active;
    restoreShowroomBuffers();
    item.group.position.copy(item.home); item.group.quaternion.copy(item.rotation); item.group.updateMatrix();
    const shade=item.model?.userData.showroomCoverShade;
    if(shade)shade.scale=shade.restScale;
    for(const entry of shade?.materials || []) {
      entry.material.color.copy(entry.originalColor).multiplyScalar(shade.restScale);
      entry.material.emissive.copy(entry.originalEmissive).multiplyScalar(shade.restScale);
    }
    const materials=new Map();
    item.group.traverse(object => {
      for(const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        if(material && !materials.has(material)) {
          materials.set(material,{opacity:material.opacity,transparent:material.transparent});
          material.transparent=true;material.opacity=0;material.needsUpdate=true;
        }
      }
    });
    item.group.visible=true;
    document.body.classList.add('showroom-walking');bridge.close();
    // Capture during the hand-button gesture, before the fade awaits.
    // Active/busy keep movement frozen until the binder is back on the table.
    if(!fallback && !touchMode) lock(true);
    try {
      await new Promise(resolve => {
        const start=performance.now(), reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        function step(now) {
          const t=reduced?1:Math.min(1,(now-start)/420);
          for(const [material,original] of materials) material.opacity=original.opacity*t;
          sceneDirty=true;
          if(t<1) requestAnimationFrame(step); else resolve();
        }
        requestAnimationFrame(step);
      });
    } finally {
      for(const [material,original] of materials) {
        material.opacity=original.opacity;material.transparent=original.transparent;material.needsUpdate=true;
      }
      active=null;busy=false;leave.hidden=touchMode || document.pointerLockElement===canvas;sceneDirty=true;
      updateNearbyModels();warmNearby();
    }
  }
  function beginHandView() {
    active={hand:true};keys.clear();releaseTouchInputs();document.exitPointerLock?.();
    leave.hidden=true;outline.visible=false;
    renderShowroom();sceneDirty=false;multiplayerDirty=false;
    document.body.classList.remove('showroom-walking');
    suspendShowroomBuffers();
  }
  function endHandView() {
    active=null;restoreShowroomBuffers();
    document.body.classList.add('showroom-walking');leave.hidden=false;
  }
  window.addEventListener('showroom-return',close); hud.querySelector('#showroomReturn').onclick=close;
  openBinderButton.onclick=()=>{
    if(portal.inside){activateColumn();return;}
    if(browseCase(center))return;
    if(hovered && !active && !busy)void open(hovered);
  };
  canvas.onclick=e=>{
    if(performance.now()<suppressTouchClickUntil)return;
    const pointer=new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);
    if(canPickCaseCard()){selectInCase(pointer);return;}
    if(active || busy)return;
    if(document.pointerLockElement!==canvas && !dragged && browseCase(pointer))return;
    if(!touchMode && !columns.selecting && document.pointerLockElement!==canvas && canvas.requestPointerLock){lock();return;}
    if(portal.inside && !columns.selecting){
      const point=document.pointerLockElement===canvas?center:new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);
      if(activateColumn(columns.pick(point)))return;
    }
    if(columns.selecting)return;
    if(document.pointerLockElement===canvas) {
      if(!browseCase(center) && hovered)void open(hovered);
      return;
    }
    if(dragged)return;
    // Keep fallback binder interaction available in embedded browsers without
    // racing a capture request against opening the binder.
    if (fallback) {
      const hit=pickBinder(pointer);
      if(hit) {void open(hit);return;}
    }
    // An earlier blocked request never prevents a fresh scene click retry.
    lock();
  };
  function move(dt) {
      const moveEase=move.ease||(move.ease={forward:0,right:0});
      move.vx=move.vz=0;
      if(columns.selecting){moveEase.forward=moveEase.right=0;return;}
      const forwardInput=THREE.MathUtils.clamp(
        Number(keys.has('KeyW'))-Number(keys.has('KeyS'))-touchMove.y,
        -1,1,
      );
      const rightInput=THREE.MathUtils.clamp(
        Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+touchMove.x,
        -1,1,
      );
      // Ease into and out of a walk (about a tenth of a second) so starts and
      // stops have weight instead of snapping to full speed.
      const pressing=Math.hypot(forwardInput,rightInput)>.001;
      // A long frame (a hitch, or a tab waking up) applies the input directly.
      const ease=dt>=.25?1:1-Math.exp(-dt*(pressing?15:11));
      moveEase.forward+=(forwardInput-moveEase.forward)*ease;
      moveEase.right+=(rightInput-moveEase.right)*ease;
      const forward=moveEase.forward,right=moveEase.right;
      const norm=Math.hypot(forward,right);
      if(norm<.015){if(!pressing)moveEase.forward=moveEase.right=0;return;}
      if(pressing&&poseState.value.emote)cancelPose();
      const amount=Math.min(1,norm);
      const speed=dt*2.7*((keys.has('ControlLeft')||keys.has('ControlRight')) ? .45 : 1)*(keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.25 : 1)*(move.boost||1)*amount/norm, yaw=camera.rotation.y;
      const dx=(right*Math.cos(yaw)-forward*Math.sin(yaw))*speed;
      const dz=(-forward*Math.cos(yaw)-right*Math.sin(yaw))*speed;
      if(dt>0){move.vx=dx/dt;move.vz=dz/dt;}
      portal.move(dx,dz);
  }
  const pickTargets=[], pickHits=[];
  const pickView=new THREE.Matrix4(), pickPoint=new THREE.Vector2(Infinity,Infinity);
  let pickedBinder=null;
  function pickBinder(point) {
    if(portal.inside)return null;
    camera.updateMatrixWorld();
    if(!sceneDirty && pickView.equals(camera.matrixWorld) && pickPoint.equals(point))return pickedBinder;
    pickView.copy(camera.matrixWorld);pickPoint.copy(point);
    pickTargets.length=0;pickHits.length=0;
    for(const item of binders) {
      if(item.group.visible && item.home.distanceToSquared(camera.position)<16)pickTargets.push(item.group);
    }
    for(const target of pickTargets)target.updateWorldMatrix(true,true);
    ray.setFromCamera(point,camera);ray.far=2.7;
    ray.intersectObjects(pickTargets,true,pickHits);
    pickedBinder=pickHits[0]?.object.userData.binder || null;
    return pickedBinder;
  }
  window.addEventListener('scene-transition-start',()=>{keys.clear();releaseTouchInputs();document.exitPointerLock?.();});
  // The hop chain's forward shove, then everything vertical: standing on a
  // table, landing on one from a hop, and dropping off its edge.
  function stepBody(dt,fromX,fromZ,wasInside) {
    const vertical=verticalMovement,vx=move.vx||0,vz=move.vz||0;
    if(vertical.takeHop()) {
      const v=Math.hypot(vx,vz);
      if(v>.5){const k=.9*vertical.boost;body.kx+=vx/v*k;body.kz+=vz/v*k;}
    }
    // The shove barely fades in the air, and the ground only starts eating it
    // a moment after touchdown, so a hop timed in the window keeps all of it.
    const landed=vertical.landedFor,drag=landed<0||landed<HOP_GRACE?.6:5;
    body.kx*=Math.exp(-dt*drag);body.kz*=Math.exp(-dt*drag);
    if(Math.hypot(body.kx,body.kz)<.01)body.kx=body.kz=0;
    else {
      const kx=body.kx*dt,kz=body.kz*dt,steps=Math.min(40,Math.ceil(Math.hypot(kx,kz)/.15))||1;
      for(let i=0;i<steps;i++)portal.move(kx/steps,kz/steps);
    }
    // Slamming into a table mid-run ends the chain and its shove; sliding
    // along an edge at a shallow angle keeps most of the speed, so that is fine.
    if(vertical.chain>0&&dt>0&&wasInside===portal.inside) {
      const meant=Math.hypot(vx+body.kx,vz+body.kz),velocity=Math.hypot(camera.position.x-fromX,camera.position.z-fromZ)/dt;
      if(meant>2.5&&velocity<meant*.55){vertical.crash();body.kx=body.kz=0;}
    }
    vertical.setAloft(body.leapt);
    vertical.update(dt,keys.has('ControlLeft')||keys.has('ControlRight'));
    const feet=body.ground+vertical.lift;
    const support=portal.inside?0:groundAt(camera.position.x,camera.position.z,tables,Math.max(feet,body.feet));
    if(support>body.ground+1e-4) {
      // Landing on something higher: the view carries on from where the feet
      // were and eases onto it.
      if(vertical.descending&&feet<=support+.02){body.stepLag+=feet-support;body.ground=support;body.fall=0;vertical.touchdown();body.leapt=false;}
    } else if(support<body.ground-1e-4) {
      // Jumped off an edge: the arc carries on from the height it left, and
      // once it is back down to that height the fall goes on at the speed the
      // arc was coming down.
      if(vertical.lift>1e-4){body.fall=0;body.leapt=true;}
      else {
        if(body.leapt){body.fall=Math.min(body.fall,-4*(vertical.pose.jumpPower||1));body.leapt=false;}
        body.fall-=13*dt;
        body.ground=Math.max(support,body.ground+body.fall*dt);
        if(body.ground<=support+1e-4){body.ground=support;body.fall=0;}
      }
    } else {body.fall=0;body.leapt=false;}
    // A short drop just smooths down; a real one is a fall (no jumping mid-air).
    vertical.setFalling(body.fall<-1.2||(body.fall<0&&vertical.lift<=1e-4&&body.ground-support>.2));
    body.stepLag*=Math.exp(-dt*14);
    camera.position.y=body.ground+vertical.eye+body.stepLag;
    camera.userData.locomotion=vertical.pose;
  }
  let previous=performance.now();
  function frame(now) {
    sky.update(now);
    if(sunSlab && !document.hidden)sunSlab.update(now*.001,camera);
    if(drifellaSlab && !document.hidden)drifellaSlab.update(now*.001,camera);
    const frameMs=now-previous;
    const dt=Math.min(frameMs/1000,.04);previous=now;
    if(document.hidden || window.cardSceneTransition?.departing) {requestAnimationFrame(frame);return;}
    if(!active && !busy && !portal.crossingZone) {
      const nextQuality=quality.sample(frameMs);
      if(nextQuality){
        qualitySettings=nextQuality;floorReflectionSize=nextQuality.reflectionSize;
        stars.object?.geometry?.setDrawRange(0,STAR_COUNT_BY_TIER[nextQuality.tier]??Infinity);
        if(!showroomBuffersSuspended)floor.getRenderTarget().setSize(floorReflectionSize,floorReflectionSize);
        floor.material.uniforms.texel.value.set(1/floorReflectionSize,1/floorReflectionSize);
        reflectionReady=false;sceneDirty=true;
      }
      if(exhibitBudget.update(camera,qualitySettings.tier,prepareModel))sceneDirty=true;
      const ratio=resolution.sample(frameMs);
      if(ratio!==null) {renderer.setPixelRatio(showroomPixelRatio(ratio));sceneDirty=true;}
    }
    const fromX=camera.position.x,fromZ=camera.position.z,wasInside=portal.inside;
    body.feet=body.ground+verticalMovement.lift;move.boost=verticalMovement.boost;
    if(!active && (document.pointerLockElement===canvas || fallback || touchMode)) {
      move(dt);
    } else {move.vx=move.vz=0;if(move.ease)move.ease.forward=move.ease.right=0;}
    if(!active&&!busy)stepBody(dt,fromX,fromZ,wasInside);else body.kx=body.kz=0;
    // Reserve the shared wallet-table footprint even when a visitor's private
    // directory fetch differs. Portal position and player coordinates agree.
    const sharedRows=walletTableCount(multiplayer.seats);
    for(let row=sharedRowsBuilt;row<sharedRows;row++)if(!tables.some(table=>table.x===-3&&table.z===-row*5))addTable(-1,row);
    sharedRowsBuilt=sharedRows;
    if(sharedRows)endZ=Math.min(endZ,-sharedRows*5-3);
    portal.place(tables);
    speech.update(now,camera,document.pointerLockElement===canvas || touchMode || dragging ? center : mousePoint,!active && !busy && !portal.inside);
    camera.userData.pose=poseState.update(dt);
    multiplayer.update(now,{speechVisible:!active && !busy,typing:chat.typing,view:active?.tradeCase?active.player:camera});
    ritualEffects.update(multiplayer.network.now());
    const escapeControls=!active && !busy && !fallback && document.pointerLockElement!==canvas && !leave.hidden;
    chat.update(escapeControls);if(!escapeControls)favoritesEmpty.hidden=true;favoritesButton.hidden=!favoritesReady || !escapeControls || columns.selecting;
    hoveredColumn=columns.update(now,document.pointerLockElement===canvas || touchMode?center:mousePoint,
      portal.inside && !active && !busy);
    const aim=fallback && !touchMode && !dragging ? mousePoint : center;
    const overCase=aimedAtCase(aim);
    // Previous/next in the reader changes which pocket should be empty.
    if(active?.tradeCase && active.viewing && !busy && active.lifted!==bridge.caseCardIndex()){
      drawCaseWithLiftedCard(bridge.caseCardIndex());
    }
    const oldHovered=hovered;
    hovered=null;
    if(!active) {
      if(!overCase)hovered=pickBinder(aim);
      outline.visible=overCase || !!hovered;
      if(overCase && !caseOutlined)fitBinderOutline(tradeCase.group,tradeCase.closedBounds);
      if(hovered && (hovered!==oldHovered || sceneDirty)){fitBinderOutline(hovered.group); status.textContent=`${touchMode?'Tap':'Click'} to open ${hovered.entry.label || `${hovered.entry.walletAddress?.slice(0,4)}…${hovered.entry.walletAddress?.slice(-4)}`}`;}
      else if(!hovered && oldHovered && touchMode) status.textContent='Drag to look · Use the joystick to walk · Center and tap a binder';
      else if(!hovered && oldHovered && document.pointerLockElement===canvas) status.textContent='WASD to walk · Mouse to look · Approach a binder to open it';
      if(hovered && hovered!==oldHovered)warmNearby();
    }
    caseOutlined=overCase;
    openBinderButton.hidden=!touchMode || !(hovered || hoveredColumn || overCase) || Boolean(active || busy || columns.selecting);
    openBinderButton.textContent=hoveredColumn?(hoveredColumn.ritual?'Begin ritual':hoveredColumn.card?'Take card':'Place card'):'Open';
    if(overCase)openBinderButton.setAttribute('aria-label','Open trade case');
    if(hoveredColumn)openBinderButton.setAttribute('aria-label',hoveredColumn.ritual?'Begin ritual with the three displayed cards':hoveredColumn.card?'Take displayed card into your hand':'Choose a card to display');
    if(!openBinderButton.hidden && hovered && hovered!==oldHovered) {
      openBinderButton.setAttribute('aria-label',`Open ${hovered.entry.label || hovered.entry.walletAddress || 'binder'}`);
    }

    // Standing still with nothing changing, the only motion left is sky, stars
    // and the ghost, which read the same at ~20 fps. Skip the frames in between.
    const viewKey=camera.position.x*3.1+camera.position.y*5.3+camera.position.z*7.7+camera.quaternion.x*11.3+camera.quaternion.y*13.1+camera.quaternion.w*17.9;
    const restingView=!busy&&!sceneDirty&&!multiplayerDirty&&Math.abs(viewKey-lastViewKey)<1e-7;
    lastViewKey=viewKey;
    if(!document.hidden && !active?.viewing && !active?.preparingCard && (!active || busy || sceneDirty || multiplayerDirty) && !(restingView && now-lastDrawAt<IDLE_FRAME_MS)) {
      lastDrawAt=now;
      if(!portal.inside&&camera.position.y<=1.67)ripples.update(now,camera);
      floor.material.uniforms.rippleTime.value=now*.001;
      evilTableGhost.material.uniforms.time.value=now*.001;
      evilTableGhost.material.uniforms.pixelRatio.value=renderer.getPixelRatio();
      stars.update(now,portal.exteriorCamera,renderer);
      renderShowroom();sceneDirty=false;multiplayerDirty=false;
    }
    // A binder's shadow follows it: it slides out and fades as the binder leaves
    // the table and returns the same way when the binder lands, whichever path
    // (opened, returned, failed to load, sent to the hand) moved it.
    if(active?.shadowIndex>=0)shadowFollow=active;
    if(shadowFollow){
      const item=shadowFollow,away=item.removed||!item.group.visible?1:THREE.MathUtils.smoothstep(item.group.position.distanceTo(item.home),0,.42);
      contactShadows.setLift(item.shadowIndex,away);
      if(item.removed||(item!==active&&away<1e-3)){contactShadows.setLift(item.shadowIndex,item.removed?1:0);shadowFollow=null;}
    }
    flushModelWork();
    requestAnimationFrame(frame);
  }
  function setRoomResolution(){
    const walking=showroomPixelRatio(resolution.ratio);
    const detail=Math.min(showroomMaxRatio,Math.sqrt(2500000/(innerWidth*innerHeight)));
    renderer.setPixelRatio(active?.tradeCase?Math.max(walking,detail):walking);
  }
  function resize(){
    sceneDirty=true;setRoomResolution();renderer.setSize(innerWidth,innerHeight);
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    if(active?.tradeCase && !busy){
      hoverSlot(null);
      frameCase(1);
      if(active.viewing)drawCaseWithLiftedCard(active.lifted);
    }
  }
  window.addEventListener('resize',resize);resize();
  // Build the fixed seats once and load the two rows and table displays in
  // parallel. There is no need to repaint the room behind an opaque loader.
  addTable(-1,0);
  for(const entry of bridge.collections) addBinder(entry);
  endZ=-Math.max(1,Math.ceil(bridge.collections.length/3))*5-3;
  await Promise.all([
    woodReady, bridge.collectionCoversReady(), refresh(true),
    addClearDisplay(), addReflectionDisplay(), addValkyrieDisplay(), addPackDisplay(),
  ]);
  // Seating can deliver an existing ritual while the other displays load.
  await ritualEffects.artworkReady;
  // The first normal frame includes shared seats, the doorway, shadows and
  // reflections. Only then can initShowroom resolve and the loader fade.
  const firstFrame=await new Promise(requestAnimationFrame);
  previous=firstFrame;
  busy=false;
  frame(firstFrame);
  requestAnimationFrame(()=>void portal.prepare().catch(error=>console.warn('Portal warm-up failed',error)));
  setInterval(()=>{if(!document.hidden)void refresh();},60000);
  setInterval(()=>{warmNearby();if(!document.hidden)updateNearbyModels();},1000);
  // The first pickup used to create the binder's renderer and link its shaders
  // mid-flight. Do that once up front, while the floor is still settling in.
  const prewarmBinder=()=>{
    if(document.hidden||active||busy){setTimeout(prewarmBinder,1500);return;}
    void bridge.prewarm?.(binders[0]?.model);
  };
  setTimeout(prewarmBinder,2500);
  return { releaseBinderToHand, beginHandView, endHandView, refreshCaseHand, setHand:value=>{hand=value;refreshCaseHand();favoritesReady=true;columns.setHand(hand);multiplayer.setHand(hand);} };

  async function addClearDisplay() {
    const clearBinder=binders.find(item=>item.entry.collectionId==='clear');
    if(clearBinder) {
      try {
        const {createShowroomDratini}=await import('./showroom-dratini.js?v=12');
        const display=await createShowroomDratini(renderer,scene.environment);
        display.position.set(clearBinder.home.x+.35,.803+display.userData.tableHeightOffset,clearBinder.home.z+.57);
        display.rotation.y=-Math.PI/2;
        // Rotate the arrangement around its shared center, then save the binder's
        // new resting pose so pickup and return animations still use world space.
        const pivot=clearBinder.home.clone().add(display.position).multiplyScalar(.5);
        const turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),THREE.MathUtils.degToRad(-12));
        for(const object of [clearBinder.group,display]) {
          object.position.sub(pivot).applyQuaternion(turn).add(pivot);
          object.quaternion.premultiply(turn);object.updateMatrix();
        }
        clearBinder.home.copy(clearBinder.group.position);
        clearBinder.rotation.copy(clearBinder.group.quaternion);
        contactShadows.move(clearBinder.shadowIndex,clearBinder.group);
        freezeModel(display);scene.add(display);exhibitBudget.register(display);sceneDirty=true;
      } catch(error) { console.warn('Unable to load the Dratini table display',error); }
    }
  }

  async function addReflectionDisplay() {
    const reflectionBinder=binders.find(item=>item.entry.collectionId==='reflection2');
    if(reflectionBinder) {
      try {
        const {createShowroomGremlin}=await import('./showroom-gremlin.js?v=9');
        const figure=await createShowroomGremlin();
        // Left from the aisle, with the feet on the tabletop and the face toward visitors.
        // Table top: .78 base + .046 extrusion + .006 bevel; allow .002 clearance.
        figure.position.set(reflectionBinder.home.x+.08,.834,reflectionBinder.home.z-.60);
        figure.rotation.y=-Math.PI/2+THREE.MathUtils.degToRad(25);
        freezeModel(figure);scene.add(figure);exhibitBudget.register(figure);sceneDirty=true;
      } catch(error) { console.warn('Unable to load the thumbs-up table figure',error); }
    }
  }

  async function addValkyrieDisplay() {
    const valkyrieBinder=binders.find(item=>item.entry.collectionId==='godsofdestiny');
    if(valkyrieBinder) {
      try {
        const {createShowroomAngelgotchi}=await import('./showroom-angelgotchi.js?v=4');
        const figure=await createShowroomAngelgotchi();
        figure.position.set(valkyrieBinder.home.x+.38,.834,valkyrieBinder.home.z-.59);
        figure.rotation.y=-Math.PI/2-THREE.MathUtils.degToRad(12);
        freezeModel(figure);scene.add(figure);exhibitBudget.register(figure);sceneDirty=true;
      } catch(error) {console.warn('Unable to load the Angelgotchi table figure',error);}
    }
  }

  async function addPackDisplay() {
    const cardNft2Binder=binders.find(item=>item.entry.collectionId==='cardnft2');
    if(cardNft2Binder) {
      try {
        const {createShowroomPack}=await import('./showroom-pack.js?v=6');
        const pack=await createShowroomPack(renderer);
        pack.position.set(cardNft2Binder.home.x,.832,cardNft2Binder.home.z-.64);
        const bounds=new THREE.Box3().setFromObject(pack);
        pack.position.y+=.833-bounds.min.y;
        freezeModel(pack);scene.add(pack);sceneDirty=true;
      } catch(error) { console.warn('Unable to load the Card NFT 2 pack',error); }
    }
  }
}
