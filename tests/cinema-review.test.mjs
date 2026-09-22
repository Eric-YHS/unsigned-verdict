import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CinemaDirector, cinemaPlayerView } from '../public/cinema.mjs';
const KEY = 'unsigned-verdict:cinema-motion:v1';
const state = (count=1) => ({id:'review-story',revision:count,day:1,phase:'day',location:'parlor',ending:null,
  messages:Array.from({length:count},(_,i)=>({id:`m${i}`,text:'我的话。',kind:'narrative',day:1,phase:'day',location:'parlor'}))});
function memory() {const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
function setup(storage=memory(), reduced=false) {
  let time=0,id=0;const frames=new Map();
  const win={document:{hidden:false},requestAnimationFrame:fn=>{frames.set(++id,fn);return id},cancelAnimationFrame:key=>frames.delete(key),
    tick(){time+=100;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(time))},get count(){return frames.size}};
  const d=new CinemaDirector({storage,window:win,reduced});d.draw=()=>{};
  d.sync(state(),{fresh:true});d.attach({}, {onBoundary:()=>{}});return {d,win,storage};
}
test('review F2 stage is a named region with discoverable local keyboard shortcuts',()=>{
  const html=cinemaPlayerView();assert.match(html,/id="cinema-frame"[^>]*role="region"/);
  assert.match(html,/aria-label="动画舞台"/);assert.match(html,/aria-keyshortcuts="Space Enter A"/);
  assert.match(html,/aria-describedby="cinema-keyboard-help"/);assert.match(html,/id="cinema-keyboard-help"/);
});
test('review F6 idle auto choice schedules no frame and does not change the cursor',()=>{
  const {d,win}=setup();d.handle('skip');const before=d.playback.serialize();d.handle('auto');
  assert.equal(d.autoAdvance,true);assert.equal(d.auto,false);assert.equal(win.count,0);assert.deepEqual(d.playback.serialize(),before);
});
test('review F6 skip preserves preference and the next committed segment uses it',()=>{
  const {d,win}=setup();d.handle('auto');d.handle('skip');assert.equal(d.autoAdvance,true);assert.equal(d.auto,false);
  d.sync(state(2));d.attach({});assert.equal(d.auto,true);assert.equal(d.playback.current.messageId,'m1');assert.equal(win.count,1);d.detach();
});
test('review F6 natural segment end stops the clock without forgetting auto preference',()=>{
  const {d,win}=setup();d.handle('auto');for(let i=0;i<80;i++)win.tick();
  assert.equal(d.active,false);assert.equal(d.auto,false);assert.equal(d.autoAdvance,true);assert.equal(win.count,0);
});
test('review F6 preference survives reload while manual pause keeps precedence',()=>{
  const {d,storage}=setup();d.handle('auto');d.handle('pause');d.detach();
  const restored=setup(storage);assert.equal(restored.d.autoAdvance,true);assert.equal(restored.d.paused,true);
  assert.equal(restored.d.auto,false);assert.equal(restored.win.count,0);
  restored.d.handle('pause');assert.equal(restored.d.auto,true);restored.d.detach();
});
test('review F6 legacy motion settings default to manual and no transcript is stored in preferences',()=>{
  const storage=memory();storage.setItem(KEY,JSON.stringify({paused:false,reduced:false}));const {d}=setup(storage);
  assert.equal(d.autoAdvance,false);d.handle('auto');const saved=JSON.parse(storage.getItem(KEY));
  assert.deepEqual(Object.keys(saved).sort(),['autoAdvance','paused','reduced']);assert.equal(saved.autoAdvance,true);d.detach();
});
test('review F6 reduced motion overrides execution, not the selected preference',()=>{
  const {d,win}=setup();d.handle('auto');d.setSystemReduced(true);
  assert.equal(d.autoAdvance,true);assert.equal(d.auto,false);assert.equal(win.count,0);
  d.setSystemReduced(false);assert.equal(d.auto,true);assert.equal(win.count,1);d.detach();
});
test('review F6 menu and background suspension preserve choice and do not catch up',()=>{
  const {d,win}=setup();d.handle('auto');d.attach({}, {suspended:true});
  assert.equal(d.autoAdvance,true);assert.equal(d.auto,false);assert.equal(win.count,0);
  d.attach({});assert.equal(d.auto,true);win.document.hidden=true;d.visibilityChanged();const before=d.playback.serialize();
  for(let i=0;i<50;i++)win.tick();assert.deepEqual(d.playback.serialize(),before);assert.equal(d.auto,false);
  win.document.hidden=false;d.visibilityChanged();assert.equal(d.auto,true);assert.equal(win.count,1);d.detach();
});
test('review F8 denied motion settings remain usable and expose persistence failure',()=>{
  const storage={getItem(){throw Error('denied')},setItem(){throw Error('denied')},removeItem(){throw Error('denied')}};
  const {d}=setup(storage);assert.doesNotThrow(()=>d.handle('auto'));
  assert.equal(d.autoAdvance,true);assert.equal(d.preferencePersistent,false);assert.equal(d.cursorPersistent,false);d.clear();
});
test('review F6 disabling auto while paused never restarts the clock',()=>{
  const {d,win}=setup();d.handle('auto');d.handle('pause');d.handle('auto');
  assert.equal(d.autoAdvance,false);assert.equal(d.paused,true);assert.equal(win.count,0);d.detach();
});
test('review busy controls cannot change an autoplay choice or cursor',()=>{
  const {d,win}=setup();d.handle('auto');d.attach({}, {busy:true});const before=d.playback.serialize();
  d.handle('auto');d.handle('skip');assert.equal(d.autoAdvance,true);assert.equal(d.auto,false);
  assert.deepEqual(d.playback.serialize(),before);assert.equal(win.count,0);d.detach();
});
