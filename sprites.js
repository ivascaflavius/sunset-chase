/* =========================================================================
   SUNSET CHASE — sprites.js
   Roadside scenery. Each object is painted once into an image, given a warm
   rim of light (the sun is always ahead) and a haze-coloured copy that is
   blended in with distance.
   Sizes are in world units: about 195 units = 1 metre.
   ========================================================================= */

const Sprites = (() => {
  const { canvas, rng, lerp } = Util;

  // --- Painters: (ctx, W, H, rand). Origin is the bottom centre, y goes up as negative.
  function palm(c, W, H, r) {
    const lean = (r() - 0.5) * W * 0.3;
    const topX = lean, topY = -H * 0.74;
    const bend = lean * 0.1 - W * 0.05;
    const pt = (t) => {
      const u = 1 - t;
      return [2 * u * t * bend + t * t * topX, 2 * u * t * topY * 0.55 + t * t * topY];
    };
    for (let i = 0; i < 26; i++) {
      const a = pt(i / 26), b = pt((i + 1) / 26);
      c.strokeStyle = i % 2 ? '#3a2232' : '#2a1628';
      c.lineWidth = lerp(W * 0.055, W * 0.028, i / 26);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    const n = 13;
    for (let k = 0; k < n; k++) {
      const a = -Math.PI * 1.12 + (k / (n - 1)) * Math.PI * 1.24 + (r() - 0.5) * 0.16;
      const L = W * (0.4 + r() * 0.1);
      const ex = topX + Math.cos(a) * L, ey = topY + Math.sin(a) * L * 0.62 + L * 0.42;
      const mx = topX + Math.cos(a) * L * 0.55, my = topY + Math.sin(a) * L * 0.85 - L * 0.12;
      const col = k % 3 === 0 ? '#1d5a50' : k % 3 === 1 ? '#143f40' : '#0f3036';
      c.strokeStyle = col;
      for (let i = 1; i <= 26; i++) {
        const t = i / 26, u = 1 - t;
        const x = u * u * topX + 2 * u * t * mx + t * t * ex;
        const y = u * u * topY + 2 * u * t * my + t * t * ey;
        const len = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)) * W * 0.12;
        c.lineWidth = W * 0.009;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * len * 0.45, y + len * 0.72);
        c.lineTo(x, y);
        c.lineTo(x + Math.cos(a) * len * 0.75 - Math.sin(a) * len * 0.2, y + len * 0.15);
        c.stroke();
      }
      c.lineWidth = W * 0.011;
      c.beginPath(); c.moveTo(topX, topY); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
    }
    c.fillStyle = '#2a1420';
    [[-1, 1], [1, 1.2], [0, 1.7]].forEach(([x, y]) => { c.beginPath(); c.arc(topX + x * W * 0.025, topY + y * W * 0.02, W * 0.022, 0, 7); c.fill(); });
  }

  function limb(c, pts, w, col) {
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
  }
  function cactus(c, W, H, r) {
    const w = W * 0.2, a = H * (0.38 + r() * 0.1), b = H * (0.5 + r() * 0.1);
    const draw = (width, col, dx) => {
      limb(c, [[dx, 0], [dx, -H + w * 0.6]], width, col);
      limb(c, [[dx, -a], [-W * 0.32 + dx, -a], [-W * 0.32 + dx, -a - H * 0.27]], width * 0.72, col);
      limb(c, [[dx, -b], [W * 0.31 + dx, -b], [W * 0.31 + dx, -b - H * 0.21]], width * 0.72, col);
    };
    draw(w, '#17473f', 0); draw(w * 0.55, '#226052', 0); draw(w * 0.1, '#123a35', -w * 0.12); draw(w * 0.08, '#123a35', w * 0.14);
  }
  function blob(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, r * 0.82, 0, 0, 7); c.fill(); }
  function tree(c, W, H, r) {
    limb(c, [[0, 0], [W * 0.02, -H * 0.4], [-W * 0.03, -H * 0.6]], W * 0.075, '#2c1a28');
    limb(c, [[W * 0.01, -H * 0.36], [W * 0.17, -H * 0.55]], W * 0.035, '#2c1a28');
    [['#123634', 1], ['#1a4a41', 0.8], ['#26614c', 0.52]].forEach(([col, k], layer) => {
      for (let i = 0; i < 26; i++) {
        const a = r() * 7, d = Math.sqrt(r());
        blob(c, Math.cos(a) * d * W * 0.33, -H * (0.67 + layer * 0.03) + Math.sin(a) * d * H * 0.19, W * (0.08 + r() * 0.07) * k, col);
      }
    });
  }
  function pine(c, W, H, r) {
    c.fillStyle = '#26161f'; c.fillRect(-W * 0.04, -H * 0.14, W * 0.08, H * 0.14);
    const tiers = 8;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y = -H * (0.09 + t * 0.78), half = W * 0.46 * (1 - t * 0.86), up = H * 0.2;
      c.fillStyle = i % 2 ? '#164539' : '#103630';
      c.beginPath(); c.moveTo(0, y - up);
      for (let k = 0; k <= 8; k++) {
        const x = half - (k / 8) * half * 2;
        c.lineTo(x, y + (k % 2 ? -H * 0.022 : H * 0.012 + r() * H * 0.01));
      }
      c.closePath(); c.fill();
    }
  }
  function bush(c, W, H, r, dry) {
    const cols = dry ? ['#5a3a34', '#77503c', '#94683f'] : ['#123a35', '#1b4d40', '#286149'];
    cols.forEach((col, l) => {
      for (let i = 0; i < 12; i++) blob(c, (r() - 0.5) * W * 0.72, -H * (0.22 + r() * 0.4 + l * 0.05), W * (0.15 - l * 0.035), col);
    });
  }
  function rock(c, W, H, r) {
    const p = [[-0.48, 0], [-0.4, -0.45 - r() * 0.2], [-0.12, -0.82 - r() * 0.14], [0.2, -0.7 - r() * 0.2], [0.42, -0.34], [0.49, 0]].map(([x, y]) => [x * W, y * H]);
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill(); };
    poly(p, '#43324e');
    const m = [W * 0.02, -H * 0.4];
    poly([p[1], p[2], m], '#6d5070'); poly([p[2], p[3], m], '#87607c'); poly([p[3], p[4], m], '#5a4262'); poly([p[0], p[1], m], '#523c5a');
  }
  function mesa(c, W, H, r) {
    const layers = ['#5b2a45', '#74344b', '#8d4250', '#a75654', '#c06f58'];
    const jag = Array.from({ length: 24 }, () => r());
    layers.forEach((col, i) => {
      const y0 = -H * (i * 0.19), y1 = -H * ((i + 1) * 0.19 + 0.03);
      const h0 = W * (0.5 - i * 0.05), h1 = W * (0.47 - i * 0.05);
      c.fillStyle = col; c.beginPath(); c.moveTo(-h0, y0); c.lineTo(-h1, y1);
      for (let k = 0; k <= 12; k++) c.lineTo(-h1 + (k / 12) * h1 * 2, y1 - jag[(k + i * 5) % 24] * H * 0.018);
      c.lineTo(h0, y0); c.closePath(); c.fill();
    });
    c.fillStyle = 'rgba(40,12,50,0.35)';
    for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * W * 0.6; c.fillRect(x, -H * 0.94, W * 0.012, H * (0.3 + r() * 0.5)); }
  }
  const NEON = ['#ff3ea5', '#2de2e6', '#ffd166', '#b07bff', '#ff8c42'];
  function glow(c, col, blur, fn) { c.save(); c.shadowColor = col; c.shadowBlur = blur; fn(); fn(); c.restore(); }
  function tower(c, W, H, r) {
    const g = c.createLinearGradient(-W / 2, 0, W / 2, 0);
    g.addColorStop(0, '#1b1038'); g.addColorStop(0.7, '#291650'); g.addColorStop(1, '#130a29');
    const h = H * (0.72 + r() * 0.2), w = W * 0.8;
    c.fillStyle = g; c.fillRect(-w / 2, -h, w, h);
    c.fillRect(-w * 0.3, -h - H * 0.05, w * 0.6, H * 0.05);
    limb(c, [[0, -h - H * 0.05], [0, -H * 0.99]], W * 0.014, '#3a2166');
    const cols = 7, rows = Math.round(h / W * 9);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const v = r();
      if (v > 0.55) continue;
      c.fillStyle = v < 0.08 ? '#7ff3ff' : v < 0.34 ? '#ffcf86' : 'rgba(255,170,120,0.35)';
      c.fillRect(-w / 2 + w * (0.07 + i * 0.128), -h + h * (0.03 + (j / rows) * 0.95), w * 0.075, (h / rows) * 0.52);
    }
    const col = NEON[Math.floor(r() * NEON.length)];
    glow(c, col, W * 0.08, () => { c.fillStyle = col; c.fillRect(-w / 2 - W * 0.01, -h, W * 0.025, h * (0.5 + r() * 0.01)); c.fillRect(-w / 2, -h, w, W * 0.02); });
  }
  function lamp(c, W, H) {
    // arm points right; mirrored for the other side of the road
    limb(c, [[-W * 0.38, 0], [-W * 0.38, -H * 0.86], [-W * 0.3, -H * 0.94], [W * 0.2, -H * 0.965]], W * 0.045, '#2b1d3e');
    glow(c, '#ffca7a', W * 0.22, () => { c.fillStyle = '#fff0c9'; c.beginPath(); c.ellipse(W * 0.24, -H * 0.955, W * 0.12, H * 0.009, 0, 0, 7); c.fill(); });
  }
  function post(c, W, H) {
    c.fillStyle = '#e8dcec'; c.fillRect(-W * 0.22, -H, W * 0.44, H);
    c.fillStyle = '#2a1733'; c.fillRect(-W * 0.22, -H * 0.9, W * 0.44, H * 0.34);
    glow(c, '#ff7a3a', W * 0.4, () => { c.fillStyle = '#ffb26b'; c.fillRect(-W * 0.12, -H * 0.84, W * 0.24, H * 0.2); });
  }
  function chevron(c, W, H) {
    c.fillStyle = '#2b1d3e'; c.fillRect(-W * 0.34, -H * 0.5, W * 0.06, H * 0.5); c.fillRect(W * 0.28, -H * 0.5, W * 0.06, H * 0.5);
    c.fillStyle = '#170b22'; c.fillRect(-W / 2, -H, W, H * 0.62);
    glow(c, '#ffb347', W * 0.05, () => {
      c.fillStyle = '#ffc65c';
      [-0.3, 0.04].forEach((x) => { // points right
        c.beginPath();
        c.moveTo(W * x, -H * 0.94); c.lineTo(W * (x + 0.12), -H * 0.94); c.lineTo(W * (x + 0.28), -H * 0.69);
        c.lineTo(W * (x + 0.12), -H * 0.44); c.lineTo(W * x, -H * 0.44); c.lineTo(W * (x + 0.16), -H * 0.69); c.closePath(); c.fill();
      });
    });
  }
  const ADS = [['NEON', 'COLA'], ['MIAMI', 'NIGHTS'], ['TURBO', 'FM 84'], ['ARCADE', 'OPEN 24H'], ['SUNSET', 'MOTEL'], ['HOTEL', 'PARADISO']];
  function billboard(c, W, H, r) {
    c.fillStyle = '#221533'; c.fillRect(-W * 0.32, -H * 0.5, W * 0.045, H * 0.5); c.fillRect(W * 0.27, -H * 0.5, W * 0.045, H * 0.5);
    const g = c.createLinearGradient(0, -H, 0, -H * 0.42);
    g.addColorStop(0, '#2a0f4d'); g.addColorStop(1, '#5a1650');
    c.fillStyle = g; c.fillRect(-W * 0.48, -H * 0.97, W * 0.96, H * 0.56);
    const ad = ADS[Math.floor(r() * ADS.length)], a = NEON[Math.floor(r() * 5)], b = NEON[Math.floor(r() * 5)];
    c.textAlign = 'center'; c.textBaseline = 'middle';
    glow(c, a, W * 0.03, () => {
      c.strokeStyle = a; c.lineWidth = W * 0.012; c.strokeRect(-W * 0.45, -H * 0.93, W * 0.9, H * 0.48);
      c.fillStyle = '#fff'; c.font = `italic 900 ${W * 0.17}px "Arial Black", Impact, sans-serif`; c.fillText(ad[0], 0, -H * 0.78, W * 0.8);
    });
    glow(c, b, W * 0.03, () => { c.fillStyle = b; c.font = `italic 900 ${W * 0.12}px "Arial Black", Impact, sans-serif`; c.fillText(ad[1], 0, -H * 0.58, W * 0.8); });
  }
  function diner(c, W, H) {
    c.fillStyle = '#2a1238'; c.fillRect(-W * 0.46, -H * 0.42, W * 0.92, H * 0.42);
    c.fillStyle = '#ffd9a0'; for (let i = 0; i < 6; i++) c.fillRect(-W * 0.42 + i * W * 0.143, -H * 0.3, W * 0.12, H * 0.15);
    c.fillStyle = '#4b1e55'; c.fillRect(-W * 0.5, -H * 0.5, W, H * 0.09);
    ['#ff3ea5', '#2de2e6'].forEach((k, i) => glow(c, k, W * 0.03, () => { c.fillStyle = k; c.fillRect(-W * 0.5, -H * (0.5 - i * 0.08), W, H * 0.014); }));
    limb(c, [[W * 0.2, -H * 0.5], [W * 0.2, -H * 0.7]], W * 0.015, '#2b1d3e');
    glow(c, '#ff3ea5', W * 0.04, () => { c.fillStyle = '#ffe0f0'; c.font = `italic 900 ${W * 0.16}px "Arial Black", Impact, sans-serif`; c.textAlign = 'center'; c.fillText('DINER', W * 0.1, -H * 0.72); });
  }
  function windmill(c, W, H) {
    c.fillStyle = '#4a2a44'; c.beginPath(); c.moveTo(-W * 0.13, 0); c.lineTo(-W * 0.08, -H * 0.58); c.lineTo(W * 0.08, -H * 0.58); c.lineTo(W * 0.13, 0); c.fill();
    c.fillStyle = '#6d3650'; c.beginPath(); c.moveTo(-W * 0.1, -H * 0.57); c.lineTo(0, -H * 0.68); c.lineTo(W * 0.1, -H * 0.57); c.fill();
    c.fillStyle = '#ffd08a'; c.fillRect(-W * 0.025, -H * 0.42, W * 0.05, H * 0.05); c.fillRect(-W * 0.03, -H * 0.1, W * 0.06, H * 0.1);
    for (let i = 0; i < 4; i++) {
      c.save(); c.translate(0, -H * 0.6); c.rotate(i * Math.PI / 2 + 0.5);
      c.fillStyle = '#d9b6c6'; c.fillRect(-W * 0.006, 0, W * 0.012, H * 0.38);
      c.fillStyle = 'rgba(240,200,210,0.75)'; c.fillRect(W * 0.006, H * 0.07, W * 0.075, H * 0.3); c.restore();
    }
  }
  function lighthouse(c, W, H) {
    for (let i = 0; i < 6; i++) {
      const a = W * (0.24 - i * 0.02), b = W * (0.22 - i * 0.02);
      c.fillStyle = i % 2 ? '#c93a5f' : '#ead9e4';
      c.beginPath(); c.moveTo(-a, -H * i * 0.13); c.lineTo(-b, -H * (i + 1) * 0.13); c.lineTo(b, -H * (i + 1) * 0.13); c.lineTo(a, -H * i * 0.13); c.fill();
    }
    c.fillStyle = '#2b1d3e'; c.fillRect(-W * 0.16, -H * 0.8, W * 0.32, H * 0.02);
    glow(c, '#ffe28a', W * 0.35, () => { c.fillStyle = '#fff3c4'; c.fillRect(-W * 0.08, -H * 0.88, W * 0.16, H * 0.08); });
    c.fillStyle = '#7a2748'; c.beginPath(); c.moveTo(-W * 0.12, -H * 0.88); c.lineTo(0, -H * 0.97); c.lineTo(W * 0.12, -H * 0.88); c.fill();
  }
  function ferris(c, W, H) {
    const cy = -H * 0.54, R = W * 0.44;
    limb(c, [[-W * 0.22, 0], [0, cy], [W * 0.22, 0]], W * 0.022, '#3a2166');
    c.strokeStyle = '#4c2c80'; c.lineWidth = W * 0.007;
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; c.beginPath(); c.moveTo(0, cy); c.lineTo(Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke(); }
    ['#ff3ea5', '#2de2e6'].forEach((k, i) => glow(c, k, W * 0.035, () => { c.strokeStyle = k; c.lineWidth = W * 0.01; c.beginPath(); c.arc(0, cy, R * (1 - i * 0.14), 0, 7); c.stroke(); }));
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; const k = NEON[i % 5]; glow(c, k, W * 0.03, () => { c.fillStyle = k; c.beginPath(); c.arc(Math.cos(a) * R, cy + Math.sin(a) * R, W * 0.022, 0, 7); c.fill(); }); }
  }

  // w/h in world units, px = painted height, n = variants
  const DEFS = {
    palm: { w: 1700, h: 2000, px: 620, n: 3, draw: palm, rim: '#ff9d6b' },
    cactus: { w: 620, h: 900, px: 340, n: 3, draw: cactus, rim: '#ffb070' },
    tree: { w: 1300, h: 1500, px: 480, n: 3, draw: tree, rim: '#ffab72' },
    pine: { w: 900, h: 1800, px: 480, n: 2, draw: pine, rim: '#ff9d7a' },
    bush: { w: 560, h: 330, px: 150, n: 3, draw: bush, rim: '#ffa070' },
    drybush: { w: 480, h: 290, px: 140, n: 2, draw: (c, W, H, r) => bush(c, W, H, r, true), rim: '#ffc890' },
    rock: { w: 560, h: 360, px: 170, n: 3, draw: rock, rim: '#ffb98a' },
    mesa: { w: 6500, h: 3000, px: 420, n: 2, draw: mesa, rim: '#ffc78a' },
    tower: { w: 1500, h: 4200, px: 700, n: 4, draw: tower, rim: '#b86bff' },
    lamp: { w: 900, h: 1500, px: 420, n: 1, draw: lamp },
    post: { w: 45, h: 200, px: 90, n: 1, draw: post },
    chevron: { w: 620, h: 520, px: 210, n: 1, draw: chevron },
    billboard: { w: 1700, h: 1500, px: 420, n: 6, draw: billboard },
    diner: { w: 3000, h: 1500, px: 420, n: 1, draw: diner },
    windmill: { w: 2200, h: 2600, px: 520, n: 1, draw: windmill, rim: '#ffbf8a' },
    lighthouse: { w: 1300, h: 3200, px: 600, n: 1, draw: lighthouse, rim: '#ffd0a0' },
    ferris: { w: 3600, h: 3800, px: 640, n: 1, draw: ferris },
  };

  const cache = new Map();

  function tint(src, color) {
    const t = canvas(src.width, src.height), c = t.getContext('2d');
    c.drawImage(src, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color; c.fillRect(0, 0, t.width, t.height);
    return t;
  }
  function half(src) {
    const t = canvas(src.width / 4, src.height / 4), c = t.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, t.width, t.height);
    return t;
  }

  function get(type, variant, haze) {
    const key = type + variant + haze; // keep() relies on the haze coming last
    let s = cache.get(key);
    if (s) return s;
    const d = DEFS[type];
    const H = d.px, W = (H * d.w) / d.h, pad = Math.ceil(H * 0.05);
    const img = canvas(W + pad * 2, H + pad);
    const c = img.getContext('2d');
    c.translate(W / 2 + pad, H + pad);
    c.lineCap = 'round';
    d.draw(c, W, H, rng(variant * 7919 + type.length * 131 + type.charCodeAt(0)));
    if (d.rim) {
      const e = Math.max(1.5, H * 0.007);
      const edge = tint(img, d.rim), ec = edge.getContext('2d');
      ec.globalCompositeOperation = 'destination-out';
      ec.drawImage(img, 0, e);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = 0.75;
      c.drawImage(edge, 0, 0);
    }
    const hz = tint(img, haze);
    s = { img, hz, img2: half(img), hz2: half(hz), mist: [], wu: d.w * (1 + (pad * 2) / W), hu: d.h * (1 + pad / H) };
    cache.set(key, s);
    return s;
  }

  // Most scenery is small and far away. Its haze is mixed in beforehand, in
  // twelve steps, so each piece is one picture to draw instead of two.
  function misty(s, step) {
    if (step <= 0) return s.img2;
    if (step >= 12) return s.hz2;
    if (!s.mist[step]) {
      const t = canvas(s.img2.width, s.img2.height), c = t.getContext('2d');
      c.drawImage(s.img2, 0, 0); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = step / 12; c.drawImage(s.hz2, 0, 0);
      s.mist[step] = t;
    }
    return s.mist[step];
  }

  // Draw at ground point (x, y); k = pixels per world unit; hazeAmt 0..1
  function draw(ctx, type, variant, x, y, k, haze, hazeAmt, flip, alpha = 1) {
    const s = get(type, variant, haze);
    const w = s.wu * k, h = s.hu * k;
    if (h < 1.6) return;
    const small = h < s.img2.height * 0.9;
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.globalAlpha = alpha;
    if (small) ctx.drawImage(misty(s, Math.round(hazeAmt * 12)), -w / 2, -h, w, h);
    else {
      ctx.drawImage(s.img, -w / 2, -h, w, h);
      if (hazeAmt > 0.03) { ctx.globalAlpha = alpha * hazeAmt; ctx.drawImage(s.hz, -w / 2, -h, w, h); }
    }
    ctx.restore();
  }

  // Paint a zone's scenery ahead of time so it never stutters mid-drive.
  function warm(types, haze) { types.forEach((t) => { for (let i = 0; i < DEFS[t].n; i++) get(t, i, haze); }); }

  // Forget the pictures of every zone but these.
  function keep(hazes) { for (const key of cache.keys()) if (!hazes.some((h) => key.endsWith(h))) cache.delete(key); }

  return { DEFS, draw, warm, keep };
})();
