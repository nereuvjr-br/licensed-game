// Motores dos jogos de ação do Lic. Determinísticos: só + - * /, comparações e Math.sqrt,
// que dão o mesmo resultado em qualquer navegador e no servidor. Nada de Math.sin/random/hypot.
import { DYING_TICKS } from './engine.js';

export const BW = 608; // tamanho do tabuleiro, nas mesmas unidades do desenho
export const BH = 672;
const READY = 90;
const CLEAR = 110;

// Comandos: 0 ação, 1 esquerda, 3 direita, 4 soltar, 10+ ir até uma posição (dedo ou mouse).
export const RELEASE = 4;
export const TARGET = 10;
export const TARGET_STEP = 8;
const MAX_TARGET = TARGET + BW / TARGET_STEP - 1;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);

function rnd(g, n) {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
}

const emit = (g, t) => g.events.push({ t });
function score(g, t, x, y, n) {
  g.score += n;
  g.events.push({ t, x: x / 32 - 0.5, y: y / 32 - 0.5, n });
}
function die(g) {
  g.phase = 'dying';
  g.timer = DYING_TICKS;
  emit(g, 'die');
}
function clear(g) {
  g.phase = 'clear';
  g.timer = CLEAR;
  emit(g, 'clear');
}

function makeEngine({ lives = 1, levels = Infinity, controls, init, start, play }) {
  const isOver = (g) => g.phase === 'over' || g.phase === 'win';
  const begin = (g, fresh) => {
    start(g, fresh);
    g.phase = 'ready';
    g.timer = READY;
  };
  return {
    levels,
    isOver,
    maxInput: controls.max,
    accepts: controls.accepts,
    setDir(g, c) { if (controls.accepts(g, c)) controls.input(g, c); },
    createGame(seed) {
      const g = { tick: 0, rng: seed | 0, score: 0, lives, level: 0, events: [] };
      controls.init(g);
      init?.(g);
      begin(g, true);
      return g;
    },
    step(g) {
      if (isOver(g)) return;
      g.tick++;
      g.events.length = 0;
      if (g.phase === 'play') { play(g); return; }
      if (--g.timer > 0) return;
      if (g.phase === 'ready') g.phase = 'play';
      else if (g.phase === 'dying') {
        if (--g.lives > 0) begin(g, false);
        else { g.phase = 'over'; emit(g, 'over'); }
      } else if (g.level + 1 < levels) {
        g.level++;
        begin(g, true);
      } else {
        g.score += g.lives * 1000;
        g.phase = 'win';
        emit(g, 'win');
      }
    },
  };
}

// Andar para os lados: segurando uma tecla ou indo até onde está o dedo.
const MOVE = {
  max: MAX_TARGET,
  init(g) { g.m = { x: BW / 2, v: 0, target: -1 }; },
  accepts({ m }, c) {
    if (c === 1) return m.v !== -1;
    if (c === 3) return m.v !== 1;
    if (c === RELEASE) return m.v !== 0 || m.target >= 0;
    return c >= TARGET && c <= MAX_TARGET && m.target !== (c - TARGET) * TARGET_STEP + 4;
  },
  input({ m }, c) {
    m.v = c === 1 ? -1 : c === 3 ? 1 : 0;
    m.target = c >= TARGET ? (c - TARGET) * TARGET_STEP + 4 : -1;
  },
};
function slide({ m }, speed, margin) {
  if (m.target >= 0) m.x += clamp(m.target - m.x, -speed, speed);
  else m.x += m.v * speed;
  m.x = clamp(m.x, margin, BW - margin);
}

