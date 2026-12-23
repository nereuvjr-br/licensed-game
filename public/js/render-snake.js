import { W, H } from './levels.js';
import { DX, DY } from './engine.js';
import { V2 } from './snake.js';
import { T, THEMES, drawDot, drawJar, drawText, drawDefeat, paintWalls } from './render.js';

export const LCD = { page: '#2a3216', back: '#b3c46a', soft: '#9fb15a', mid: '#66763a', skin: '#dbe8a4', ink: '#252d12' };
export const SNAKE_THEMES = [0, 5, 7, 3, 8, 6].map((i) => THEMES[i]);

export const face = new Image();
face.src = new URL('../assets/lic-rosto.webp', import.meta.url).href;
const ready = () => face.complete && face.naturalWidth > 0;

const cx = (i) => (i % W) * T;
const cy = (i) => Math.floor(i / W) * T;
// Direção de a para b, considerando que as bordas se encontram.
function dirTo(a, b) {
  const norm = (n, size) => (n > 1 ? n - size : n < -1 ? n + size : n);
  return [norm((b % W) - (a % W), W), norm(Math.floor(b / W) - Math.floor(a / W), H)];
}

export function setup(canvas) {
  const c = canvas.getContext('2d');
  const view = { c, scale: 1 };
  const fit = () => {
    if (!canvas.clientWidth) return;
    view.scale = Math.max(0.5, (canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)) / (W * T));
    const pw = Math.round(W * T * view.scale), ph = Math.round(H * T * view.scale);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  };
  new ResizeObserver(fit).observe(canvas);
  view.fit = fit;
  return view;
}

export function popper(c, color) {
  let pops = [];
  return {
    reset() { pops = []; },
    pop(x, y, n) { pops.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, n, life: 45 }); },
    draw() {
      pops = pops.filter((p) => p.life-- > 0);
      for (const p of pops) drawText(c, String(p.n), p.x, p.y - 36 - (45 - p.life) * 0.5, 17, color);
    },
  };
}

export function banner(c, g, title, y = 6 * T, y2 = 14.5 * T) {
  const mid = (W / 2) * T;
  if (g.phase === 'ready') {
    drawText(c, title, mid, y, 34, '#fff3d6');
    drawText(c, g.timer > 25 ? 'Segura o pote!' : 'Vai!', mid, y2, 26, '#f7b32b');
  } else if (g.phase === 'clear') drawText(c, 'Raspou o pote!', mid, 10 * T, 44, '#f7b32b');
  else if (g.phase === 'dying' || g.phase === 'over') drawDefeat(c, g);
}

// ---------- Cobrinha 1: visor de celular antigo, em quatro tons ----------
const P = 4; // lado de um "pixel" do visor
const DOT = ['...#...', '..##...', '..###..', '.#####.', '.#.###.', '.#####.', '..###..'];

function pixels(c, pattern, x, y, size, color) {
  c.fillStyle = color;
  pattern.forEach((row, j) => [...row].forEach((v, i) => { if (v === '#') c.fillRect(x + i * size, y + j * size, size, size); }));
}

export function drawPixelDot(c, x, y) {
  c.fillStyle = LCD.back;
  c.beginPath(); c.roundRect(x - 16, y - 16, 32, 32, 5); c.fill();
  pixels(c, DOT, x - 12, y - 13, 3.5, LCD.ink);
}

function pixelFace() {
  const w = 26, h = 32;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(face, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h);
  const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  const tones = [LCD.ink, LCD.mid, LCD.skin].map(rgb);
  // Só a cabeça: a elipse tira os cantos de baixo, onde aparece o moletom.
  const inside = (x, y) => ((x - (w - 1) / 2) / (w / 2)) ** 2 + ((y - (h - 1) / 2) / (h / 2)) ** 2 <= 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const [r, g, b, a] = img.data.subarray(i, i + 4);
    const lum = r * 0.3 + g * 0.59 + b * 0.11;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    const tone = edge || a < 110 || lum < 82 ? tones[0] : lum < 128 ? tones[1] : tones[2];
    img.data.set([...tone, inside(x, y) ? 255 : 0], i);
  }
  c.putImageData(img, 0, 0);
  return cv;
}

