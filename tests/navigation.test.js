import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { Navigation: N } = load(['navigation.js'], ['Navigation']);

test('Back takes one step on every screen', () => {
  const at = (state, depth = 0) => N.backAction({ state, depth });
  assert.equal(at('drive'), 'pause');
  assert.equal(at('pause'), 'resume');
  assert.equal(at('pause', 1), 'close');  // settings, opened while paused
  assert.equal(at('arrive'), 'finish');
  assert.equal(at('over'), 'menu');
  assert.equal(at('over', 1), 'close');   // garage, opened from the results
  assert.equal(at('menu', 1), 'close');
  assert.equal(at('menu'), 'exit');
});

test('Back in the middle of a drive pauses and never leaves', () => {
  let entries = 1, listener;
  const place = { state: 'menu', depth: 0 };
  const history = { state: null, pushState() { entries++; }, back() { entries--; listener(); } };
  const nav = N.create({ where: () => place, act: (a) => { place.state = { pause: 'pause', resume: 'drive' }[a]; }, history, target: { addEventListener: (_, f) => { listener = f; } } });
  nav.refresh();
  assert.equal(entries, 1, 'the bare menu adds nothing');
  place.state = 'drive'; nav.refresh();
  assert.equal(entries, 2);
  history.back();
  assert.equal(place.state, 'pause');
  assert.equal(entries, 2, 'and is ready for the next one');
  place.state = 'menu'; nav.refresh();
  assert.equal(entries, 1);
});