// ---------- Chuva de Doce ----------
export const GROUND = BH - 46;
export const chuva = makeEngine({
  lives: 3,
  controls: MOVE,
  init(g) { g.caught = 0; },
  start(g) {
    g.items = [];
    g.next = 1;
    g.combo = 0;
  },
  play(g) {
    slide(g, 7.5, 34);
    if (--g.next <= 0) {
      g.next = Math.max(15, 42 - 3 * g.level) + rnd(g, 10);
      const roll = rnd(g, 100);
      const ants = Math.min(48, 22 + 3 * g.level);
      const k = roll < ants ? 'ant' : roll < ants + 7 ? 'jar' : roll < ants + 10 ? 'cheese' : 'dot';
      g.items.push({
        k, x: 30 + rnd(g, BW - 60), y: -24, s: rnd(g, 2) ? 1 : -1,
        vx: k === 'ant' && g.level >= 3 ? (rnd(g, 21) - 10) / 10 : 0,
        vy: 2.8 + 0.42 * g.level + rnd(g, 10) / 10,
      });
    }
    for (let i = g.items.length - 1; i >= 0; i--) {
      const it = g.items[i];
      it.x += it.vx;
      it.y += it.vy;
      if (it.x < 20 || it.x > BW - 20) it.vx = -it.vx;
      const dx = abs(it.x - g.m.x);
      if (it.k === 'ant') {
        if (dx < 28 && it.y > GROUND - 88 && it.y < GROUND) { die(g); return; }
      } else if (dx < 42 && it.y > GROUND - 104 && it.y < GROUND) {
        g.items.splice(i, 1);
        g.caught++;
        g.combo++;
        const base = it.k === 'dot' ? 10 : it.k === 'jar' ? 50 : 100;
        score(g, it.k === 'dot' ? 'dot' : 'bonus', it.x, it.y - 30, base * chuvaMult(g));
        g.level = Math.min(9, Math.floor(g.caught / 18));
        continue;
      }
      if (it.y > GROUND + 10) {
        g.items.splice(i, 1);
        if (it.k !== 'ant') g.combo = 0;
      }
    }
  },
});
export const chuvaMult = (g) => Math.min(5, 1 + Math.floor(g.combo / 10));

// Um toque só; `hold` diz se soltar também importa.
const TAP = {
  max: RELEASE,
  init(g) { g.held = false; g.tap = 0; },
  accepts: (g, c) => g.phase === 'play' && (c === 0 || (c === RELEASE && g.held)),
  input(g, c) {
    g.held = c === 0;
    if (c === 0) g.tap = 1;
  },
};

// ---------- Lic Voador ----------
export const FLY = { x: 170, r: 21, floor: BH - 56, width: 62, spacing: 265 };
export const flyGap = (g) => Math.max(142, 200 - 7 * g.level);
export const voador = makeEngine({
  controls: TAP,
  init(g) { g.passed = 0; },
  start(g) {
    g.y = 270;
    g.vy = 0;
    g.pipes = [];
    g.dist = 0;
  },
  play(g) {
    if (g.tap) { g.vy = -7.3; emit(g, 'jump'); }
    g.tap = 0;
    g.vy = Math.min(10, g.vy + 0.42);
    g.y += g.vy;
    if (g.y < FLY.r) { g.y = FLY.r; g.vy = 0; }
    const speed = 3.1 + 0.2 * g.level;
    g.dist += speed;
    const last = g.pipes[g.pipes.length - 1];
    if (!last || last.x < BW + 40 - FLY.spacing) {
      const prev = last ? last.mid : 280;
      const gap = flyGap(g);
      const mid = clamp(prev - 170 + rnd(g, 341), gap / 2 + 60, FLY.floor - gap / 2 - 60);
      g.pipes.push({ x: BW + 40, mid, gap, dot: rnd(g, 3) > 0, off: rnd(g, 61) - 30, done: false });
    }
    for (const p of g.pipes) {
      p.x -= speed;
      const near = abs(p.x - FLY.x);
      if (near < FLY.width / 2 + FLY.r - 4 && abs(g.y - p.mid) > p.gap / 2 - FLY.r + 4) { die(g); return; }
      if (p.dot && near < 30 && abs(g.y - p.mid - p.off) < 38) {
        p.dot = false;
        score(g, 'dot', FLY.x, g.y - 20, 10);
      }
      if (!p.done && p.x < FLY.x - 30) {
        p.done = true;
        g.passed++;
        g.level = Math.min(9, Math.floor(g.passed / 8));
        score(g, 'jar', FLY.x + 40, g.y - 40, 20);
      }
    }
    if (g.pipes[0].x < -60) g.pipes.shift();
    if (g.y > FLY.floor - FLY.r) { g.y = FLY.floor - FLY.r; die(g); }
  },
});