export function createLcdRenderer(canvas) {
  const view = setup(canvas);
  const { c } = view;
  const pops = popper(c, '#fff3d6');
  let sprite = null;

  return {
    reset() { view.fit(); pops.reset(); },
    pop: pops.pop,
    draw(g) {
      c.setTransform(view.scale, 0, 0, view.scale, 0, 0);
      c.fillStyle = LCD.back;
      c.fillRect(0, 0, W * T, H * T);
      c.fillStyle = LCD.soft;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) c.fillRect(x * T + 14, y * T + 14, P, P);
      c.strokeStyle = LCD.ink;
      c.lineWidth = P * 2;
      c.strokeRect(T - P * 2, T - P * 2, (W - 2) * T + P * 4, (H - 2) * T + P * 4);
      c.lineWidth = P;
      c.strokeRect(T - P * 4.5, T - P * 4.5, (W - 2) * T + P * 9, (H - 2) * T + P * 9);

      if (g.food >= 0) pixels(c, DOT, cx(g.food) + 2, cy(g.food) + 1, P, LCD.ink);

      const blink = g.phase === 'dying' && (g.timer >> 3) & 1;
      if (!blink) {
        c.fillStyle = LCD.ink;
        g.body.forEach((cell, i) => {
          c.fillRect(cx(cell) + 2, cy(cell) + 2, T - 4, T - 4);
          if (i) {
            const [dx, dy] = dirTo(cell, g.body[i - 1]);
            c.fillRect(cx(cell) + 6 + dx * 16, cy(cell) + 6 + dy * 16, T - 12, T - 12);
          }
        });
        c.fillStyle = LCD.mid;
        for (const cell of g.body) c.fillRect(cx(cell) + 12, cy(cell) + 12, 8, 8);
        if (!sprite && ready()) sprite = pixelFace();
        if (sprite) {
          const head = g.body[0], w = sprite.width * 2.25, h = sprite.height * 2.25;
          c.imageSmoothingEnabled = false;
          c.save();
          c.translate(cx(head) + T / 2, cy(head) + T / 2);
          if (g.dir === 3) c.scale(-1, 1);
          c.drawImage(sprite, -w / 2, -h / 2 - 4, w, h);
          c.restore();
          c.imageSmoothingEnabled = true;
        }
      }
      pops.draw();
      banner(c, g, 'Cobrinha do Lic');
    },
  };
}

