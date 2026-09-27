import { ACTORS, PERFORMANCE_MS, durationFor, performanceFor, castFor, samplePose, samplePov, mouthFor, clamp } from './character-motion.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const rot = (angle, x = 0, y = 0) => `rotate(${Number(angle).toFixed(3)} ${x} ${y})`;
const palettes = Object.freeze({ parlor:['#313f34','#78816a'], attic:['#252e28','#675c42'], study:['#303b33','#776549'], corridor:['#263832','#606652'], garden:['#192f32','#708780'], memory:['#303733','#787d6a'] });

export function stageLayoutMetrics(cssWidth) {
  const widthPx=Math.max(320,Math.min(1200,Number.isFinite(cssWidth)?cssWidth:1200));
  const compact=clamp((900-widthPx)/580,0,1);
  return {
    compact,
    viewWidth:1200-440*compact,
    spread:1-.28*compact,
    leadScale:.99+.23*compact,
    backScale:.84-.24*compact,
    frontScale:.99-.13*compact,
    backY:86+48*compact,
    frontY:92-4*compact,
  };
}

function hand(side, skin) {
  return `<g data-bone="hand${side}"><path data-palm d="M-9 0 Q-11 13-7 21 L-3 27 7 25 11 12 7 0Z" fill="${skin}" stroke="#745c4a" stroke-width="1"/>
    <g data-fingers="${side}" fill="${skin}" stroke="#745c4a" stroke-width=".7"><path d="M-5 14v17q2 4 4 0V15M0 15v19q2 4 4 0V15M5 14v17q2 3 4-1V12"/></g>
    <path d="M-8 7q-12 6-11 10t7 0l5-6" fill="${skin}" stroke="#745c4a" stroke-width="1"/>
    <g data-hand-prop="${side}"></g></g>`;
}
function arm(side, profile) {
  const x = side === 'L' ? -37 : 37;
  return `<g transform="translate(${x} 135)"><g data-bone="upper${side}">
    ${path('M-16-8 Q0-17 15-7 L13 62Q11 79 0 80Q-14 79-14 64Z',profile.coat,`stroke="${profile.trim}" stroke-width="1"`)}
    ${path('M-11 0L-9 65-1 70-2 0Z',profile.shade,'opacity=".6"')}
    <g transform="translate(0 72)"><g data-bone="lower${side}">
      ${path('M-13-5Q0-11 13-5L9 61H-10Z',profile.coat,`stroke="${profile.trim}" stroke-width="1"`)}
      ${path('M-8 1L-7 61H-2L0 0Z',profile.shade,'opacity=".65"')}
      <path d="M-11 56H10V68H-11Z" fill="#d8cdb0"/>
      <g transform="translate(0 68)">${hand(side,profile.skin)}</g>
    </g></g>
  </g></g>`;
}
function leg(side, profile) {
  return `<g transform="translate(${side === 'L' ? -19 : 19} 253)"><g data-bone="thigh${side}">
    ${path('M-18-5L17-5 13 80-12 80Z',profile.shade,`stroke="${profile.trim}" stroke-width=".6"`)}
    <g transform="translate(0 76)"><g data-bone="shin${side}">
      ${path('M-12-5H13L9 81H-9Z',profile.coat,`stroke="${profile.trim}" stroke-width=".7"`)}
      <g transform="translate(0 79)"><g data-bone="foot${side}">${path('M-10-5H12L16 15H-30Q-33 4-10 3Z','#262b27',`stroke="${profile.trim}" stroke-width="1.1"`)}</g></g>
    </g></g>
  </g></g>`;
}
function face(profile, id, prefix) {
  const clipId = `${prefix}-${id}-face`;
  const female = profile.female, old = ['doctor','servant'].includes(id);
  return `<g transform="translate(0 111)"><g data-bone="head">
    <g transform="translate(0 -64)">
      <path d="M-12 36L-13 70 0 80 15 69 12 35Z" fill="${profile.skin}"/>
      <g data-face="skull">
      <g data-bone="hair">${path(female ? 'M-34-9Q-43-51 0-56Q44-47 36 8L44 88Q8 100-40 77Z' : 'M-34-12Q-39-52 1-56Q38-53 36-10L29 19-29 19Z',profile.hair)}</g>
      <ellipse cx="-33" cy="10" rx="5" ry="12" fill="${profile.skin}"/><ellipse cx="33" cy="10" rx="5" ry="12" fill="${profile.skin}"/>
      ${path('M-31-22Q-23-42 0-42Q24-41 31-22L28 23Q23 48 1 54Q-22 49-28 22Z',profile.skin,'data-face-outline stroke="#806653" stroke-width="1.3"')}
      ${path('M-30-24Q-25-55 0-52Q34-52 34-11L27-17 22-31Q-2-27-14-42Q-15-27-30-24Z',profile.hair)}
      ${path('M21-29L27-10 25 22Q19 42 2 48Q17 48 26 27L30-16Z','#846b55','opacity=".35"')}
      <defs><clipPath id="${clipId}"><path d="M-31-22Q-23-42 0-42Q24-41 31-22L28 23Q23 48 1 54Q-22 49-28 22Z"/></clipPath></defs>
      <g clip-path="url(#${clipId})"><g data-face="turn">
        <g data-face="eyes"><g fill="#ece1c8" stroke="#66574a" stroke-width="1.5" vector-effect="non-scaling-stroke"><path data-face="eyeL" d="M-25 2q11-10 19 0-9 8-19 0Z"/><path data-face="eyeR" d="M7 2q10-10 18 0-8 8-18 0Z"/></g>
          <g data-face="gaze" fill="#34433a"><ellipse data-face="pupilL" cx="-15" cy="2" rx="3.3" ry="4.5"/><ellipse data-face="pupilR" cx="16" cy="2" rx="3.3" ry="4.5"/></g>
          <g fill="#eee8d4"><circle cx="-14" cy=".7" r="1"/><circle cx="17" cy=".7" r="1"/></g>
        </g>
        <g fill="none" stroke="${profile.hair}" stroke-width="2.6" stroke-linecap="round" vector-effect="non-scaling-stroke"><path data-face="browL" d="M-25-9q9-6 19-1"/><path data-face="browR" d="M7-10q9-5 18 0"/></g>
        ${path('M2 0L-1 20 8 23','none','data-face="nose" stroke="#87674f" stroke-width="1.3" stroke-linecap="round" vector-effect="non-scaling-stroke"')}
        <path data-face="mouth" d="M-9 33Q0 37 9 33" fill="none" stroke="#805747" stroke-width="2.1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <path d="M-4 43q5 2 9-1" fill="none" stroke="#96775d" stroke-width=".8"/>
        ${old ? '<g stroke="#8a715d" fill="none" stroke-width=".8"><path d="M-26 12l5 9m45-9-5 9M-18 24l-3 13m39-13 3 13M-16-17q15-5 31 0"/></g>' : ''}
        ${id === 'doctor' ? '<g fill="none" stroke="#bcb69c" stroke-width="1.2" vector-effect="non-scaling-stroke"><ellipse cx="-15" cy="3" rx="14" ry="11"/><ellipse cx="16" cy="3" rx="14" ry="11"/><path d="M-1 1h3M-29 1l-1-3M30 1v-3"/></g>' : ''}
      </g></g>
      ${id === 'servant' ? path('M-33-28Q-28-59 0-60Q27-58 34-28L26-31Q0-48-27-30Z','#d7d0b9','stroke="#8f917d" stroke-width="2"') : ''}
      </g>
    </g>
  </g></g>`;
}
export function actorView(id, slot = {}) {
  id = Object.hasOwn(ACTORS,id) ? id : 'doctor';
  const p = ACTORS[id], female = p.female;
  return `<g data-rig-actor="${id}" data-lead="${slot.lead !== false}" transform="translate(${Number.isFinite(slot.x)?slot.x:640} 92) scale(.99)">
    <ellipse cx="0" cy="422" rx="69" ry="11" fill="#081510" opacity=".5"/>
    <g data-bone="root">${leg('L',p)}${leg('R',p)}
      <g transform="translate(0 253)"><g data-bone="hem">${path(female ? 'M-32-12L-71 151Q-22 173 0 160Q30 175 74 151L31-12Z' : 'M-34-24L-48 60-17 67 0-3 11 67 45 63 31-24Z',p.coat,`stroke="${p.trim}" stroke-width="1"`)}
      ${path(female ? 'M-23 1L-44 154-31 158-13 1M15 1L24 157 45 151 28 1Z' : 'M-33-10L-36 53-27 56-17-10Z',p.shade,'opacity=".7"')}</g></g>
      <g transform="translate(0 247)"><g data-bone="body"><g transform="translate(0 -247)">
        ${arm('L',p)}
        ${path('M-34 119L-47 138-25 245-30 265H31L26 243 47 136 33 119 15 111H-14Z',p.coat,`data-torso stroke="${p.trim}" stroke-width="1.2"`)}
        ${path(female ? 'M-25 129L-20 235 1 247 19 235 25 128 0 148Z' : 'M-17 120L0 147 19 119 20 209 0 245-20 211Z',p.vest)}
        ${path(female ? 'M-30 119L-4 136 0 148 5 135 32 119 15 112 0 122-15 112Z' : 'M-14 111L0 124 14 111 21 130 5 142 0 132-5 142-21 130Z','#ddd3b9')}
        ${!female ? '<path d="M-10 128L0 135 10 128V143L0 137-10 143Z" fill="#2a302a"/><path d="M-34 127L-20 191-32 185-8 231M33 127L21 184 32 180 8 232" fill="none" stroke="#97a49a" stroke-width="1.5"/><g fill="#c7b88d"><circle cy="166" r="2"/><circle cy="186" r="2"/><circle cy="207" r="2"/></g>' : `<path d="M-25 241H25V252H-25Z" fill="${p.trim}"/><circle cy="246" r="4" fill="#ac9563"/>`}
        ${id === 'servant' ? path('M-19 170H19L31 245H-31Z','#c2bba1','stroke="#e1d8b9" stroke-width="1"') : ''}
        ${face(p,id, /^rig-[a-z0-9]+$/.test(slot.prefix) ? slot.prefix : 'rig-actor')}${arm('R',p)}
      </g></g></g>
    </g>
  </g>`;
}
function roomView(location, night, prefix) {
  const loc = Object.hasOwn(palettes,location) ? location : 'memory';
  const [dark, light] = palettes[loc];
  const window = x => `<g transform="translate(${x} 98)"><path d="M0 320V83Q72-74 144 83V320Z" fill="url(#${prefix}-window)" stroke="#88917a" stroke-width="9"/><path d="M4 88Q73-50 140 88V316H4Z" fill="none" stroke="#354b42" stroke-width="3"/><path d="M72 12v309M0 175h144M0 245h144" stroke="#666f57" stroke-width="5"/>${night?'<circle cx="109" cy="91" r="20" fill="#d6d2a6" opacity=".65"/>':''}</g>`;
  return `<defs><linearGradient id="${prefix}-wall" x2="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient><linearGradient id="${prefix}-window" x2=".9" y2="1"><stop stop-color="${night?'#82948c':'#b5bba1'}"/><stop offset="1" stop-color="#334b43"/></linearGradient><radialGradient id="${prefix}-vignette"><stop stop-color="#101b14" stop-opacity="0"/><stop offset="1" stop-color="#07140e" stop-opacity=".55"/></radialGradient><pattern id="${prefix}-grain" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".6" fill="#e7dbb6" opacity=".10"/></pattern></defs>
    <rect width="1200" height="560" fill="url(#${prefix}-wall)"/>
    ${loc === 'garden' ? '<path d="M0 400Q150 230 350 391Q650 235 1200 370V560H0Z" fill="#192f29"/><path d="M980 460L969 64M970 194L847 99M970 215L1115 80M187 455L205 120M204 213L100 168" stroke="#243a32" stroke-width="23"/><circle cx="296" cy="144" r="42" fill="#dfd9b0" opacity=".7"/>' : `${window(170)}${loc === 'parlor'? window(906):''}`}
    ${loc === 'parlor' ? '<g stroke="#8f8c6a" fill="#25392e"><rect x="367" y="145" width="464" height="238" stroke-width="7"/><rect x="385" y="162" width="428" height="203" stroke-width="2"/><path d="M412 342L539 220 601 298 655 251 786 342Z" fill="#5c6b50" stroke="none"/></g>' : ''}
    ${loc === 'attic' ? '<path d="M0 0L510 210 534 194 75 0M1200 0L760 210 733 194 1120 0" fill="#313429"/><g fill="#634e37" stroke="#a18a5e" stroke-width="3"><rect x="746" y="355" width="185" height="112" rx="7"/><path d="M746 389h185M780 355v112m119-112v112"/><rect x="827" y="380" width="24" height="27" fill="#bcab7f"/></g>' : ''}
    ${loc === 'study' ? '<g fill="#4f4936" stroke="#9e8a61" stroke-width="5"><rect x="722" y="100" width="316" height="331"/><path d="M727 205h302M727 313h302"/></g><g stroke="#807757" stroke-width="13"><path d="M751 123v75m24-68v68m28-83v83m33-78v78m35-72v72m35-72v72m35-69v69m31-80v80M752 236v65m32-65v65m32-65v65m32-65v65m32-65v65m32-65v65m32-65v65m32-65v65"/></g>' : ''}
    ${['corridor','memory'].includes(loc) ? '<g fill="#2a372e" stroke="#87806a" stroke-width="7"><path d="M520 123H719V471H520Z"/><path d="M790 150H932V459H790Z"/></g><g fill="#ac9a6d"><rect x="691" y="298" width="6" height="27"/><rect x="907" y="310" width="6" height="23"/></g>' : ''}
    <path d="M0 445H1200V560H0Z" fill="${night?'#24332c':'#424a39'}"/><path d="M0 445H1200M600 445L0 560M600 445L1200 560M600 445L270 560M600 445L930 560" stroke="#828269" stroke-opacity=".3"/>
    ${loc === 'parlor' ? '<path d="M160 475L630 450 1090 482 617 555Z" fill="#746449" opacity=".45"/>' : ''}
    <rect width="1200" height="560" fill="url(#${prefix}-grain)"/><rect width="1200" height="560" fill="url(#${prefix}-vignette)"/>`;
}
function povView(mode) {
  if (!mode) return '';
  const arm = (side,x) => `<g transform="translate(${x} 490)"><g data-pov-wrist="${side}"><path d="M-32 100L-17 10Q0-2 18 12L30 100Z" fill="#526b60" stroke="#99ad97" stroke-width="2"/><path data-pov-palm d="M-18 12V-12Q-12-22-3-12V-30Q2-40 6-29V-15Q16-23 19-10L19 12Z" fill="#c3a084" stroke="#8e7059" stroke-width="1.2"/></g></g>`;
  return `<g data-pov="${mode}"><g data-pov-lift>
    ${arm('L',448)}${arm('R',747)}
    ${mode === 'read' ? '<g data-pov-book><path d="M436 397Q525 373 597 403Q674 373 765 397L744 510Q672 489 600 516Q525 488 453 510Z" fill="#4a3a2c" stroke="#bcaa80" stroke-width="3"/><path d="M448 395Q530 377 599 408V507Q532 482 459 503Z" fill="#dbcfaa"/><path d="M603 408Q674 377 754 395L736 503Q665 482 603 507Z" fill="#d7cba6"/><g stroke="#9e8c68" stroke-width="1.5"><path d="M469 421L565 424M467 438L577 441M470 456L567 460M475 475L553 480M632 425L726 416M627 446L721 434M628 466L715 453M632 484L711 474"/></g><g transform="translate(600 406)"><g data-pov-page><path d="M2 0Q80-27 150-12L136 95Q65 72 2 101Z" fill="#e6d9b6" stroke="#b2a078" stroke-width="1"/></g></g><path d="M598 404v108" stroke="#ac976e" stroke-width="2"/></g><g fill="#c3a084" stroke="#8e7059" stroke-width="1"><path d="M443 466q24-19 25-9l-17 25Z"/><path d="M752 466q-24-19-25-9l17 25Z"/></g>' : ''}
  </g></g>`;
}
export function characterStageView(shot = {}) {
  const plan = performanceFor(shot), loc = shot.ending === 'fire' ? 'attic' : shot.ending === 'escape' ? 'corridor' : shot.location;
  // IDs are deterministic, local, and contain no model/user strings.
  let hash = 0; for (const c of String(shot.id || 'stage')) hash = (hash*31 + c.charCodeAt(0))>>>0;
  const prefix = `rig-${hash.toString(36)}`;
  return `<svg data-rig-scene="true" data-performance="${plan.clip || (plan.pov ? 'pov-'+plan.pov : 'quiet')}" data-duration="${durationFor(shot)}" viewBox="0 0 1200 560" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <g data-room>${roomView(loc,shot.phase === 'night' || shot.ending === 'fire',prefix)}</g>
    <g data-cast>${castFor(shot).map(slot=>actorView(slot.id,{...slot,prefix})).join('')}</g>${povView(plan.pov)}
  </svg>`;
}
const MOUTHS = Object.freeze({
  closed: ['M-9 33Q0 37 9 33','none'],
  open: ['M-8 32Q0 30 8 32Q8 45 0 45Q-8 45-8 32Z','#533730'],
  round: ['M-5 32Q0 28 5 32Q9 43 0 44Q-8 43-5 32Z','#533730'],
  wide: ['M-12 33Q0 30 12 33L9 39Q0 43-9 39Z','#533730'],
  small: ['M-8 34Q0 32 8 34Q5 41 0 40Q-5 41-8 34Z','#533730'],
});
function propView(prop,side) {
  if (side === 'R' && ['notebook','document'].includes(prop)) return '<path d="M-3-5L24 23 27 28 19 24-7-1Z" fill="#c6ae76" stroke="#5c503b" stroke-width="1"/>';
  if (side === 'L' && prop === 'notebook') return '<path d="M-33-29H66V-1H-33Z" fill="#483e2f" stroke="#b9a779" stroke-width="2"/><path d="M-29-26H62V-4H-29Z" fill="#d6c7a1"/><path d="M18-26V-4M-24-20H12M24-20H56M-24-12H10M24-12H56" stroke="#ae9569" stroke-width="1"/>';
  if (side === 'L' && prop === 'document') return '<path d="M-18-46H55V20H-18Z" fill="#ddcfad" stroke="#a18b64"/><path d="M-7-31H43M-7-23H40M-7-15H44M-7-7H31" stroke="#ab956d"/>';
  return '';
}
/** Renderer has no clock of its own. The existing CinemaDirector is the only
 * RAF owner. Numeric attributes update linked SVG joints, not the whole DOM. */