// ---------- Corrida do Lic ----------
export const RUN = { x: 120, ground: 540 };
const OBSTACLES = {
  hill: { w: 46, h: 42, y: 0 },
  pan: { w: 38, h: 56, y: 0 },
  hills: { w: 84, h: 42, y: 0 },
  fly: { w: 44, h: 34, y: 96 },
};
export const runMeters = (g) => Math.floor(g.dist / 60);
export const corrida = makeEngine({
  controls: TAP,
  start(g) {
    g.y = 0;
    g.vy = 0;
    g.dist = 0;
    g.obs = [];
    g.dots = [];
    g.gap = 500;
  },
  play(g) {
    const speed = 6 + 0.55 * g.level;
    g.dist += speed;
    g.level = Math.min(16, Math.floor(g.dist / 4200));
    if (g.tick % 6 === 0) g.score++;

    // O toque vale por alguns ticks, para quem aperta um pouco antes de cair no chão.
    if (g.tap && ++g.tap > 8) g.tap = 0;
    if (g.y === 0 && g.tap) {
      g.vy = 13;
      g.tap = 0;
      emit(g, 'jump');
    }
    if (g.y > 0 || g.vy > 0) {
      if (!g.held && g.vy > 8.5) g.vy = 8.5; // soltou cedo: pulo curto
      g.y += g.vy;
      g.vy -= 0.62;
      if (g.y <= 0) { g.y = 0; g.vy = 0; }
    }

    g.gap -= speed;
    if (g.gap <= 0) {
      const kinds = g.level < 1 ? ['hill', 'pan'] : g.level < 2 ? ['hill', 'pan', 'fly'] : ['hill', 'pan', 'hills', 'fly'];
      const k = kinds[rnd(g, kinds.length)];
      const o = OBSTACLES[k];
      g.obs.push({ k, x: BW + 60, w: o.w, h: o.h, y: o.y });
      g.gap = speed * (Math.max(56, 66 - g.level) + rnd(g, 48));
      if (rnd(g, 2)) {
        const high = k !== 'fly';
        for (let i = -1; i <= 1; i++) g.dots.push({ x: BW + 60 + i * 44, y: (high ? 128 : 34) - (high && i ? 16 : 0) });
      }
    }
    for (const o of g.obs) {
      o.x -= speed;
      if (abs(o.x - RUN.x) < o.w / 2 + 14 && g.y < o.y + o.h - 6 && g.y + 72 > o.y + 4) { die(g); return; }
    }
    for (let i = g.dots.length - 1; i >= 0; i--) {
      const d = g.dots[i];
      d.x -= speed;
      if (abs(d.x - RUN.x) < 34 && abs(d.y - g.y - 40) < 50) {
        g.dots.splice(i, 1);
        score(g, 'dot', RUN.x, RUN.ground - g.y - 90, 10);
      } else if (d.x < -40) g.dots.splice(i, 1);
    }
    if (g.obs.length && g.obs[0].x < -80) g.obs.shift();
  },
});

// ---------- Quebra-Potes ----------
export const BRICK = { cols: 11, w: 52, h: 34, left: 18, top: 64 };
export const PADDLE_Y = BH - 72;
export const BALL = 9;
const LIC = ['2...222.222', '2....2..2..', '2....2..2..', '2....2..2..', '222.222.222'];
const WALLS = [
  { name: 'Prateleira', at: (r) => (r < 4 ? 1 : 0) },
  { name: 'Xadrez', at: (r, c) => (r < 6 && (r + c) % 2 === 0 ? 1 : 0) },
  { name: 'Pirâmide', at: (r, c) => (r < 6 && c >= r && c <= 10 - r ? (r === 0 ? 2 : 1) : 0) },
  { name: 'Colunas', at: (r, c) => (r < 7 && c % 2 === 0 ? (r === 6 ? 2 : 1) : 0) },
  { name: 'Diamante', at: (r, c) => { const d = abs(c - 5) + abs(r - 4); return d <= 4 ? (d <= 1 ? 2 : 1) : 0; } },
  { name: 'Cofre', at: (r, c) => (r > 6 ? 0 : r === 6 || c === 0 || c === 10 ? 2 : r > 0 && r < 5 && c > 1 && c < 9 ? 1 : 0) },
  { name: 'Listras', at: (r) => (r < 8 && r % 2 === 0 ? (r % 4 === 0 ? 2 : 1) : 0) },
  { name: 'Lic', at: (r, c) => (r > 0 && r < 6 ? Number(LIC[r - 1][c]) || 0 : r === 0 || r === 7 ? 1 : 0) },
];
export const quebraName = (g) => WALLS[g.level].name;
export const paddleHalf = (g) => (g.wide > 0 ? 88 : 58);