// ---------- Cobrinha 2: colorida; o corpo é o moletom do Lic ----------
function paintFace(scale) {
  const h = Math.round(T * 1.95 * scale);
  const w = Math.round((h * face.naturalWidth) / face.naturalHeight);
  const pad = Math.ceil(2 * scale);
  const cv = document.createElement('canvas');
  cv.width = w + pad * 2;
  cv.height = h + pad * 2;
  const c = cv.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.save();
  c.beginPath();
  c.ellipse(pad + w * 0.5, pad + h * 0.47, w * 0.5, h * 0.5, 0, 0, 7);
  c.clip();
  c.drawImage(face, pad, pad, w, h);
  c.restore();
  // Contorno creme, desenhado por baixo a partir da própria silhueta.
  const shape = document.createElement('canvas');
  shape.width = cv.width; shape.height = cv.height;
  const s = shape.getContext('2d');
  s.drawImage(cv, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#fff3d6';
  s.fillRect(0, 0, shape.width, shape.height);
  c.globalCompositeOperation = 'destination-over';
  for (let i = 0; i < 16; i++) c.drawImage(shape, Math.cos((i * Math.PI) / 8) * pad * 0.85, Math.sin((i * Math.PI) / 8) * pad * 0.85);
  return cv;
}

export function createColorRenderer(canvas) {
  const view = setup(canvas);
  const { c } = view;
  const pops = popper(c, '#fff3d6');
  let walls = null, wallKey = '', sprite = null, spriteScale = 0, facing = 1, bite = 0;

  const wrapped = (x, y, fn) => {
    const xs = [x], ys = [y];
    if (x < T) xs.push(x + W * T);
    if (x > (W - 1) * T) xs.push(x - W * T);
    if (y < T) ys.push(y + H * T);
    if (y > (H - 1) * T) ys.push(y - H * T);
    for (const a of xs) for (const b of ys) fn(a, b);
  };

  function drawBody(g, f) {
    const segs = [];
    const add = (from, to, k0, k1) => {
      const [dx, dy] = dirTo(from, to);
      const line = (ox, oy) => segs.push([ox + dx * T * k0, oy + dy * T * k0, ox + dx * T * k1, oy + dy * T * k1]);
      const x = cx(from) + T / 2, y = cy(from) + T / 2;
      line(x, y);
      // Atravessando a borda: repete o trecho do outro lado.
      const bx = cx(to) + T / 2 - dx * T, by = cy(to) + T / 2 - dy * T;
      if (bx !== x || by !== y) line(bx, by);
    };
    const b = g.body;
    for (let i = 1; i < b.length; i++) add(b[i], b[i - 1], 0, i === 1 ? f : 1);
    if (g.tail >= 0) add(g.tail, b[b.length - 1], f, 1);

    const pass = (color, width, dash) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.setLineDash(dash ?? []);
      c.beginPath();
      for (const [x0, y0, x1, y1] of segs) { c.moveTo(x0, y0); c.lineTo(x1, y1); }
      c.stroke();
      c.setLineDash([]);
    };
    c.lineCap = c.lineJoin = 'round';
    pass('#fff3d6', 29);
    pass('#5a1628', 25);
    pass('#8f2a45', 20);
    c.lineCap = 'butt';
    pass('#f0b63a', 3, [5, 3]);

    // O rabo é o tênis vermelho.
    const last = b[b.length - 1];
    const [dx, dy] = g.tail >= 0 ? dirTo(g.tail, last) : dirTo(last, b[b.length - 2]);
    const from = g.tail >= 0 ? g.tail : last;
    const k = g.tail >= 0 ? f : 0;
    wrapped(cx(from) + T / 2 + dx * T * k, cy(from) + T / 2 + dy * T * k, (x, y) => {
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(dy, dx));
      c.fillStyle = '#fff3d6';
      c.beginPath(); c.ellipse(-5, 0, 13, 11, 0, 0, 7); c.fill();
      c.fillStyle = '#d3322b';
      c.beginPath(); c.ellipse(-2, 0, 10, 9, 0, 0, 7); c.fill();
      c.fillStyle = '#fff3d6';
      c.fillRect(-3, -4, 2, 8);
      c.fillRect(1, -4, 2, 8);
      c.restore();
    });
  }

  return {
    reset() { view.fit(); pops.reset(); bite = 0; },
    pop(x, y, n) { pops.pop(x, y, n); bite = 14; },
    draw(g) {
      const key = `${g.level}:${view.scale}`;
      if (key !== wallKey) { walls = paintWalls(V2.levels[g.level].rows, SNAKE_THEMES[g.level], view.scale); wallKey = key; }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(walls, 0, 0);
      c.setTransform(view.scale, 0, 0, view.scale, 0, 0);
      // Borda tracejada: dá para atravessar.
      c.strokeStyle = SNAKE_THEMES[g.level].wall;
      c.lineWidth = 3;
      c.setLineDash([T / 2, T / 2]);
      c.strokeRect(1.5, 1.5, W * T - 3, H * T - 3);
      c.setLineDash([]);

      const pulse = 1 + Math.sin(g.tick * 0.1) * 0.08;
      if (g.food >= 0) drawDot(c, cx(g.food) + T / 2, cy(g.food) + T / 2 + 2, 1.9 * pulse);
      if (g.bonus >= 0 && (g.bonusTimer > 120 || (g.bonusTimer >> 3) & 1)) {
        const x = cx(g.bonus) + T / 2, y = cy(g.bonus) + T / 2;
        drawJar(c, x, y, 1.15 * pulse);
        c.strokeStyle = '#f7b32b';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + (g.bonusTimer / 420) * Math.PI * 2);
        c.stroke();
      }

      const f = g.phase === 'ready' || g.grace ? 1 : Math.min(1, Math.max(0, 1 - g.wait / g.every));
      drawBody(g, f);

      if (spriteScale !== view.scale && ready()) { sprite = paintFace(view.scale); spriteScale = view.scale; }
      if (g.dir === 1) facing = 1;
      if (g.dir === 3) facing = -1;
      if (bite > 0) bite--;
      const [dx, dy] = dirTo(g.body[1], g.body[0]);
      const hx = cx(g.body[1]) + T / 2 + dx * T * f, hy = cy(g.body[1]) + T / 2 + dy * T * f;
      const size = (1 + Math.sin((bite / 14) * Math.PI) * 0.22) / view.scale;
      const shake = g.phase === 'dying' ? Math.sin(g.timer * 0.9) * 0.25 : 0;
      if (sprite) {
        wrapped(hx, hy, (x, y) => {
          c.save();
          c.translate(x, y);
          c.rotate(shake);
          c.scale(facing * size, size);
          c.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
          c.restore();
        });
      }
      pops.draw();
      banner(c, g, V2.levels[g.level].name);
    },
  };
}