export class CharacterStage {
  constructor(frame,shot,{enteringActors=null}={}) {
    this.svg = frame?.querySelector?.('[data-rig-scene]');
    if (this.svg?.tagName?.toLowerCase() !== 'svg') { this.svg=null; return; }
    this.shot=shot; this.duration=durationFor(shot); this.plan=performanceFor(shot); this.last=null; this.enteringActors=enteringActors;
    this.actors=[...this.svg.querySelectorAll('[data-rig-actor]')].map(el=>({ el,id:el.dataset.rigActor,lead:el.dataset.lead==='true',
      bones:Object.fromEntries([...el.querySelectorAll('[data-bone]')].map(b=>[b.dataset.bone,b])),
      faces:Object.fromEntries([...el.querySelectorAll('[data-face]')].map(b=>[b.dataset.face,b])),
      fingers:[...el.querySelectorAll('[data-fingers]')],
    }));
    for (const a of this.actors) {
      if (a.id===this.plan.id) for(const s of ['L','R']) a.el.querySelector(`[data-hand-prop=${s}]`).innerHTML=propView(this.plan.prop,s);
      a.el.dataset.clip=a.id===this.plan.id?this.plan.clip:'listen';
    }
    this.pov=this.svg.querySelector('[data-pov-lift]');
    this.wrists=[...this.svg.querySelectorAll('[data-pov-wrist]')];
    this.page=this.svg.querySelector('[data-pov-page]');
    this.layout();
    const Observer=this.svg.ownerDocument.defaultView?.ResizeObserver;
    if(Observer){this.observer=new Observer(()=>this.layout());this.observer.observe(this.svg);}
  }
  layout(){
    if(!this.svg)return;
    const metrics=stageLayoutMetrics(this.svg.getBoundingClientRect().width);
    const width=metrics.viewWidth;
    this.svg.setAttribute('viewBox',`0 0 ${width.toFixed(3)} 560`);
    this.svg.dataset.layout=metrics.compact>.5?'portrait':'landscape';
    this.svg.dataset.compact=metrics.compact.toFixed(3);
    this.svg.querySelector('[data-room]').setAttribute('transform',`translate(${((width-1200)/2).toFixed(3)} 0)`);
    this.svg.querySelector('[data-pov]')?.setAttribute('transform',`translate(${((width-1200)/2).toFixed(3)} 0)`);
    const stage=this.svg.closest('.cinema-stage');
    if(stage) stage.style.aspectRatio=`${width.toFixed(3)} / 560`;
    const slots=castFor(this.shot);
    for(const a of this.actors){
      const slot=slots.find(s=>s.id===a.id);
      if(!slot)continue;
      const ensemble=this.shot.location==='parlor' && !['fire','escape'].includes(this.shot.ending);
      const side=ensemble && ['doctor','rochester'].includes(a.id) && !a.lead;
      const delta=!ensemble && slots.length===1?0:(slot.x-600)*metrics.spread;
      const x=width/2+delta;
      const scale=a.lead?metrics.leadScale:(side?metrics.backScale:metrics.frontScale);
      const y=side?metrics.backY:metrics.frontY;
      a.el.setAttribute('transform',`translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${scale.toFixed(3)})`);
      a.el.dataset.depth=a.lead?'lead':side?'back':'front';
    }
  }
  paint(ms,{speaking=false,revealed=0,reduced=false,ambientMs=ms}={}) {
    if(!this.svg) return;
    ambientMs=Math.max(0,Number.isFinite(ambientMs)?ambientMs:0);
    ms=clamp(ms,0,this.duration);
    const phase=ms/this.duration*PERFORMANCE_MS;
    const signature=`${ms===this.duration?'end':Math.floor(ms/24)}:${speaking}:${revealed}:${reduced}:${reduced?'still':Math.floor(ambientMs/16)}`;
    if(signature===this.last)return; this.last=signature;
    this.svg.dataset.motionTime=String(Math.round(ms));
    this.svg.dataset.ambientTime=String(Math.round(ambientMs));
    for(const a of this.actors){
      const principal=a.id===this.plan.id;
      const p=samplePose(principal?this.plan.clip:'listen',phase,{actor:a.id,emotion:principal?this.plan.emotion:'neutral',reduced,ambientMs,entering:this.shot.part===0 && (this.enteringActors===null || this.enteringActors.includes(a.id))});
      const b=a.bones, f=a.faces;
      b.root.setAttribute('transform',`translate(${p.x.toFixed(3)} ${p.y.toFixed(3)})`);
      for(const name of ['body','head','upperL','lowerL','handL','upperR','lowerR','handR','thighL','shinL','footL','thighR','shinR','footR','hair','hem'])b[name]?.setAttribute('transform',rot(p[name]));
      b.body.setAttribute('transform',`${rot(p.body)} scale(${Math.cos(p.turn*Math.PI/180).toFixed(3)} 1)`);
      const yaw=clamp(p.headYaw || p.turn,-32,32), turn=Math.sin(yaw*Math.PI/180), shift=turn*3;
      // Skull, hair, outline and features share the head turn. Features also
      // foreshorten on the face surface; the silhouette clips any edge strokes.
      f.skull.setAttribute('transform',`translate(${(turn*4).toFixed(3)} 0) scale(${(1-Math.abs(turn)*.16).toFixed(3)} 1)`);
      a.el.dataset.headYaw=yaw.toFixed(2);
      f.turn.setAttribute('transform',`translate(${shift.toFixed(3)} 0) scale(${(1-Math.abs(turn)*.26).toFixed(3)} 1)`);
      for(const side of ['L','R']){
        const far=(yaw>0 && side==='L') || (yaw<0 && side==='R');
        const opacity=far?1-Math.abs(turn)*.65:1;
        f['eye'+side].setAttribute('opacity',opacity);
        f['pupil'+side].setAttribute('opacity',opacity);
      }
      f.nose.setAttribute('d',`M2 0L${(shift*.55-1).toFixed(2)} 20 ${(shift*.6+8).toFixed(2)} 23`);
      f.eyes.setAttribute('transform',`translate(0 2) scale(1 ${clamp(p.eye,.08,1).toFixed(3)}) translate(0 -2)`);
      f.gaze.setAttribute('transform',`translate(${(p.gaze+shift*.28).toFixed(3)} 0)`);
      f.browL.setAttribute('transform',rot(p.brow,-15,-10)); f.browR.setAttribute('transform',rot(-p.brow,16,-10));
      const viseme=mouthFor(this.shot.text,revealed > 0 ? Math.floor((revealed-1)/4)*4+1 : 0,speaking&&principal&&!reduced&&!['lens','discovery','narrative'].includes(this.shot.kind));
      a.el.dataset.viseme=viseme;const [d,fill]=MOUTHS[viseme];f.mouth.setAttribute('d',d);f.mouth.setAttribute('fill',fill);
      a.fingers.forEach(g=>g.setAttribute('transform',p.hand==='grip'?'translate(0 15) scale(1 .28) translate(0 -15)':p.hand==='point'?'rotate(-65 0 14)':'rotate(0)'));
      a.el.setAttribute('opacity',a.lead?'1':'.73');
    }
    if(this.pov){
      const p=samplePov(phase,this.plan.pov,reduced,ambientMs);
      this.pov.setAttribute('transform',`translate(0 ${p.lift.toFixed(3)})`);
      this.wrists.forEach((w,i)=>w.setAttribute('transform',`translate(${(i?-1:1)*p.inset} 0) ${rot((i?-1:1)*p.wrist)}`));
      if(this.page)this.page.setAttribute('transform',`scale(${Math.cos(p.page*Math.PI/180).toFixed(3)} 1)`);
    }
  }
  dispose(){this.observer?.disconnect();this.observer=null;this.svg=null;this.actors=[];this.pov=null;this.wrists=[];this.page=null;}
}
