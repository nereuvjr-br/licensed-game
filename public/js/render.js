import { LEVELS, W, H } from './levels.js';
import { UNIT, DX, DY, BONUS, READY_TICKS, DYING_TICKS } from './engine.js';

export const THEMES = [
  { floor: '#17382f', tile: '#1b4137', edge: '#0c221c', wall: '#7fb069', shine: '#b4d99a' },
  { floor: '#1d2f5c', tile: '#22376b', edge: '#101c3b', wall: '#e8e1cf', shine: '#ffffff' },
  { floor: '#33303a', tile: '#3b3843', edge: '#1b191f', wall: '#e0a63a', shine: '#f8d88a' },
  { floor: '#4a1d2b', tile: '#552333', edge: '#290d16', wall: '#e8745c', shine: '#ffb59f' },
  { floor: '#123d44', tile: '#174850', edge: '#08242a', wall: '#f0c75e', shine: '#fff0b8' },
  { floor: '#2b1a4a', tile: '#342057', edge: '#170c2b', wall: '#ff8a3d', shine: '#ffc79a' },
  { floor: '#0e3f5c', tile: '#134a6b', edge: '#062536', wall: '#f2dcae', shine: '#fffaf0' },
  { floor: '#2b2f33', tile: '#33383d', edge: '#16191b', wall: '#8fb8c9', shine: '#d6ecf5' },
  { floor: '#3a2015', tile: '#45281b', edge: '#1f0f08', wall: '#c9925e', shine: '#f0c89a' },
  { floor: '#35194d', tile: '#3f2059', edge: '#1c0b2b', wall: '#f1a9c4', shine: '#ffe0ec' },
];
const ANTS = ['#e8432e', '#f59ac0', '#35c2b2', '#f7b32b', '#b57bff', '#9be15d'];
export const T = 32; // unidades de desenho por quadrado

export const lic = new Image();
lic.src = new URL('../assets/lic.webp', import.meta.url).href;

// Reduz a arte para o tamanho do labirinto e põe um contorno creme, para ler bem no fundo escuro.
function paintLic(scale) {
  const h = Math.round(T * 1.75 * scale);
  const w = Math.round((h * lic.naturalWidth) / lic.naturalHeight);
  const pad = Math.ceil(2 * scale);
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = w + pad * 2;
    cv.height = h + pad * 2;
    const c = cv.getContext('2d');
    c.imageSmoothingQuality = 'high';
    return [cv, c];
  };
  const [shape, s] = make();
  s.drawImage(lic, pad, pad, w, h);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#fff3d6';
  s.fillRect(0, 0, shape.width, shape.height);
  const [out, c] = make();
  for (let i = 0; i < 16; i++) {
    c.drawImage(shape, Math.cos((i * Math.PI) / 8) * pad * 0.85, Math.sin((i * Math.PI) / 8) * pad * 0.85);
  }
  c.drawImage(lic, pad, pad, w, h);
  return out;
}

export function circle(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}

export function drawDot(c, x, y, s = 1) {
  circle(c, x, y + 1.2 * s, 5.4 * s, '#5e2c0a');
  circle(c, x, y, 5.2 * s, '#c97a2b');
  c.fillStyle = '#c97a2b';
  c.beginPath();
  c.moveTo(x - 4 * s, y - 2.5 * s);
  c.quadraticCurveTo(x - 1 * s, y - 4 * s, x + 1.5 * s, y - 8 * s);
  c.quadraticCurveTo(x + 4 * s, y - 5 * s, x + 4 * s, y - 2 * s);
  c.fill();
  circle(c, x - 1.6 * s, y - 1.4 * s, 1.6 * s, '#f6cd8b');
}

export function drawJar(c, x, y, s = 1) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = '#4a2008';
  c.beginPath(); c.roundRect(-11, -8, 22, 21, 6); c.fill();
  c.fillStyle = '#b5651d';
  c.beginPath(); c.roundRect(-9.5, -7, 19, 18.5, 5); c.fill();
  c.fillStyle = '#fff3d6';
  c.fillRect(-9.5, -1, 19, 7.5);
  c.fillStyle = '#c93623';
  c.fillRect(-9.5, 1.6, 19, 2.4);
  c.beginPath(); c.roundRect(-10.5, -13, 21, 6.5, 2.5); c.fill();
  c.fillStyle = 'rgb(255 255 255 / .55)';
  c.fillRect(-7.5, -12, 9, 1.6);
  c.restore();
}

