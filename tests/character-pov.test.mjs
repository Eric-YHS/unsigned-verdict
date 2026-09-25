import test from 'node:test';
import assert from 'node:assert/strict';
import { samplePov, performanceFor, castFor, PERFORMANCE_MS } from '../public/character-motion.mjs';

test('ending hands: release lowers the arms; recoil draws them in, not the same pleading pose', () => {
  assert.equal(performanceFor({ ending: 'escape' }).pov, 'release');
  assert.equal(performanceFor({ ending: 'fire' }).pov, 'recoil');
  assert.ok(samplePov(3000, 'release').lift > samplePov(0, 'release').lift);
  assert.ok(samplePov(3000, 'recoil').lift < samplePov(0, 'recoil').lift);
  for (const ms of [1200, 2200, 3000, PERFORMANCE_MS]) {
    assert.notDeepEqual(samplePov(ms, 'release'), samplePov(ms, 'plead'));
    assert.notDeepEqual(samplePov(ms, 'recoil'), samplePov(ms, 'plead'));
    assert.notDeepEqual(samplePov(ms, 'release'), samplePov(ms, 'recoil'));
  }
  for (const mode of ['release', 'recoil']) {
    assert.deepEqual(samplePov(0, mode, true), samplePov(4000, mode, true));
    assert.deepEqual(samplePov(PERFORMANCE_MS, mode, false, 7000), samplePov(PERFORMANCE_MS + 1000, mode, false, 7000));
  }
});

test('parlor ensemble: visiting witnesses remain central without moving the two background NPC slots', () => {
  const fixed = castFor({ location: 'parlor', speaker: 'doctor' });
  for (const speaker of ['mary', 'servant']) {
    const cast = castFor({ location: 'parlor', speaker });
    assert.deepEqual(cast.slice(0, 2).map(({ id, x }) => [id, x]), fixed.map(({ id, x }) => [id, x]));
    const lead = cast.find(c => c.lead);
    assert.equal(lead.id, speaker);
    assert.ok(lead.x > fixed[0].x && lead.x < fixed[1].x);
  }
});