function serve(g) {
  const speed = 5.4 + 0.4 * g.level;
  const vx = (rnd(g, 2) ? 1 : -1) * speed * (0.25 + rnd(g, 30) / 100);
  return { x: g.m.x, y: PADDLE_Y - 14, vx, vy: -Math.sqrt(speed * speed - vx * vx), speed };
}
function hitBrick(g, b) {
  const c0 = Math.floor((b.x - BALL - BRICK.left) / BRICK.w), c1 = Math.floor((b.x + BALL - BRICK.left) / BRICK.w);
  const r0 = Math.floor((b.y - BALL - BRICK.top) / BRICK.h), r1 = Math.floor((b.y + BALL - BRICK.top) / BRICK.h);
  for (let r = Math.max(0, r0); r <= r1 && r < 9; r++) for (let c = Math.max(0, c0); c <= c1 && c < BRICK.cols; c++) {
    const i = r * BRICK.cols + c;
    if (!g.bricks[i]) continue;
    const x = BRICK.left + (c + 0.5) * BRICK.w, y = BRICK.top + (r + 0.5) * BRICK.h;
    if (--g.bricks[i] > 0) { g.score += 5; emit(g, 'hit'); return true; }
    g.left--;
    score(g, 'dot', x, y, 10 * (g.level + 1));
    const roll = rnd(g, 18);
    if (roll < 2) g.drops.push({ k: roll ? 'jar' : 'cheese', x, y });
    return true;
  }
  return false;
}
export const quebra = makeEngine({
  lives: 3,
  levels: WALLS.length,
  controls: MOVE,
  start(g, fresh) {
    if (fresh) {
      g.bricks = [];
      g.left = 0;
      for (let r = 0; r < 9; r++) for (let c = 0; c < BRICK.cols; c++) {
        const v = WALLS[g.level].at(r, c);
        g.bricks.push(v);
        if (v) g.left++;
      }
    }
    g.wide = 0;
    g.drops = [];
    g.balls = [];
  },
  play(g) {
    slide(g, 9.5, paddleHalf(g));
    if (!g.balls.length) g.balls.push(serve(g));
    if (g.wide > 0) g.wide--;
    const half = paddleHalf(g);
    for (let i = g.balls.length - 1; i >= 0; i--) {
      const b = g.balls[i];
      const n = Math.ceil(b.speed / 4);
      for (let k = 0; k < n; k++) {
        b.x += b.vx / n;
        if (b.x < BALL || b.x > BW - BALL) { b.x = clamp(b.x, BALL, BW - BALL); b.vx = -b.vx; emit(g, 'hit'); }
        if (hitBrick(g, b)) { b.x -= b.vx / n; b.vx = -b.vx; }
        b.y += b.vy / n;
        if (b.y < BALL) { b.y = BALL; b.vy = -b.vy; emit(g, 'hit'); }
        if (hitBrick(g, b)) { b.y -= b.vy / n; b.vy = -b.vy; }
        if (b.vy > 0 && b.y > PADDLE_Y - BALL && b.y < PADDLE_Y + 12 && abs(b.x - g.m.x) < half + BALL) {
          // Quanto mais longe do centro, mais aberto o ângulo.
          b.speed = Math.min(8.2 + 0.3 * g.level, b.speed + 0.07);
          b.vx = b.speed * 0.86 * clamp((b.x - g.m.x) / half, -1, 1);
          b.vy = -Math.sqrt(b.speed * b.speed - b.vx * b.vx);
          b.y = PADDLE_Y - BALL;
          emit(g, 'hit');
        }
      }
      if (g.left === 0) {
        g.score += 200 * (g.level + 1);
        clear(g);
        return;
      }
      if (b.y > BH + 20) g.balls.splice(i, 1);
    }
    for (let i = g.drops.length - 1; i >= 0; i--) {
      const d = g.drops[i];
      d.y += 3;
      if (abs(d.x - g.m.x) < half + 12 && d.y > PADDLE_Y - 14 && d.y < PADDLE_Y + 26) {
        g.drops.splice(i, 1);
        score(g, 'bonus', d.x, d.y - 20, 50);
        if (d.k === 'cheese') g.wide = 900;
        else if (g.balls.length) {
          const b = g.balls[0];
          for (const s of [-1, 1]) {
            const vx = clamp(b.vx + s * b.speed * 0.35, -b.speed * 0.86, b.speed * 0.86);
            g.balls.push({ ...b, vx, vy: -Math.sqrt(b.speed * b.speed - vx * vx) });
          }
        }
      } else if (d.y > BH + 20) g.drops.splice(i, 1);
    }
    if (!g.balls.length) die(g);
  },
});

