/* =========================================================================
   SUNSET CHASE — handling.js
   The rules for steering and for traffic changing lanes. Nothing in here
   knows about the screen or the clock, so tests can run it on its own.
   ========================================================================= */

const Handling = (() => {
  const { clamp } = Util;

  // ----- Your car ---------------------------------------------------------------
  // The nose turns first and the car follows it. Sideways speed is in road
  // half-widths per second.
  const TURN_IN = 11;   // how quickly the nose answers the wheel
  const FOLLOW = 8;     // how quickly the car goes where the nose points
  const SIDEWAYS = 1.125;

  // car: { head -1..1, lat, x, drift }, road: { v, pull, hold, grip, gust, wet }
  function steer(car, input, road, dt) {
    const { v, pull, hold } = road;
    const want = input.steer * Math.min(1, v * 2.4);
    car.head += (want - car.head) * Math.min(1, TURN_IN * hold * dt);
    car.aim = car.drift ? (input.steer * (3 + Math.abs(pull) * 0.9)) / FOLLOW : car.head * SIDEWAYS * road.grip;
    car.lat += ((car.aim - car.lat) * FOLLOW * hold - pull * (1 - 0.15 * road.wet) + road.gust) * dt;
    car.x += car.lat * dt;
  }

  // The angle a car points when it moves sideways this fast while driving
  // forward. perWidth: road half-width divided by the distance covered per
  // second at speed 1.
  const angle = (sideways, v, perWidth) => Math.atan2(sideways * perWidth, Math.max(0.35, v));

  // How far the body leans, out of the bend and against a sudden turn.
  const lean = (curve, v, push) => clamp(-(curve * v * 0.006 + push * 0.045), -0.05, 0.05);

  // ----- Traffic ----------------------------------------------------------------
  const SIGNAL = 2;     // seconds a car indicates before it moves
  const MOVE = 2.4;     // seconds it takes to cross into the next lane
  const NOTICE = 1;     // it won't start moving if you'd be there sooner than this
  const PATIENCE = 1.6; // how long it keeps indicating while it waits for you
  const FAR = 5;        // further off than this nobody would see it, so it doesn't bother

  // Seconds until the player reaches a car, with a little to spare for speeding up
  const reach = (gap, closing) => (gap <= 0 ? 0 : closing <= 0.02 ? Infinity : gap / (closing * 1.15));
  const mayIndicate = (seconds) => seconds > SIGNAL + NOTICE && seconds < FAR;

  // After indicating: 'go', 'wait' or 'cancel'. The player is never cut off.
  function decide(waited, seconds, playerBeside) {
    if (waited < SIGNAL) return 'wait';
    if (seconds > NOTICE && !playerBeside) return 'go';
    return waited > SIGNAL + PATIENCE ? 'cancel' : 'wait';
  }

  // Position across the lane change, 0..1: leaves gently, arrives gently
  function ease(u) { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }

  // Indicators blink 100 times a minute, like real ones, starting lit
  const blink = (t) => (t * (100 / 60)) % 1 < 0.55;

  return { steer, angle, lean, reach, mayIndicate, decide, ease, blink, SIGNAL, MOVE, NOTICE, PATIENCE, FAR };
})();
