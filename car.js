/* =========================================================================
   SUNSET CHASE — car.js
   Every vehicle is a small 3D model (in metres) projected to 2D, so the body,
   wheels and lights stay consistent from any angle. Finished frames are
   cached as images: the game only ever draws pre-rendered pictures.

   Axes: x = right, y = up, z = forward (away from the camera).
   ========================================================================= */

const CarArt = (() => {
  const { clamp, lerp, rgb, mix, css, lit, canvas } = Util;

  const EYE_Y = 2.3;      // camera height above the road
  const EYE_D = 6.5;      // camera distance behind the rear bumper
  const PIVOT = 1.3;      // the point a car turns around, metres ahead of its rear bumper
  const MAX_YAW = 0.95;   // radians
  const MAX_VIEW = 0.8;
  const SKY = rgb('#ff9ec4');
  const SUN = rgb('#ffd9a0');

  // ---------------------------------------------------------------------
  // Vehicles.  body stations: [z, halfWidth, bottomY, topY]
  // cabin corners:            [halfWidth, y, z]
  // ---------------------------------------------------------------------
  const LOW_BODY = [
    [0, 0.93, 0.42, 0.83], [0.18, 0.98, 0.36, 0.88], [0.9, 1.01, 0.24, 0.9], [1.7, 0.98, 0.22, 0.86],
    [2.6, 0.93, 0.21, 0.8], [3.5, 0.96, 0.21, 0.74], [4.2, 0.88, 0.24, 0.5], [4.4, 0.8, 0.28, 0.42],
  ];

  const PLAYER_CARS = {
    testarossa: {
      label: 'Testarossa', color: '#ff2f8e', tail: 'slats', strakes: true, exhaust: 4, rim: 'star',
      body: LOW_BODY,
      cabin: { rb: [0.74, 0.88, 0.75], rr: [0.52, 1.13, 1.55], rf: [0.52, 1.13, 2.2], wf: [0.7, 0.8, 3.15] },
      stats: { top: 1, accel: 1, grip: 1, boost: 1 }, stars: 0, blurb: 'The all-rounder',
    },
    944: {
      label: '944', color: '#ffc531', tail: 'band', exhaust: 1, rim: 'dial', hatch: true,
      body: [
        [0, 0.8, 0.43, 0.84], [0.2, 0.88, 0.37, 0.92], [0.9, 0.93, 0.25, 0.94], [1.7, 0.88, 0.22, 0.88],
        [2.6, 0.87, 0.22, 0.84], [3.4, 0.89, 0.22, 0.76], [4.0, 0.82, 0.25, 0.58], [4.2, 0.74, 0.3, 0.46],
      ],
      cabin: { rb: [0.68, 0.93, 0.35], rr: [0.52, 1.24, 1.55], rf: [0.52, 1.25, 2.1], wf: [0.7, 0.86, 2.95] },
      stats: { top: 0.96, accel: 1.05, grip: 1.18, boost: 1 }, stars: 3, blurb: 'Grips like glue',
    },
    countach: {
      label: 'Countach', color: '#23d5e0', tail: 'quads', exhaust: 4, rim: 'hole', wing: true,
      body: [
        [0, 0.9, 0.43, 0.86], [0.2, 0.99, 0.37, 0.92], [0.9, 1.03, 0.24, 0.92], [1.7, 0.96, 0.22, 0.86],
        [2.6, 0.92, 0.2, 0.76], [3.3, 0.95, 0.2, 0.7], [4.0, 0.85, 0.22, 0.44], [4.15, 0.78, 0.26, 0.38],
      ],
      cabin: { rb: [0.7, 0.9, 0.85], rr: [0.44, 1.1, 1.6], rf: [0.44, 1.1, 2.0], wf: [0.7, 0.74, 3.2] },
      stats: { top: 1.07, accel: 1.02, grip: 0.92, boost: 1 }, stars: 8, blurb: 'Fast and tail-happy',
    },
    delorean: {
      label: 'DeLorean', color: '#b9c4d2', tail: 'grid', exhaust: 2, rim: 'star', louvers: true, steel: true,
      body: [
        [0, 0.9, 0.43, 0.88], [0.15, 0.93, 0.37, 0.92], [0.9, 0.95, 0.24, 0.92], [1.7, 0.94, 0.22, 0.87],
        [2.6, 0.93, 0.21, 0.82], [3.4, 0.95, 0.21, 0.74], [4.1, 0.87, 0.24, 0.54], [4.25, 0.83, 0.28, 0.46],
      ],
      cabin: { rb: [0.72, 0.91, 0.5], rr: [0.5, 1.15, 1.6], rf: [0.5, 1.15, 2.2], wf: [0.7, 0.82, 3.1] },
      stats: { top: 1.02, accel: 0.97, grip: 1, boost: 1.35 }, stars: 15, blurb: 'Boost lasts longer',
    },
  };

  const SEDAN_BODY = [
    [0, 0.84, 0.44, 0.92], [0.15, 0.89, 0.38, 0.97], [1.0, 0.9, 0.26, 0.98], [2.2, 0.9, 0.24, 0.95],
    [3.3, 0.9, 0.24, 0.9], [4.2, 0.86, 0.28, 0.78], [4.4, 0.8, 0.34, 0.66],
  ];
  const SEDAN_CABIN = { rb: [0.76, 0.98, 0.75], rr: [0.6, 1.4, 1.35], rf: [0.6, 1.4, 2.35], wf: [0.76, 0.95, 3.1] };
  const box = (len, w, y0, y1) => [[0, w, y0, y1], [0.05, w + 0.02, y0, y1], [len, w + 0.02, y0, y1]];

  const TRAFFIC_CARS = {
    sedan: { color: '#5a6bd8', tail: 'corner', exhaust: 1, rim: 'hole', body: SEDAN_BODY, cabin: SEDAN_CABIN },
    coupe: { color: '#e8764a', tail: 'band', exhaust: 2, rim: 'star', body: SEDAN_BODY, cabin: { rb: [0.74, 0.98, 0.3], rr: [0.56, 1.3, 1.5], rf: [0.56, 1.3, 2.2], wf: [0.74, 0.93, 3.1] } },
    taxi: { color: '#f2b632', tail: 'corner', exhaust: 1, rim: 'hole', body: SEDAN_BODY, cabin: SEDAN_CABIN, taxi: true },
    van: { color: '#3fae94', tail: 'tall', exhaust: 1, rim: 'hole', body: box(4.4, 0.93, 0.34, 1.95), boxy: 'van' },
    truck: { color: '#d9d2e6', tail: 'low', exhaust: 0, rim: 'hole', body: box(6.5, 1.08, 0.62, 2.95), boxy: 'truck', wheelR: 0.42 },
  };

  // ---------------------------------------------------------------------
  // Model renderer
  // ---------------------------------------------------------------------
  // Two separate things decide what you see of a car: where it points (yaw,
  // radians, positive to the right) and where it stands (view: how far to the
  // side per metre of distance). A car driving straight in the next lane has no
  // yaw: its tail stays square to you, while its flank runs to the horizon.
  // Gives metres on the picture, from the point where the wheels touch the road.
  const GROUND_K = EYE_D / (EYE_D + 0.6), GROUND = EYE_Y * GROUND_K;
  function rig(yaw, view) {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw), V = view * EYE_D;
    return (x, y, z) => {
      const dz = z - PIVOT;
      const k = EYE_D / (-x * sinY + dz * cosY + PIVOT + EYE_D);
      return [(x * cosY + dz * sinY + V) * k - V * GROUND_K, (EYE_Y - y) * k - GROUND];
    };
  }

  function drawModel(ctx, ppm, ox, oy, spec, opt) {
    const to = rig(opt.yaw, opt.view || 0);
    const P = (x, y, z) => { const p = to(x, y, z); return [ox + p[0] * ppm, oy + p[1] * ppm]; };
    const path = (pts) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
    };
    const fill = (pts, color) => { path(pts); ctx.fillStyle = color; ctx.fill(); };
    const area = (p) => {
      let a = 0;
      for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
      return a;
    };
    const line = (a, b, color, w) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    };
    // Rectangle on the rear face
    const rear = (x0, y0, x1, y1, color, z = -0.005) => fill([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], color);

    const base = rgb(opt.color || spec.color);
    const body = spec.body;
    const len = body[body.length - 1][0];
    const R = spec.wheelR || 0.32;
    const widthAt = (z) => {
      for (let i = 1; i < body.length; i++) if (z <= body[i][0]) return lerp(body[i - 1][1], body[i][1], (z - body[i - 1][0]) / (body[i][0] - body[i - 1][0]));
      return maxW;
    };
    const wz = [spec.boxy === 'truck' ? 1.2 : 0.82, len - 1.05];
    const maxW = Math.max(...body.map((s) => s[1]));
    const side = opt.yaw > Math.atan(opt.view || 0) ? 1 : -1; // which flank faces the camera

    // --- Contact shadow
    const g0 = P(0, 0, len * 0.42);
    ctx.save();
    ctx.translate(g0[0], g0[1]);
    ctx.scale(1, 0.24);
    const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, maxW * 1.35 * ppm);
    sh.addColorStop(0, 'rgba(4,0,14,0.8)');
    sh.addColorStop(0.65, 'rgba(4,0,14,0.55)');
    sh.addColorStop(1, 'rgba(4,0,14,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(0, 0, maxW * 1.35 * ppm, 0, 7); ctx.fill();
    ctx.restore();

    // --- Tyres: a wide tread band seen from behind. Rims are only drawn on
    // the flank, later, because you cannot see them from straight behind.
    const tyreW = spec.boxy ? 0.24 : 0.3;
    const ring = (x, z, r, steer = 0) => {
      const pts = [];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const dz = Math.cos(a) * r;
        pts.push(P(x + Math.sin(steer) * dz, Math.min(R + Math.sin(a) * r, R * 1.62), z + Math.cos(steer) * dz));
      }
      return pts;
    };
    const tyre = (s, z) => {
      const wo = widthAt(z) - 0.03;
      const xo = s * wo, xi = s * (wo - tyreW);
      fill([P(xi, 0.02, z - R * 0.55), P(xo, 0.02, z - R * 0.55), P(xo, 0.12, z - R * 0.85), P(xo, R, z - R), P(xo, R * 1.7, z - R * 0.7),
        P(xi, R * 1.7, z - R * 0.7), P(xi, R, z - R), P(xi, 0.12, z - R * 0.85)], '#0c0a12');
      // contact patch, slightly bulged
      fill([P(xi, 0, z - R * 0.2), P(xo, 0, z - R * 0.2), P(xo, 0.05, z - R * 0.7), P(xi, 0.05, z - R * 0.7)], '#0c0a12');
      // tread blocks rolling down the back of the tyre
      for (let i = 0; i < 6; i++) {
        const a = -1.25 + ((i + (opt.tread || 0) * 0.5) / 6) * 1.9;
        const y = R + Math.sin(a) * R;
        if (y < 0.05) continue;
        const zz = z - Math.cos(a) * R - 0.004;
        line(P(lerp(xi, xo, 0.1), y, zz), P(lerp(xi, xo, 0.9), y, zz), 'rgba(92,84,112,0.55)', Math.max(0.6, ppm * 0.012));
      }
      const cx = lerp(xi, xo, 0.5);
      line(P(cx, 0.06, z - R * 0.8), P(cx, R, z - R - 0.004), '#050308', Math.max(0.6, ppm * 0.02));
    };
    tyre(-1, wz[1]); tyre(1, wz[1]);
    tyre(-1, wz[0]); tyre(1, wz[0]);

    // --- Dark underbody between the wheels
    const s0 = body[0];
    fill([P(-s0[1] * 0.9, 0.2, 0.3), P(s0[1] * 0.9, 0.2, 0.3), P(s0[1] * 0.95, 0.5, 0.1), P(-s0[1] * 0.95, 0.5, 0.1)], '#07050d');

    // --- Lofted body shell
    const ringOf = (s) => {
      const [z, w, y0, y1] = s;
      const h = y1 - y0;
      const r = spec.boxy ? 0.02 : 0.1;
      return [
        [w * 0.95, y0, z], [w, y0 + h * 0.22, z], [w, y1 - h * 0.34, z], [w * (1 - r * 0.35), y1 - h * 0.12, z],
        [w * (1 - r), y1, z], [w * 0.5, y1 + (spec.boxy ? 0 : 0.015), z], [0, y1 + (spec.boxy ? 0 : 0.02), z],
      ];
    };
    // subdivide between stations so the shell looks curved
    const st = [];
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    if (spec.boxy) st.push(...body);
    else {
      for (let i = 0; i < body.length - 1; i++) {
        const a = body[Math.max(0, i - 1)], b = body[i], c = body[i + 1], d = body[Math.min(body.length - 1, i + 2)];
        for (let k = 0; k < 3; k++) {
          const t = k / 3;
          st.push([lerp(b[0], c[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t), cr(a[3], b[3], c[3], d[3], t)]);
        }
      }
      st.push(body[body.length - 1]);
    }
    const shade = (ny, z) => {
      // top surfaces mirror the bright sky, flanks and tail are in shade
      const up = Math.max(0, ny);
      const k = 0.5 + up * 0.5 + (z / len) * 0.12;
      return mix(lit(base, k), SKY, up * (spec.steel ? 0.3 : 0.2) * (0.6 + z / len));
    };
    for (let i = st.length - 2; i >= 0; i--) {
      const A = ringOf(st[i]), B = ringOf(st[i + 1]);
      for (const s of [-side, side]) {
        for (let j = 0; j < A.length - 1; j++) {
          const q = [P(s * A[j][0], A[j][1], A[j][2]), P(s * A[j + 1][0], A[j + 1][1], A[j + 1][2]),
            P(s * B[j + 1][0], B[j + 1][1], B[j + 1][2]), P(s * B[j][0], B[j][1], B[j][2])];
          if (area(q) * s < 0) continue; // facing away
          const dx = A[j][0] - A[j + 1][0], dy = A[j + 1][1] - A[j][1];
          const ny = dx / (Math.hypot(dx, dy) || 1);
          const c = css(shade(ny, A[j][2]));
          fill(q, c);
          ctx.strokeStyle = c; ctx.lineWidth = 0.7; ctx.stroke();
        }
      }
    }

    // --- Flank details: arches, wheels with visible rims, side strakes
    const fx = side * maxW;
    const flankVisible = area([P(fx, 0.3, 1), P(fx, 0.8, 1), P(fx, 0.8, 3), P(fx, 0.3, 3)]) * side > 0;
    if (flankVisible) {
      const x = side * (maxW + 0.004);
      if (spec.strakes) {
        for (let i = 0; i < 5; i++) {
          const y = 0.4 + i * 0.075;
          line(P(x * 0.985, y, 1.35), P(x * 0.96, y - 0.01, 2.7), 'rgba(20,0,20,0.6)', Math.max(0.7, ppm * 0.022));
        }
      }
      wz.forEach((z, i) => {
        const x = side * (widthAt(z) - 0.012);
        const steer = i === 1 ? (opt.steer || 0) * 0.12 : 0;
        fill(ring(x * 1.003, z, R, steer), '#14111c');
        fill(ring(x * 1.004, z, R * 0.66, steer), '#8d8aa0');
        fill(ring(x * 1.004, z, R * 0.56, steer), spec.rim === 'hole' ? '#5b586c' : '#33303f');
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + (opt.tread || 0) * 0.63;
          const c = P(x * 1.005, R, z), e = P(x * 1.005, R + Math.sin(a) * R * 0.58, z + Math.cos(a) * R * 0.58);
          line(c, e, spec.rim === 'dial' ? '#d8d5e4' : '#bdb9cc', Math.max(0.6, ppm * 0.03));
        }
      });
    }

    // --- Cabin
    const cab = spec.cabin;
    if (cab) {
      const c = (k, s) => P(s * cab[k][0], cab[k][1], cab[k][2]);
      const glass = (a, b) => {
        const g = ctx.createLinearGradient(0, a, 0, b);
        g.addColorStop(0, '#a2508f'); g.addColorStop(0.35, '#3d2156'); g.addColorStop(1, '#0d0818');
        return g;
      };
      // windscreen pillars + flank
      const flank = [c('rb', side), c('rr', side), c('rf', side), c('wf', side)];
      if (area(flank) * side > 0) {
        fill(flank, css(lit(base, 0.55)));
        const m = [0, 1].map((k) => flank[0][k] * 0.25 + flank[1][k] * 0.25 + flank[2][k] * 0.25 + flank[3][k] * 0.25);
        const inset = flank.map((p) => [lerp(p[0], m[0], 0.2), lerp(p[1], m[1], 0.24)]);
        fill(inset, glass(flank[1][1], flank[0][1]));
      }
      // rear screen, framed by body-coloured buttresses
      const rs = [c('rb', -1), c('rb', 1), c('rr', 1), c('rr', -1)];
      fill(rs, css(lit(base, 0.74)));
      const lp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      const m = spec.hatch ? 0.05 : 0.13;
      const gl = lp(rs[0], rs[3], 0.08), gr = lp(rs[1], rs[2], 0.08), tl = lp(rs[3], rs[0], 0.06), tr = lp(rs[2], rs[1], 0.06);
      const win = [lp(gl, gr, m), lp(gr, gl, m), lp(tr, tl, m), lp(tl, tr, m)];
      fill(win, glass(win[2][1], win[0][1]));
      // diagonal sky reflection in the glass
      ctx.save();
      path(win); ctx.clip();
      ctx.globalAlpha = 0.22;
      const w = win[1][0] - win[0][0];
      fill([[win[0][0] + w * 0.12, win[0][1]], [win[0][0] + w * 0.34, win[0][1]], [win[0][0] + w * 0.56, win[2][1]], [win[0][0] + w * 0.34, win[2][1]]], '#ffd0e8');
      ctx.restore();
      if (spec.louvers) {
        for (let i = 0; i < 6; i++) {
          const t = 0.1 + i * 0.16;
          line(lp(win[0], win[3], t), lp(win[1], win[2], t), css(lit(base, 0.62)), Math.max(1, ppm * 0.035));
        }
      }
      // roof
      const roof = [c('rr', -1), c('rr', 1), c('rf', 1), c('rf', -1)];
      fill(roof, css(mix(lit(base, 1.02), SKY, 0.35)));
      line(roof[3], roof[2], css(SUN, 0.95), Math.max(0.8, ppm * 0.018)); // sun catching the roof edge
      if (spec.taxi) {
        const a = P(-0.22, 1.41, 1.8), b = P(0.22, 1.58, 1.8);
        ctx.fillStyle = '#fff1b8'; ctx.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
      }
      // mirrors
      [-1, 1].forEach((s) => {
        const a = P(s * (cab.wf[0] + 0.12), cab.wf[1] + 0.1, cab.wf[2] - 0.55);
        ctx.fillStyle = css(lit(base, 0.6));
        ctx.beginPath(); ctx.ellipse(a[0], a[1], ppm * 0.07, ppm * 0.042, 0, 0, 7); ctx.fill();
      });
      // engine cover slats behind the cabin
      if (!spec.hatch && !spec.taxi && spec.stats) {
        for (let i = 0; i < 4; i++) {
          const z = 0.18 + i * 0.14;
          line(P(-0.5, 0.905, z), P(0.5, 0.905, z), css(lit(base, 0.42), 0.8), Math.max(0.6, ppm * 0.016));
        }
      }
    }

    // --- Rear face
    const rr = ringOf(body[0]);
    const face = [...rr.map((p) => P(-p[0], p[1], 0)), ...rr.slice().reverse().map((p) => P(p[0], p[1], 0))];
    const top = P(0, s0[3], 0)[1], bot = P(0, s0[2], 0)[1];
    const fg = ctx.createLinearGradient(0, top, 0, bot);
    fg.addColorStop(0, css(mix(lit(base, 0.98), SKY, 0.14)));
    fg.addColorStop(0.3, css(lit(base, 0.78)));
    fg.addColorStop(1, css(lit(base, 0.4)));
    fill(face, fg);
    // warm highlight on the tail's top edge: the sun is ahead of us
    line(P(-s0[1] * 0.86, s0[3], 0), P(s0[1] * 0.86, s0[3], 0), css(mix(base, [255, 255, 255], 0.6), 0.85), Math.max(0.8, ppm * 0.014));

    if (spec.boxy) {
      const [, w, y0, y1] = s0;
      line(P(0, y0 + 0.1, -0.01), P(0, y1 - 0.08, -0.01), 'rgba(0,0,0,0.45)', Math.max(0.7, ppm * 0.02));
      if (spec.boxy === 'van') {
        rear(-w * 0.86, y1 - 0.72, -0.05, y1 - 0.18, '#1c1030'); rear(0.05, y1 - 0.72, w * 0.86, y1 - 0.18, '#1c1030');
        rear(-w * 0.86, y1 - 0.34, -0.05, y1 - 0.18, 'rgba(255,140,190,0.35)'); rear(0.05, y1 - 0.34, w * 0.86, y1 - 0.18, 'rgba(255,140,190,0.35)');
      } else {
        // retro stripes and a sun on the cargo doors
        ['#ff3ea5', '#ff8c42', '#ffd166'].forEach((c, i) => rear(-w * 0.94, y0 + 0.45 + i * 0.13, w * 0.94, y0 + 0.55 + i * 0.13, c));
        const c = P(0, 1.95, -0.01);
        const g = ctx.createLinearGradient(0, c[1] - ppm * 0.5, 0, c[1] + ppm * 0.5);
        g.addColorStop(0, '#ffd166'); g.addColorStop(1, '#ff3ea5');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c[0], c[1], ppm * 0.48, 0, 7); ctx.fill();
        [0.05, 0.17, 0.29].forEach((d) => rear(-0.5, 1.95 - d - 0.045, 0.5, 1.95 - d, css(lit(base, 0.62))));
        rear(-w, y0 - 0.22, w, y0 - 0.08, '#1a1524');
        line(P(-w, y1, 0), P(w, y1, 0), css(SUN, 0.9), Math.max(0.8, ppm * 0.02));
      }
    } else {
      // black lower valance
      rear(-s0[1] * 0.93, s0[2] - 0.02, s0[1] * 0.93, s0[2] + 0.1, '#0d0a14');
    }

    drawLights(spec, s0, rear, P, ctx, ppm, opt);

    // exhausts
    const n = spec.exhaust;
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? -0.42 : n === 2 ? (i ? 0.42 : -0.42) : [-0.52, -0.38, 0.38, 0.52][i];
      const e = P(x, s0[2] + 0.01, -0.03);
      ctx.fillStyle = '#9a96ab'; ctx.beginPath(); ctx.arc(e[0], e[1], ppm * 0.05, 0, 7); ctx.fill();
      ctx.fillStyle = '#050308'; ctx.beginPath(); ctx.arc(e[0], e[1], ppm * 0.036, 0, 7); ctx.fill();
    }

    // number plate
    if (opt.plate) {
      const y0 = s0[2] + 0.02, y1 = y0 + 0.13;
      const a = P(-0.27, y1, -0.02), b = P(0.27, y1, -0.02), d = P(-0.27, y0, -0.02);
      ctx.save();
      ctx.transform((b[0] - a[0]) / 108, (b[1] - a[1]) / 108, (d[0] - a[0]) / 26, (d[1] - a[1]) / 26, a[0], a[1]);
      const dark = opt.plate.color === '#111111';
      ctx.fillStyle = opt.plate.color; ctx.fillRect(0, 0, 108, 26);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 106, 24);
      ctx.fillStyle = dark ? '#eeeeee' : '#1a1024';
      ctx.font = 'bold 19px "Courier New", monospace';
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText(opt.plate.text, 63, 14, 78);
      ctx.font = '15px sans-serif';
      ctx.fillText(opt.plate.icon, 13, 14);
      ctx.restore();
    }

    // rear wing
    if (spec.wing) {
      const dark = css(lit(base, 0.45)), lt = css(mix(lit(base, 1.05), SKY, 0.3));
      [-1, 1].forEach((s) => fill([P(s * 0.62, 0.9, 0.35), P(s * 0.54, 0.9, 0.35), P(s * 0.5, 1.2, 0.2), P(s * 0.58, 1.2, 0.2)], dark));
      fill([P(-0.98, 1.17, 0), P(0.98, 1.17, 0), P(0.94, 1.21, 0.42), P(-0.94, 1.21, 0.42)], lt);
      fill([P(-0.98, 1.12, 0), P(0.98, 1.12, 0), P(0.98, 1.175, 0), P(-0.98, 1.175, 0)], dark);
    }
  }

  function drawLights(spec, s0, rear, P, ctx, ppm, opt) {
    const red = '#c2183a', hot = '#ff5a6e';
    const w = s0[1], y1 = s0[3];
    const lamp = (x0, yA, x1, yB) => {
      rear(x0, yA, x1, yB, red);
      const ym = lerp(yA, yB, 0.45);
      rear(lerp(x0, x1, 0.08), ym, lerp(x0, x1, 0.92), lerp(yA, yB, 0.75), hot);
    };
    ctx.save();
    ctx.shadowColor = 'rgba(255,30,80,0.7)';
    ctx.shadowBlur = ppm * 0.1;
    switch (spec.tail) {
      case 'slats':
        rear(-w * 0.9, y1 - 0.24, w * 0.9, y1 - 0.06, '#0b0811');
        lamp(-w * 0.88, y1 - 0.225, -w * 0.32, y1 - 0.075); lamp(w * 0.32, y1 - 0.225, w * 0.88, y1 - 0.075);
        ctx.shadowBlur = 0;
        for (let i = 0; i < 4; i++) rear(-w * 0.9, y1 - 0.216 + i * 0.043, w * 0.9, y1 - 0.2 + i * 0.043, '#0b0811', -0.01);
        break;
      case 'quads':
        rear(-w * 0.88, y1 - 0.25, w * 0.88, y1 - 0.07, '#0b0811');
        [-1, 1].forEach((s) => { lamp(s * w * 0.84, y1 - 0.23, s * w * 0.62, y1 - 0.09); lamp(s * w * 0.58, y1 - 0.23, s * w * 0.4, y1 - 0.09); });
        break;
      case 'band':
        rear(-w * 0.9, y1 - 0.24, w * 0.9, y1 - 0.09, '#4a0a1e');
        lamp(-w * 0.9, y1 - 0.24, -w * 0.42, y1 - 0.09); lamp(w * 0.42, y1 - 0.24, w * 0.9, y1 - 0.09);
        break;
      case 'grid':
        rear(-w * 0.92, y1 - 0.26, w * 0.92, y1 - 0.07, '#17131f');
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
            const x = s * w * (0.88 - i * 0.155);
            lamp(x, y1 - 0.245 + j * 0.085, x - s * w * 0.13, y1 - 0.175 + j * 0.085);
          }
        });
        break;
      case 'tall':
        [-1, 1].forEach((s) => lamp(s * w * 0.97, 0.62, s * w * 0.84, 1.12));
        break;
      case 'low':
        [-1, 1].forEach((s) => lamp(s * w * 0.95, s0[2] - 0.2, s * w * 0.62, s0[2] - 0.09));
        break;
      default:
        [-1, 1].forEach((s) => lamp(s * w * 0.92, y1 - 0.27, s * w * 0.55, y1 - 0.1));
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Picture cache. All pictures share one budget, least recently used out first.
  // ---------------------------------------------------------------------
  const cache = new Map();
  let budget = 24e6; // pixels, 4 bytes each
  let cached = 0;
  // Close cars turn in fine steps. Far ones are too small for it to show.
  const SIZES = [20, 40, 80, 160, 320];
  const YAW_STEP = { 20: 0.16, 40: 0.09, 80: 0.05, 160: 0.032, 320: 0.028 };
  const VIEW_STEP = { 20: 0.3, 40: 0.16, 80: 0.1, 160: 0.07, 320: 0.07 };
  let paints = 0; // pictures painted since the last frame

  function trim() {
    for (const [k, old] of cache) {
      if (cached <= budget) break;
      cache.delete(k); cached -= old.img.width * old.img.height;
    }
  }
  function setBudget(pixels) { budget = pixels; trim(); }

  function paint(spec, size, o, yaw, view) {
    // Just wide enough for this angle, shadow included
    const to = rig(yaw, view), len = spec.body[spec.body.length - 1][0], tall = spec.boxy ? 3.6 : 2.15;
    const half = Math.max(...spec.body.map((s) => s[1]));
    const mid = to(0, 0, len * 0.42)[0];
    let x0 = mid - half * 1.35, x1 = mid + half * 1.35;
    [-half - 0.22, half + 0.22].forEach((x) => [0, spec.boxy ? 3 : 1.2].forEach((y) => [0, len].forEach((z) => { const p = to(x, y, z)[0]; x0 = Math.min(x0, p); x1 = Math.max(x1, p); })));
    const img = canvas((x1 - x0 + 0.1) * size, tall * size);
    const ox = (0.05 - x0) * size, oy = img.height - size * 0.3;
    drawModel(img.getContext('2d'), size, ox, oy, spec, { color: o.color, plate: o.plate, tread: o.tread, yaw, view, steer: clamp(yaw * 3, -1, 1) });
    return { img, ax: ox / img.width, ay: oy / img.height, mw: img.width / size };
  }

  // o.slot: an object belonging to this one car. It remembers the picture it
  // had, so a car never flickers between two angles, and can keep the old one
  // for a moment when several cars need a new picture in the same frame.
  function frame(spec, id, size, o) {
    const yaw = clamp(o.yaw || 0, -MAX_YAW, MAX_YAW), view = clamp(o.view || 0, -MAX_VIEW, MAX_VIEW);
    const ys = YAW_STEP[size], vs = VIEW_STEP[size], slot = o.slot;
    const base = id + '|' + (o.color || '') + '|' + (o.tread || 0) + '|' + (o.plate ? o.plate.text + o.plate.color + o.plate.icon : '');
    if (slot && slot.fr && slot.base === base && slot.size === size && Math.abs(yaw - slot.yaw) < ys * 0.7 && Math.abs(view - slot.view) < vs * 0.7) return slot.fr;
    const f = Math.round(yaw / ys), g = Math.round(view / vs), key = base + '|' + size + '|' + f + '|' + g;
    let fr = cache.get(key);
    if (fr) { cache.delete(key); cache.set(key, fr); } // now the most recent
    else {
      if (paints >= 2 && slot && slot.fr && slot.base === base) return slot.fr;
      paints++;
      fr = paint(spec, size, o, f * ys, g * vs);
      cache.set(key, fr); cached += fr.img.width * fr.img.height;
      trim();
    }
    if (slot) Object.assign(slot, { fr, base, size, yaw: f * ys, view: g * vs });
    return fr;
  }

  // Paint the common traffic pictures ahead of time, one per call.
  let queue = null;
  function warmStep(colors) {
    paints = 0;
    if (!queue) {
      queue = [];
      SIZES.slice(0, 3).forEach((size) => Object.entries(colors).forEach(([id, list]) => list.forEach((color) => {
        [-1, 0, 1].forEach((g) => queue.push([id, size, { color, view: g * VIEW_STEP[size] }]));
      })));
      queue.reverse();
    }
    const q = queue.pop();
    if (q) frame(TRAFFIC_CARS[q[0]], q[0], q[1], q[2]);
  }

  // ---------------------------------------------------------------------
  // Brake lights and indicators: drawn live over the frame, so a blinking
  // light never needs a new picture of the whole car.
  // ---------------------------------------------------------------------
  const LAMPS = { slats: [0.6, 0.15], quads: [0.62, 0.16], band: [0.66, 0.165], grid: [0.68, 0.165], corner: [0.73, 0.185], tall: [0.9, 0.96], low: [0.78, 0.145] };
  const glows = {};
  function glowImage(color) {
    if (glows[color]) return glows[color];
    const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, css(rgb(color), 0.95)); g.addColorStop(0.3, css(rgb(color), 0.45)); g.addColorStop(1, css(rgb(color), 0));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (glows[color] = c);
  }
  function drawLamps(ctx, spec, x, y, pxM, o) {
    const s0 = spec.body[0], [u, down] = LAMPS[spec.tail];
    const ly = spec.tail === 'low' ? s0[2] - down : s0[3] - down;
    const to = rig(clamp(o.yaw || 0, -MAX_YAW, MAX_YAW), clamp(o.view || 0, -MAX_VIEW, MAX_VIEW)), was = ctx.globalAlpha;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    [-1, 1].forEach((sd) => {
      const amber = o.signal === sd;
      const a = amber ? 1 : o.brake ? 0.9 : (o.glow || 0);
      if (a < 0.03) return;
      const p = to(sd * s0[1] * u, ly, 0);
      const px = x + p[0] * pxM, py = y + p[1] * pxM;
      const r = Math.max(amber ? 11 : 4, pxM * (amber ? 0.95 : 0.6));
      ctx.globalAlpha = Math.max(was, amber ? 0.9 : o.glow || 0) * a;
      ctx.drawImage(glowImage(amber ? '#ffa41f' : '#ff2440'), px - r, py - r, r * 2, r * 2);
      if (amber) { ctx.fillStyle = '#ffd98a'; const b = Math.max(2, pxM * 0.15); ctx.fillRect(px - b, py - b * 0.6, b * 2, b * 1.2); }
    });
    ctx.restore();
  }

  // Draws a vehicle with its wheels at (x, y); pxM = on-screen pixels per metre.
  // o: { yaw, view, roll (body lean, positive to the right), slot, color, plate, tread, dpr, brake,
  //      signal -1/1, glow 0..1 (lights seen through haze) }
  function draw(ctx, spec, id, x, y, pxM, o) {
    // Render at one of a few fixed sizes, then scale: sharp up close, cheap far away.
    const want = pxM * (o.dpr || 1) * 0.9;
    const size = SIZES.find((s) => s >= want) || 320;
    const fr = frame(spec, id, size, o);
    const w = fr.mw * pxM, h = w * (fr.img.height / fr.img.width);
    if (o.roll) { // a slant from the road up: the body leans, the wheels stay put
      ctx.save(); ctx.translate(x, y); ctx.transform(1, 0, -o.roll, 1, 0, 0);
      ctx.drawImage(fr.img, -w * fr.ax, -h * fr.ay, w, h);
      ctx.restore();
    } else ctx.drawImage(fr.img, x - w * fr.ax, y - h * fr.ay, w, h);
    if (o.brake || o.signal || o.glow) drawLamps(ctx, spec, x, y, pxM, o);
  }

  return { PLAYER_CARS, TRAFFIC_CARS, draw, warmStep, setBudget, get pixels() { return cached; } };
})();