// ---------- Torre de Potes ----------
export const FLOOR_H = 46;
export const FALL = 9;
const BASE_W = 240;
const TOWER_KEEP = 16;
function nextBlock(g) {
  const { w } = g.stack[g.stack.length - 1];
  const right = g.floors % 2 === 1;
  g.cur = { x: right ? BW - w : 0, w, dir: right ? -1 : 1, fall: 0, age: 0 };
}
export const torre = makeEngine({
  controls: TAP,
  init(g) { g.floors = 0; g.combo = 0; g.cut = null; },
  start(g) {
    g.stack = [{ x: (BW - BASE_W) / 2, w: BASE_W }];
    nextBlock(g);
  },
  play(g) {
    const c = g.cur;
    const top = g.stack[g.stack.length - 1];
    if (!c.fall) {
      c.x += c.dir * (3.2 + 0.42 * g.level);
      if (c.x <= 0 || c.x >= BW - c.w) { c.x = clamp(c.x, 0, BW - c.w); c.dir = -c.dir; }
      // Parado demais: o pote cai sozinho.
      if (g.tap || ++c.age > 900) c.fall = 1;
      g.tap = 0;
      return;
    }
    g.tap = 0;
    if (++c.fall <= FALL) return;
    const dx = c.x - top.x;
    const overlap = c.w - abs(dx);
    if (overlap < 8) { die(g); return; }
    let { x, w } = c;
    g.cut = null;
    if (abs(dx) <= 6) {
      x = top.x;
      g.combo++;
      if (g.combo % 4 === 0 && w < BASE_W) {
        const grow = Math.min(24, BASE_W - w);
        w += grow;
        x = clamp(x - grow / 2, 0, BW - w);
      }
      score(g, 'bonus', x + w / 2, 330, 10 + 10 * Math.min(10, g.combo));
    } else {
      g.combo = 0;
      x = dx > 0 ? c.x : top.x;
      w = overlap;
      g.cut = { x: dx > 0 ? c.x + overlap : c.x, w: abs(dx), dir: dx > 0 ? 1 : -1, tick: g.tick };
      score(g, 'dot', x + w / 2, 330, 10);
    }
    g.stack.push({ x, w });
    if (g.stack.length > TOWER_KEEP) g.stack.shift();
    g.floors++;
    g.level = Math.min(12, Math.floor(g.floors / 7));
    nextBlock(g);
  },
});

