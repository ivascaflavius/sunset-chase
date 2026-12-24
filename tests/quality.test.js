import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { Quality: Q } = load(['quality.js'], ['Quality']);
const fresh = (change) => ({ ...Q.DEFAULTS, ...change });
const run = (settings, seconds, area = 5e6) => {
  const q = Q.create(() => settings, () => {});
  for (let i = 0; i < 1200; i++) q.frame(typeof seconds === 'function' ? seconds(q) : seconds, area);
  return q;
};

test('a fast device stays on high', () => assert.equal(run(fresh(), 1 / 60).level, 'high'));
test('a slow device steps down to low', () => assert.equal(run(fresh(), 1 / 25).level, 'low'));
test('it stops at the first level that runs smoothly', () => assert.equal(run(fresh(), (q) => (q.level === 'high' ? 1 / 35 : 1 / 60)).level, 'medium'));
test('the level found is remembered for that window size only', () => {
  const s = fresh();
  run(s, 1 / 25);
  assert.equal(run(s, 1 / 60).level, 'low');
  assert.equal(run(s, 1 / 60, 1e6).level, 'high');
});
test('a week later it tries one level higher', () => {
  assert.equal(run(fresh({ level: 'low', area: 5e6, at: Date.now() - 8 * 24 * 3600 * 1000 }), 1 / 60).level, 'medium');
});
test('a level the player picked is never changed', () => assert.equal(run(fresh({ mode: 'high' }), 1 / 20).level, 'high'));
test('a phone saving power is not mistaken for a slow one', () => assert.equal(run(fresh(), 1 / 30).level, 'high'));
test('a huge window stays within the pixel limit', () => {
  const r = Q.pixelRatio(Q.SPEC.medium, 3440, 1300, 1);
  assert.ok(r < 1 && r * r * 3440 * 1300 <= Q.SPEC.medium.pixels + 1);
});