export function drawCheese(c, x, y, s = 1) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = '#fff8e6';
  c.beginPath(); c.moveTo(-12, 0); c.lineTo(9, -9); c.lineTo(12, 0); c.closePath(); c.fill();
  c.fillStyle = '#f3dfa9';
  c.beginPath(); c.roundRect(-12, 0, 24, 10, 2); c.fill();
  circle(c, -5, 5, 2, '#d9bd78');
  circle(c, 4, 6, 1.6, '#d9bd78');
  circle(c, 8, 3, 1.2, '#d9bd78');
  c.restore();
}

export function drawAnt(c, x, y, a, tick, fright) {
  const flash = fright < 120 && (tick >> 3) & 1;
  const color = a.scared ? (flash ? '#ffffff' : '#8fb4ff') : ANTS[a.id];
  c.save();
  c.translate(x, y);
  c.rotate([0, -Math.PI / 2, Math.PI, Math.PI / 2][a.dir]);
  if (a.state !== 'eaten') {
    const w = a.moving ? Math.sin(tick * 0.5) * 2.5 : 0;
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.beginPath();
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const k = w * (i ? 1 : -1) * side;
        c.moveTo(side * 3, 1 + i * 3);
        c.lineTo(side * 9, i * 5 + k);
        c.lineTo(side * 12, 2 + i * 7 + k);
      }
      c.moveTo(side * 2, -11);
      c.quadraticCurveTo(side * 3, -16, side * 7, -16 + w * 0.4);
    }
    c.stroke();
    c.fillStyle = color;
    c.beginPath(); c.ellipse(0, 9.5, 6.8, 7.5, 0, 0, 7); c.fill();
    c.fillStyle = 'rgb(0 0 0 / .18)';
    c.fillRect(-6, 9, 12, 2);
    circle(c, 0, 0, 4.6, color);
    circle(c, 0, -7.5, 6.6, color);
  }
  for (const side of [-1, 1]) {
    circle(c, side * 3.4, -9, 2.9, '#fff');
    circle(c, side * 3.4, -10, 1.5, '#1b0d07');
  }
  c.restore();
}

export function paintWalls(rows, th, scale) {
  const cv = document.createElement('canvas');
  cv.width = W * T * scale;
  cv.height = H * T * scale;
  const c = cv.getContext('2d');
  c.scale(scale, scale);
  c.fillStyle = th.floor;
  c.fillRect(0, 0, W * T, H * T);
  c.fillStyle = th.tile;
  for (let y = 0; y < H; y++) for (let x = y % 2; x < W; x += 2) c.fillRect(x * T, y * T, T, T);

  c.strokeStyle = th.floor;
  c.lineWidth = T;
  c.strokeRect(0, 0, W * T, H * T);

  const wall = (x, y) => rows[y]?.[x] === '#';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const pass = (color, width, dx, dy, fill) => {
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = width;
    c.beginPath();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!wall(x, y)) continue;
      const px = (x + 0.5) * T + dx, py = (y + 0.5) * T + dy;
      if (fill) { c.moveTo(px, py); c.lineTo(px, py); }
      // O brilho (fill = false) segue só a borda de cima e a da esquerda.
      const inner = (ax, ay, bx, by) => !fill && wall(ax, ay) && wall(bx, by);
      if (wall(x + 1, y) && !inner(x, y - 1, x + 1, y - 1)) { c.moveTo(px, py); c.lineTo(px + T, py); }
      if (wall(x, y + 1) && !inner(x - 1, y, x - 1, y + 1)) { c.moveTo(px, py); c.lineTo(px, py + T); }
      if (fill && wall(x + 1, y) && wall(x, y + 1) && wall(x + 1, y + 1)) c.fillRect(px, py, T, T);
    }
    c.stroke();
  };
  pass(th.edge, 23, 0, 3, true);
  pass(th.wall, 19, 0, 0, true);
  pass(th.shine, 3, 0, -5, false);
  return cv;
}

function paintMaze(level, scale) {
  const cv = paintWalls(LEVELS[level].rows, THEMES[level], scale);
  const c = cv.getContext('2d');
  c.fillStyle = '#b5651d';
  c.beginPath(); c.roundRect(9 * T - 4, 9.4 * T, T + 8, 7, 3); c.fill();
  return cv;
}

export function drawText(c, str, x, y, size, color) {
  const font = (n) => `${n}px Chango, "Arial Black", sans-serif`;
  c.font = font(size);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  // Nunca passa da largura do tabuleiro.
  const max = W * T * 0.94;
  const wide = c.measureText(str).width + size / 3.5;
  if (wide > max) { size *= max / wide; c.font = font(size); }
  c.lineWidth = size / 3.5;
  c.strokeStyle = '#2a1106';
  c.strokeText(str, x, y);
  c.fillStyle = color;
  c.fillText(str, x, y);
}

