import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { Handling: H } = load(['util.js', 'handling.js'], ['Handling']);
const DT = 1 / 60;
const car = () => ({ head: 0, lat: 0, aim: 0, x: 0, drift: 0 });
const road = (change) => ({ v: 1, pull: 0, hold: 1, grip: 1, gust: 0, wet: 0, ...change });
const hold = (c, steer, seconds, r = road()) => { for (let t = 0; t < seconds; t += DT) H.steer(c, { steer }, r, DT); return c; };

test('the nose turns before the car moves over', () => {
  const c = hold(car(), 1, 0.1);
  assert.ok(c.head > 0.5, `nose ${c.head}`);
  assert.ok(c.lat < c.aim * 0.6, `sideways ${c.lat} of ${c.aim}`);
});
test('one lane takes between half a second and a second and a quarter', () => {
  const c = car(); let t = 0;
  while (c.x < 0.667 && t < 3) { H.steer(c, { steer: 1 }, road(), DT); t += DT; }
  assert.ok(t > 0.5 && t < 1.25, `${t} s`);
});
test('letting go of the wheel straightens the car', () => {
  const c = hold(hold(car(), 1, 0.6), 0, 0.8);
  assert.ok(Math.abs(c.lat) < 0.03 && Math.abs(c.head) < 0.01);
});
test('left and right are the same', () => {
  assert.ok(Math.abs(hold(car(), 1, 0.7).x + hold(car(), -1, 0.7).x) < 1e-9);
});
test('the sharpest bend can be held at full speed', () => {
  // 3.4 + 2 at the hardest, times the twistiest zone; see buildRest in world.js
  const pull = 5.4 * 1.2 * 1.36 * 0.66;
  const c = hold(car(), 1, 2, road({ v: 1.36, pull }));
  assert.ok(c.lat > 0, 'full lock still turns in');
});
test('a parked car does not slide sideways', () => assert.equal(hold(car(), 1, 1, road({ v: 0 })).x, 0));

test('a car always indicates for two seconds before it moves', () => {
  for (let t = 0; t < H.SIGNAL; t += 0.1) assert.equal(H.decide(t, 9, false), 'wait');
  assert.equal(H.decide(H.SIGNAL, 9, false), 'go');
});
test('it never starts moving when you are beside it or about to be', () => {
  for (let t = 0; t < 6; t += 0.1) {
    assert.notEqual(H.decide(t, 9, true), 'go');
    assert.notEqual(H.decide(t, H.NOTICE * 0.9, false), 'go');
  }
});
test('it gives up rather than indicating for ever', () => assert.equal(H.decide(H.SIGNAL + H.PATIENCE + 0.1, 0.2, false), 'cancel'));
test('it only indicates where you can see it, with time to react', () => {
  assert.equal(H.mayIndicate(H.SIGNAL), false);
  assert.equal(H.mayIndicate(4), true);
  assert.equal(H.mayIndicate(20), false);
  assert.equal(H.mayIndicate(H.reach(1, -0.2)), false, 'you are not catching up');
});
test('a lane change starts and ends gently', () => {
  assert.equal(H.ease(0), 0); assert.equal(H.ease(1), 1); assert.equal(H.ease(2), 1);
  assert.ok(H.ease(0.05) < 0.002 && H.ease(0.95) > 0.998);
});
test('indicators start lit and blink like real ones', () => {
  assert.equal(H.blink(0), true);
  let changes = 0;
  for (let t = 0; t < 6; t += 0.01) if (H.blink(t) !== H.blink(t + 0.01)) changes++;
  assert.ok(changes / 2 / 6 * 60 >= 90 && changes / 2 / 6 * 60 <= 120);
});
