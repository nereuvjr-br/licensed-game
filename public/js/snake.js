// Cobrinha do Lic: motor determinístico, com a mesma interface do labirinto (engine.js).
import { DX, DY, DYING_TICKS } from './engine.js';
import { W, H } from './levels.js';

const READY = 90;
const CLEAR = 120;
const GRACE = 6; // ticks extras para desviar antes de bater
const BONUS_TICKS = 420;
const BONUS_EVERY = 5;

function grid(draw) {
  const cells = Array.from({ length: H }, () => new Array(W).fill('.'));
  const h = (y, x0, x1) => { for (let x = x0; x <= x1; x++) cells[y][x] = '#'; };
  const v = (x, y0, y1) => { for (let y = y0; y <= y1; y++) cells[y][x] = '#'; };
  draw(h, v);
  return cells.map((r) => r.join(''));
}
const border = (h, v) => { h(0, 0, W - 1); h(H - 1, 0, W - 1); v(0, 0, H - 1); v(W - 1, 0, H - 1); };
const CENTER = { x: 9, y: 10 };

// `every` = ticks por passo (menor = mais rápido).
export const V1 = {
  lives: 1, grow: 1, goal: Infinity, perLevel: 6, bonus: false,
  levels: [12, 11, 10, 9, 8, 7, 6, 6, 5].map((every) => ({ name: 'Visor', every, start: CENTER, rows: grid(border) })),
};
export const V2 = {
  lives: 3, grow: 2, goal: 15, perLevel: 0, bonus: true,
  levels: [
    { name: 'Quintal', every: 10, start: CENTER, rows: grid(() => {}) },
    { name: 'Cercado', every: 9, start: CENTER, rows: grid((h, v) => {
      for (const y of [0, H - 1]) { h(y, 0, 6); h(y, 12, W - 1); }
      for (const x of [0, W - 1]) { v(x, 0, 7); v(x, 13, H - 1); }
    }) },
    { name: 'Corredor', every: 8, start: CENTER, rows: grid((h) => { h(6, 4, 14); h(14, 4, 14); }) },
    { name: 'Moinho', every: 8, start: CENTER, rows: grid((h, v) => { v(6, 2, 8); h(7, 9, 16); v(12, 12, 18); h(13, 2, 9); }) },
    { name: 'Trilhos', every: 7, start: CENTER, rows: grid((h, v) => {
      for (const x of [4, 14]) { v(x, 2, 8); v(x, 12, 18); }
      v(9, 0, 6); v(9, 14, H - 1);
    }) },
    { name: 'Apartamento', every: 7, start: { x: 6, y: 5 }, rows: grid((h, v) => {
      h(10, 0, 2); h(10, 6, 12); h(10, 16, W - 1);
      v(9, 0, 3); v(9, 7, 13); v(9, 17, H - 1);
    }) },
  ],
};

const isWall = (cfg, g, i) => cfg.levels[g.level].rows[Math.floor(i / W)][i % W] === '#';
export const ahead = (i, d) => ((Math.floor(i / W) + DY[d] + H) % H) * W + (((i % W) + DX[d] + W) % W);

function random(g) {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

function freeCell(cfg, g) {
  const free = [];
  for (let i = 0; i < W * H; i++) {
    if (!isWall(cfg, g, i) && i !== g.food && i !== g.bonus && !g.body.includes(i)) free.push(i);
  }
  return free.length ? free[random(g) % free.length] : -1;
}

function spawn(cfg, g) {
  const { start } = cfg.levels[g.level];
  const head = start.y * W + start.x;
  g.body = [head, head - 1, head - 2, head - 3];
  g.tail = -1;
  g.dir = 3;
  g.queue = [];
  g.grow = 0;
  g.grace = false;
  g.food = g.bonus = -1;
  g.bonusTimer = 0;
  g.food = freeCell(cfg, g);
  g.wait = g.every = cfg.levels[g.level].every;
  g.phase = 'ready';
  g.timer = READY;
}

const accepts = (g, d) => {
  const last = g.queue.length ? g.queue[g.queue.length - 1] : g.dir;
  return g.queue.length < 2 && d !== last && d !== ((last + 2) & 3);
};

function makeEngine(cfg) {
  const point = (g, t, cell, n) => {
    g.score += n;
    g.events.push({ t, x: cell % W, y: Math.floor(cell / W), n });
  };

  function move(g) {
    if (g.queue.length) g.dir = g.queue.shift();
    const next = ahead(g.body[0], g.dir);
    // A ponta do rabo sai do lugar neste mesmo passo, a não ser que esteja crescendo.
    const hit = g.body.indexOf(next);
    if (isWall(cfg, g, next) || (hit >= 0 && (g.grow > 0 || hit < g.body.length - 1))) {
      if (!g.grace) { g.grace = true; g.wait = GRACE; return; }
      g.phase = 'dying';
      g.timer = DYING_TICKS;
      g.events.push({ t: 'die' });
      return;
    }
    g.grace = false;
    if (g.grow > 0) { g.grow--; g.tail = -1; } else g.tail = g.body.pop();
    g.body.unshift(next);

    if (next === g.bonus) {
      point(g, 'bonus', next, (g.level + 1) * (10 + 5 * Math.ceil(g.bonusTimer / 60)));
      g.bonus = -1;
    }
    if (next === g.food) {
      point(g, 'dot', next, 10 * (g.level + 1));
      g.eaten++;
      g.grow += cfg.grow;
      g.food = -1;
      if (g.eaten >= cfg.goal) {
        g.score += 100 * (g.level + 1);
        g.phase = 'clear';
        g.timer = CLEAR;
        g.events.push({ t: 'clear' });
        return;
      }
      if (cfg.perLevel) g.level = Math.min(cfg.levels.length - 1, Math.floor(g.eaten / cfg.perLevel));
      g.food = freeCell(cfg, g);
      if (g.food < 0) { g.phase = 'win'; g.events.push({ t: 'win' }); return; }
      if (cfg.bonus && g.eaten % BONUS_EVERY === 0) {
        g.bonus = freeCell(cfg, g);
        g.bonusTimer = BONUS_TICKS;
      }
    }
    g.wait = g.every = cfg.levels[g.level].every;
  }

  const isOver = (g) => g.phase === 'over' || g.phase === 'win';

  return {
    config: cfg,
    isOver,
    accepts,
    setDir(g, d) { if (accepts(g, d)) g.queue.push(d); },
    createGame(seed) {
      const g = { tick: 0, rng: seed | 0, score: 0, lives: cfg.lives, level: 0, eaten: 0, events: [] };
      spawn(cfg, g);
      return g;
    },
    step(g) {
      if (isOver(g)) return;
      g.tick++;
      g.events.length = 0;
      if (g.phase === 'play') {
        if (g.bonus >= 0 && --g.bonusTimer === 0) g.bonus = -1;
        // Quem está para bater e já virou não precisa esperar a tolerância acabar.
        if (--g.wait <= 0 || (g.grace && g.queue.length)) move(g);
        return;
      }
      if (--g.timer > 0) return;
      if (g.phase === 'ready') g.phase = 'play';
      else if (g.phase === 'dying') {
        if (--g.lives > 0) spawn(cfg, g);
        else { g.phase = 'over'; g.events.push({ t: 'over' }); }
      } else if (g.level + 1 < cfg.levels.length) {
        g.level++;
        g.eaten = 0;
        spawn(cfg, g);
      } else {
        g.score += g.lives * 1000;
        g.phase = 'win';
        g.events.push({ t: 'win' });
      }
    },
  };
}

export const snake1 = makeEngine(V1);
export const snake2 = makeEngine(V2);