export function drawDefeat(c, g) {
  const mid = (W / 2) * T;
  const grow = g.phase === 'over' ? 1 : Math.min(1, (DYING_TICKS - g.timer) / 14);
  drawText(c, 'PERDEU,', mid, 8.6 * T, 88 * grow, '#ff5a3c');
  drawText(c, 'CANALHA!!!', mid, 11.8 * T, 74 * grow, '#ff5a3c');
}

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  let maze = null, mazeKey = '', scale = 1;
  let sprite = null, spriteScale = 0, facing = 1;
  let pops = [];

  function fit() {
    const w = canvas.clientWidth;
    scale = Math.max(0.5, (w * Math.min(devicePixelRatio || 1, 2)) / (W * T));
    const pw = Math.round(W * T * scale), ph = Math.round(H * T * scale);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  }
  new ResizeObserver(fit).observe(canvas);

  const pos = (e) => [
    (e.x + 0.5 + (DX[e.dir] * e.prog) / UNIT) * T,
    (e.y + 0.5 + (DY[e.dir] * e.prog) / UNIT) * T,
  ];
  // Desenha dos dois lados quando alguém atravessa o túnel.
  const wrapped = (x, y, fn) => {
    fn(x, y);
    if (x < T) fn(x + W * T, y);
    if (x > (W - 1) * T) fn(x - W * T, y);
  };

  const text = (...args) => drawText(c, ...args);

  function drawLic(x, y, g) {
    const dying = g.phase === 'dying' ? 1 - g.timer / DYING_TICKS : 0;
    const run = g.p.moving && g.phase === 'play' ? g.tick * 0.35 : 0;
    // A arte original corre para a esquerda.
    if (g.p.dir === 1) facing = 1;
    if (g.p.dir === 3) facing = -1;
    if (spriteScale !== scale && lic.complete && lic.naturalWidth) { sprite = paintLic(scale); spriteScale = scale; }
    c.save();
    c.translate(x, y - Math.abs(Math.sin(run)) * 3);
    c.rotate(dying * Math.PI * 3 + Math.sin(run) * 0.09);
    c.scale((facing * (1 - dying)) / scale, (1 - dying) / scale);
    if (sprite) c.drawImage(sprite, -sprite.width / 2, -sprite.height * 0.54);
    else circle(c, 0, 0, T * 0.6 * scale, '#f2b98a');
    c.restore();
  }

  return {
    reset() { fit(); pops = []; },
    pop(x, y, n) { pops.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, n, life: 50 }); },
    draw(g) {
      const key = `${g.level}:${scale}`;
      if (key !== mazeKey) { maze = paintMaze(g.level, scale); mazeKey = key; }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(maze, 0, 0);
      c.setTransform(scale, 0, 0, scale, 0, 0);

      const pulse = 1 + Math.sin(g.tick * 0.1) * 0.08;
      for (let i = 0; i < g.dots.length; i++) {
        if (!g.dots[i]) continue;
        const x = ((i % W) + 0.5) * T, y = (Math.floor(i / W) + 0.5) * T;
        if (g.dots[i] === 2) drawJar(c, x, y, pulse); else drawDot(c, x, y);
      }
      if (g.bonus > 0) drawCheese(c, (BONUS.x + 0.5) * T, (BONUS.y + 0.5) * T, pulse);

      if (g.phase !== 'dying' && g.phase !== 'clear' && g.phase !== 'win') {
        for (const a of g.ants) wrapped(...pos(a), (x, y) => drawAnt(c, x, y, a, g.tick, g.fright));
      }
      if (g.phase !== 'over') wrapped(...pos(g.p), (x, y) => drawLic(x, y, g));

      pops = pops.filter((p) => p.life-- > 0);
      for (const p of pops) text(String(p.n), p.x, p.y - (50 - p.life) * 0.5, 15, '#fff3d6');

      const mid = (W / 2) * T;
      if (g.phase === 'ready') {
        if (g.timer > READY_TICKS / 4) text(LEVELS[g.level].name, mid, 7.5 * T, 27, '#fff3d6');
        text(g.timer > READY_TICKS / 4 ? 'Segura o pote!' : 'Vai!', mid, 12.5 * T, 24, '#f7b32b');
      } else if (g.phase === 'dying' || g.phase === 'over') {
        drawDefeat(c, g);
      } else if (g.phase === 'clear') text('Raspou o pote!', mid, 12.5 * T, 34, '#f7b32b');
    },
  };
}