// ---------- Invasão das Formigas ----------
export const SHIP_Y = BH - 62;
export const SHIELD = { y: BH - 168, w: 58, xs: [92, 233, 375, 516] };
const COLS = 8, ROWS = 5, AX = 58, AY = 44;
export const antX = (g, a) => g.ox + a.c * AX;
export const antY = (g, a) => g.oy + a.r * AY;
export const invasao = makeEngine({
  lives: 3,
  levels: 10,
  controls: MOVE,
  start(g, fresh) {
    if (fresh || g.overrun) {
      g.ants = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) g.ants.push({ r, c });
      g.ox = 60;
      g.oy = 92 + 7 * Math.min(6, g.level);
      g.dir = 1;
      g.shields = SHIELD.xs.map(() => 6);
      g.queen = null;
      g.queenIn = 700;
    }
    g.overrun = false;
    g.shots = [];
    g.acid = [];
    g.cool = 0;
    g.acidIn = 90;
  },
  play(g) {
    slide(g, 6.5, 30);
    if (--g.cool <= 0 && g.shots.length < 3) {
      g.shots.push({ x: g.m.x, y: SHIP_Y - 44 });
      g.cool = 21;
      emit(g, 'shot');
    }

    const speed = 0.45 + 0.1 * g.level + 1.9 * (1 - g.ants.length / (COLS * ROWS));
    g.ox += g.dir * speed;
    let lo = COLS, hi = 0, low = 0;
    for (const a of g.ants) {
      if (a.c < lo) lo = a.c;
      if (a.c > hi) hi = a.c;
      if (a.r > low) low = a.r;
    }
    if ((g.dir > 0 && g.ox + hi * AX > BW - 28) || (g.dir < 0 && g.ox + lo * AX < 28)) {
      g.dir = -g.dir;
      g.oy += 15;
    }
    if (g.oy + low * AY > SHIP_Y - 58) { g.overrun = true; die(g); return; }

    if (g.queen) {
      g.queen.x += g.queen.v;
      if (g.queen.x < -50 || g.queen.x > BW + 50) g.queen = null;
    } else if (--g.queenIn <= 0) {
      const v = rnd(g, 2) ? 2.4 : -2.4;
      g.queen = { x: v > 0 ? -40 : BW + 40, v };
      g.queenIn = 800 + rnd(g, 400);
    }

    for (let i = g.shots.length - 1; i >= 0; i--) {
      const s = g.shots[i];
      s.y -= 10;
      let hit = s.y < -10;
      if (!hit && g.queen && s.y < 66 && abs(s.x - g.queen.x) < 30) {
        score(g, 'bonus', g.queen.x, 60, 150 + 50 * g.level);
        g.queen = null;
        hit = true;
      }
      for (let k = 0; !hit && k < g.ants.length; k++) {
        const a = g.ants[k];
        if (abs(s.x - antX(g, a)) < 21 && abs(s.y - antY(g, a)) < 20) {
          score(g, 'ant', antX(g, a), antY(g, a), 10 * (ROWS - a.r) + 5 * g.level);
          g.ants.splice(k, 1);
          hit = true;
        }
      }
      if (hit) g.shots.splice(i, 1);
    }
    if (!g.ants.length) {
      g.score += 200 * (g.level + 1);
      clear(g);
      return;
    }

    if (--g.acidIn <= 0) {
      g.acidIn = Math.max(24, 66 - 5 * g.level) + rnd(g, 20);
      const pick = g.ants[rnd(g, g.ants.length)];
      let from = pick;
      for (const a of g.ants) if (a.c === pick.c && a.r > from.r) from = a;
      g.acid.push({ x: antX(g, from), y: antY(g, from) + 14 });
    }
    for (let i = g.acid.length - 1; i >= 0; i--) {
      const s = g.acid[i];
      s.y += 3.4 + 0.25 * g.level;
      let hit = s.y > BH;
      SHIELD.xs.forEach((x, k) => {
        if (!hit && g.shields[k] > 0 && abs(s.x - x) < SHIELD.w / 2 + 3 && s.y > SHIELD.y - 26 && s.y < SHIELD.y + 26) {
          g.shields[k]--;
          hit = true;
          emit(g, 'hit');
        }
      });
      if (!hit && abs(s.x - g.m.x) < 22 && s.y > SHIP_Y - 36 && s.y < SHIP_Y + 34) { die(g); return; }
      if (hit) g.acid.splice(i, 1);
    }
  },
});
