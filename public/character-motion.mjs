/** Authored 2D skeletal performance. Pure projection of committed shots: no game
 * state changes, requests, storage, clocks or text-to-gameplay interpretation. */
export const ACTORS = Object.freeze({
  doctor: Object.freeze({ name: '医生', coat: '#344a50', shade: '#20343b', trim: '#839491', vest: '#9d9982', skin: '#c9ab8e', hair: '#a29e8d', female: false, seed: 3 }),
  rochester: Object.freeze({ name: 'Rochester', coat: '#493c36', shade: '#292724', trim: '#8e7b5c', vest: '#655b40', skin: '#ba9476', hair: '#302a27', female: false, seed: 7 }),
  servant: Object.freeze({ name: '老仆人', coat: '#615e50', shade: '#393e35', trim: '#a8a58d', vest: '#c2bba1', skin: '#b99a80', hair: '#b0aaa0', female: true, seed: 11 }),
  mary: Object.freeze({ name: '玛丽', coat: '#62694f', shade: '#353f34', trim: '#a6aa8a', vest: '#b8ad8b', skin: '#c8a383', hair: '#584339', female: true, seed: 17 }),
});
export const CLIPS = Object.freeze(['listen', 'speak', 'write', 'think', 'reassure', 'accuse', 'recoil', 'testify', 'refuse', 'hesitate', 'quote']);
// Canonical keyframe time, not a mandatory wait for every utterance.
export const PERFORMANCE_MS = 4800;
export const POV_MODES = Object.freeze(['plead', 'read', 'release', 'recoil', 'rest']);
export function durationFor(shot = {}) {
  if (shot.ending) return 4200;
  if (shot.kind === 'discovery') return 3600;
  if (shot.kind === 'lens') return 2200;
  if (shot.kind === 'counter') return 2800;
  return Math.min(4200, Math.max(1200, 800 + Array.from(String(shot.text ?? '')).length * 40));
}
export const JOINTS = Object.freeze(['root', 'body', 'head', 'upperL', 'lowerL', 'handL', 'upperR', 'lowerR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'hair', 'hem']);
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const ease = t => { const x = clamp(t); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;
const keys = (t, points) => {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (t <= points[i][0]) return mix(points[i - 1][1], points[i][1], ease((t - points[i - 1][0]) / (points[i][0] - points[i - 1][0])));
  return points.at(-1)[1];
};
export function mouthFor(text, revealed, speaking) {
  if (!speaking || !Number.isSafeInteger(revealed) || revealed <= 0) return 'closed';
  const c = Array.from(String(text ?? ''))[Math.min(revealed - 1, Array.from(String(text ?? '')).length - 1)] || '';
  if (!c || /[\s，。！？；：,.!?;:、…—“”"'（）()]/u.test(c)) return 'closed';
  if (/[bpmBPM]/u.test(c)) return 'closed';
  if (/[ouOU]/u.test(c)) return 'round';
  if (/[eiEI]/u.test(c)) return 'wide';
  return ['open', 'wide', 'round', 'small'][c.codePointAt(0) % 4];
}
/** Presence is recorded by the server, independently of who is speaking.
 * Unmarked legacy shots use only established speakers/targets and parlor blocking;
 * never infer an arrival from arbitrary model prose or the final NPC state. */
function stageIds(shot) {
  if (shot.ending === 'fire') return [];
  if (shot.ending === 'escape') {
    const helpers = Array.isArray(shot.onStage) ? shot.onStage : Array.isArray(shot.helpers) ? shot.helpers : [];
    return [...new Set(helpers.filter(id => ['mary', 'servant'].includes(id)))];
  }
  if (Array.isArray(shot.onStage)) return [...new Set(shot.onStage.filter(id => Object.hasOwn(ACTORS, id)))];
  const id = Object.hasOwn(ACTORS, shot.speaker) ? shot.speaker : null;
  if (shot.ending === 'proof') return ['rochester', 'doctor'];
  const present = shot.location === 'parlor' ? ['rochester', 'doctor'] : [];
  if (id && !present.includes(id)) present.push(id);
  if (shot.kind === 'player' && Object.hasOwn(ACTORS, shot.target) && !present.includes(shot.target)) present.push(shot.target);
  return present;
}
/** Only shot.kind / historical Lens / committed ending choose the clip. Model
 * prose is never evaluated as code, and its stage directions cannot issue cues. */
export function performanceFor(shot = {}) {
  const id = Object.hasOwn(ACTORS, shot.speaker) ? shot.speaker : 'bertha';
  const lens = ['madness', 'doubt', 'lucid'].includes(shot.lenses?.[id]) ? shot.lenses[id] : 'madness';
  if (shot.ending === 'proof') return { id: 'doctor', clip: 'refuse', emotion: 'resolved', prop: 'document', pov: 'release' };
  if (shot.ending === 'escape') return { id: 'bertha', clip: null, emotion: 'resolved', prop: null, pov: 'release' };
  if (shot.ending === 'fire') return { id: 'bertha', clip: null, emotion: 'sad', prop: null, pov: 'recoil' };
  if (shot.kind === 'discovery') return { id: 'bertha', clip: null, emotion: 'curious', prop: shot.objectId === 'mother-journal' ? 'diary' : 'document', pov: 'read' };
  if (shot.kind === 'counter') return { id: 'rochester', clip: 'accuse', emotion: 'stern', prop: null, pov: null };
  if (shot.kind === 'lens') return { id, clip: lens === 'lucid' ? 'reassure' : lens === 'doubt' ? 'think' : 'recoil', emotion: lens === 'lucid' ? 'warm' : lens === 'doubt' ? 'curious' : 'worried', prop: null, pov: null };
  if (id === 'bertha') {
    if (shot.kind === 'player') return { id, clip: null, emotion: 'resolved', prop: null, pov: 'plead' };
    const present = stageIds(shot);
    const observer = present.includes('doctor') ? 'doctor' : present[0];
    // Narration is not NPC speech: silent breathing/listening, not lip sync.
    return observer ? { id: observer, clip: 'listen', emotion: 'neutral', prop: null, pov: null }
      : { id, clip: null, emotion: 'neutral', prop: null, pov: 'rest' };
  }
  if (id === 'doctor') return { id, clip: lens === 'madness' ? 'write' : lens === 'doubt' ? 'think' : 'reassure', emotion: lens === 'madness' ? 'stern' : lens === 'doubt' ? 'curious' : 'warm', prop: lens === 'madness' ? 'notebook' : null, pov: null };
  if (id === 'rochester') return { id, clip: shot.quotes?.length ? 'quote' : 'speak', emotion: 'stern', prop: null, pov: null };
  return { id, clip: lens === 'madness' ? 'hesitate' : lens === 'doubt' ? 'testify' : 'reassure', emotion: lens === 'madness' ? 'worried' : lens === 'doubt' ? 'curious' : 'warm', prop: null, pov: null };
}
export function castFor(shot = {}) {
  const plan = performanceFor(shot), ids = stageIds(shot);
  // Discovery overlays hands/paper; it does not erase people in the room.
  // Proof stays in the parlor. Escape/fire have their own explicit exit cast.
  const parlor = shot.location === 'parlor' && !['escape', 'fire'].includes(shot.ending);
  return ids.map((id, i) => ({ id, lead: id === plan.id,
    x: parlor ? (id === 'rochester' ? 260 : id === 'doctor' ? 940 :
      ids.includes('mary') && ids.includes('servant') ? (id === 'mary' ? 460 : 730) : 600)
      : ids.length === 1 ? 640 : 600 + (i - (ids.length - 1) / 2) * 340 }));
}
/** Seeded, O(1), non-periodic blink timing. A slot has exactly one event, but
 * its centre and duration vary by actor and slot. No random calls/extra clocks. */
function motionNoise(index, seed) {
  let n = Math.imul((index | 0) ^ Math.imul(seed, 0x45d9f3b), 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
export function blinkAt(ms, seed = 3) {
  const clock = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const slot = Math.floor(clock / 3000);
  const centre = (slot + .2 + .6 * motionNoise(slot, seed)) * 3000;
  const length = 150 + 65 * motionNoise(slot, seed + 23);
  const phase = (clock - centre) / length;
  return phase < -.35 || phase > .65 ? 1 :
    phase < 0 ? 1 - .92 * ease((phase + .35) / .35) : .08 + .92 * ease(phase / .65);
}
/** Two linked bones, down-axis angles in degrees; clamps unreachable targets. */
export function solveArm(dx, dy, bend = 1, a = 72, b = 68) {
  dx = Number.isFinite(dx) ? dx : 0; dy = Number.isFinite(dy) ? dy : a+b;
  const d = Math.max(Math.abs(a-b)+.01, Math.min(a+b-.01, Math.hypot(dx,dy)));
  const target = Math.atan2(-dx,dy), sign = bend < 0 ? -1 : 1;
  const beta = Math.acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1));
  return { upper: (target-sign*beta)*180/Math.PI,
    lower: sign*Math.acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1))*180/Math.PI };
}
export function samplePose(clip = 'listen', ms = 0, { actor = 'doctor', emotion = 'neutral', entering = true, reduced = false, ambientMs = ms } = {}) {
  if (!CLIPS.includes(clip)) clip = 'listen';
  const profile = ACTORS[actor] || ACTORS.doctor;
  const t = (reduced ? 2200 : clamp(ms, 0, PERFORMANCE_MS)) / 1000;
  const settle = 1 - ease((t - 4.05) / .75);
  const start = ease((t - .68) / .45);
  const alive = reduced ? 0 : start * settle; // Finite semantic gesture only.
  const life = reduced ? 2.2 : Math.max(0, Number.isFinite(ambientMs) ? ambientMs : 0) / 1000;
  const idle = reduced ? 0 : 1;
  const gesture = reduced ? 1 : keys(t, [[0, 0], [.65, 0], [1.25, 1], [3.4, 1], [4.8, 0]]);
  const walk = entering && !reduced ? 1 - ease(t / .72) : 0;
  const stride = Math.sin(t * Math.PI * 5) * walk;
  const p = { x: -45 * walk, y: -2.5 * Math.abs(stride), body: 0, head: 0, turn: 0, headYaw: 0,
    upperL: 6, lowerL: -12, handL: 0, upperR: -6, lowerR: 12, handR: 0,
    thighL: 0, shinL: 0, footL: 0, thighR: 0, shinR: 0, footR: 0,
    hair: 0, hem: 0, eye: 1, gaze: 0, brow: 0, prop: 1, hand: 'open' };
  p.thighL = 21 * stride; p.thighR = -21 * stride;
  p.shinL = Math.max(0, -stride) * 28; p.shinR = Math.max(0, stride) * 28;
  p.footL = -p.thighL - p.shinL; p.footR = -p.thighR - p.shinR;
  p.upperL += -16 * stride; p.upperR += 16 * stride;
  // Ambient time is NOT clamped to the 4.8s gesture. It advances for the full
  // visible shot (including manual holds) and survives cuts in the director.
  p.y += .65 * Math.sin(life * 1.65 + profile.seed) * idle;
  p.body = (.9 * Math.sin(life * 1.65 + profile.seed) + .2 * Math.sin(life * .63)) * idle;
  p.head = -1.4 * Math.sin(life * 1.31 + profile.seed * .4) * idle;
  p.hair = Math.sin(life * 2.73 + profile.seed * .6) * 2 * idle;
  p.hem = 3 * stride + Math.sin(life * 1.77 + profile.seed * .3) * idle;
  p.eye = reduced ? 1 : blinkAt(ambientMs, profile.seed);
  p.brow = ({ stern: -9, worried: 10, curious: 5, warm: -1, sad: 12, resolved: -3 })[emotion] || 0;
  p.gaze = actor === 'rochester' ? 2 : -2;
  const g = gesture, beat = Math.sin((t - 1) * 6) * alive;
  switch (clip) {
    case 'speak': p.upperR -= 39*g; p.lowerR -= 58*g; p.handR = -14*g; p.head += beat; p.turn = -16*g; p.headYaw = -24*g; break;
    case 'write': { const l=solveArm(22,100,-1), r=solveArm(-29+3*Math.sin(t*14)*alive,78+2*Math.cos(t*10)*alive,1);
      p.upperL=mix(p.upperL,l.upper,g); p.lowerL=mix(p.lowerL,l.lower,g);
      p.upperR=mix(p.upperR,r.upper,g); p.lowerR=mix(p.lowerR,r.lower,g);
      p.handL=-(p.upperL+p.lowerL); p.handR=-(p.upperR+p.lowerR)-18;
      p.head += 13*g; p.body += 4*g; p.hand = 'grip'; break; }
    case 'think': p.upperR += 20*g; p.lowerR += 146*g; p.handR = -20*g; p.head -= 11*g; p.turn = 18*g; p.headYaw = 34*g; p.hand = 'grip'; break;
    case 'reassure': p.upperR -= 65*g; p.lowerR -= 23*g; p.handR = -45*g; p.head += 4*g + beat*.55; break;
    case 'accuse': p.upperR -= 95*g; p.lowerR += 8*g; p.handR = -7*g; p.body -= 5*g; p.head -= 4*g; p.hand = 'point'; break;
    case 'recoil': p.body += 8*g; p.upperL += 37*g; p.lowerL += 117*g; p.upperR -= 46*g; p.lowerR -= 101*g; p.head -= 9*g; p.x += 16*g; break;
    case 'testify': p.upperL += 27*g; p.lowerL += 116*g; p.upperR -= 40*g; p.lowerR -= 41*g; p.head += 5*g + beat*.6; p.turn = -18*g; p.headYaw = -28*g; break;
    case 'refuse': p.upperR -= 76*g; p.lowerR -= 53*g; p.handR = -48*g; p.head += 7 * Math.sin(t*5)*alive; p.upperL += 15*g; p.lowerL += 52*g; break;
    case 'hesitate': {
      // A speaking performance, distinct from passive listening: protect the
      // chest, check the doorway, return the gaze to Bertha.
      const look = reduced ? .85 : keys(t, [[0,0],[.7,0],[1.65,1],[2.55,1],[3.3,-.45],[4.8,0]]);
      p.turn = 24*look; p.headYaw = 52*look; p.head -= 7*g;
      p.upperL += 24*g; p.lowerL += 123*g;
      p.upperR -= 31*g; p.lowerR -= 107*g; p.handL = 22*g;
      p.body += 4*g; break;
    }
    case 'quote':
      p.turn = -20*g; p.headYaw = -32*g; p.head -= 5*g;
      p.upperL += 43*g; p.lowerL += 67*g; p.handL = 30*g;
      p.upperR -= 18*g; p.lowerR -= 43*g; break;
    default: // Quiet secondary cast do not gesticulate across another actor.
      p.upperL += 2*g; p.lowerL += 2*g; p.upperR -= 2*g; p.lowerR -= 2*g;

  }
  // Limit yaw to the supported three-quarter drawing rather than sliding an
  // unbounded facial mask outside a front-facing skull.
  p.headYaw = clamp(p.headYaw, -32, 32);
  // Reduced motion is a meaningful static key pose, not a blank/hidden actor.
  if (reduced) { p.x = 0; p.y = 0; p.thighL = p.thighR = p.shinL = p.shinR = p.footL = p.footR = p.hair = p.hem = 0; }
  return p;
}
export function samplePov(ms, mode = 'plead', reduced = false, ambientMs = ms) {
  const t = (reduced ? 2200 : clamp(ms, 0, PERFORMANCE_MS)) / 1000;
  const life = reduced ? 2.2 : Math.max(0, Number.isFinite(ambientMs) ? ambientMs : 0) / 1000;
  const breath = reduced ? 0 : Math.sin(life * 1.65 + .8) * 1.4;
  if (mode === 'rest') return { lift: 32 + breath, inset: -8, tilt: 0, page: 0, wrist: 5 + breath * .3 };
  // Ending actions need different geometry, not merely different data labels.
  if (mode === 'release') {
    const lower = reduced ? 1 : ease((t - .7) / 2.7);
    return { lift: -35 + 170*lower + breath, inset: 20 - 15*lower, tilt: 0, page: 0, wrist: -12 + 20*lower };
  }
  if (mode === 'recoil') {
    const drawBack = reduced ? 1 : keys(t, [[0,0],[.3,0],[1.05,1],[3.6,1],[4.8,.88]]);
    return { lift: 85 - 76*drawBack + breath, inset: 62*drawBack, tilt: 0, page: 0, wrist: 32*drawBack };
  }
  const raise = reduced ? 1 : keys(t, [[0,0],[.35,0],[1.15,1],[3.9,1],[4.8,.86]]);
  return { lift: 105*(1-raise) + breath, inset: mode === 'read' ? 0 : 35*raise, tilt: mode === 'read' ? -4*raise : -16*raise,
    page: mode === 'read' ? (reduced ? 0 : 155*keys(t,[[0,0],[1.65,0],[2.75,1],[3.2,1],[3.7,0]])) : 0,
    wrist: mode === 'read' ? -8*raise : -24*raise };
}
