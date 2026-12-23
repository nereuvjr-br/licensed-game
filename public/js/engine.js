// Motor determinístico: roda IGUAL no navegador e no servidor.
// Só usa inteiros e um gerador pseudoaleatório com semente, então as mesmas
// teclas nos mesmos ticks sempre produzem a mesma pontuação.
import { LEVELS, W, H } from './levels.js';

export const TPS = 60;
export const UNIT = 1000; // subdivisões de um quadrado
export const DX = [0, -1, 0, 1]; // 0 cima, 1 esquerda, 2 baixo, 3 direita
export const DY = [-1, 0, 1, 0];
export const HOUSE = { x: 9, y: 10 };
export const EXIT = { x: 9, y: 8 };
export const BONUS = { x: 9, y: 12 };
export const READY_TICKS = 120;
export const DYING_TICKS = 130;
export const CLEAR_TICKS = 120;
const START = { x: 9, y: 14 };
const EXTRA_LIFE_AT = 15000;
const CYCLE = 1500;
const LATE_TURN = 280;

// Uma linha por fase. ant/player = velocidade; fright = duração do pote; scatter = trégua.
const TUNING = [
  { player: 110, ant: 94, ants: 4, fright: 360, scatter: 300, release: 150 },
  { player: 110, ant: 98, ants: 4, fright: 330, scatter: 270, release: 135 },
  { player: 111, ant: 101, ants: 4, fright: 300, scatter: 240, release: 120 },
  { player: 111, ant: 103, ants: 5, fright: 280, scatter: 210, release: 110 },
  { player: 112, ant: 105, ants: 5, fright: 260, scatter: 180, release: 100 },
  { player: 112, ant: 107, ants: 5, fright: 230, scatter: 150, release: 90 },
  { player: 113, ant: 109, ants: 5, fright: 200, scatter: 120, release: 80 },
  { player: 114, ant: 109, ants: 5, fright: 190, scatter: 110, release: 75 },
  { player: 115, ant: 110, ants: 5, fright: 170, scatter: 100, release: 70 },
  { player: 116, ant: 113, ants: 6, fright: 150, scatter: 70, release: 55 },
];
const RAGE_DOTS = 40; // com pouco doce sobrando, a formiga vermelha acelera
const RAGE_SPEED = 6;
const CORNERS = [[17, 0], [1, 0], [17, 20], [1, 20], [9, 0], [9, 20]];

const opp = (d) => (d + 2) & 3;
const wrap = (x) => (x + W) % W;
const at = (x, y) => y * W + x;

const isWall = (c) => c === '#';
const isNest = (c) => c === '-' || c === 'H';

function flood(rows, from) {
  const dist = new Array(W * H).fill(9999);
  dist[at(from.x, from.y)] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const { x, y } = q[i];
    for (let d = 0; d < 4; d++) {
      const nx = wrap(x + DX[d]), ny = y + DY[d];
      if (ny < 0 || ny >= H || isWall(rows[ny][nx])) continue;
      if (dist[at(nx, ny)] !== 9999) continue;
      dist[at(nx, ny)] = dist[at(x, y)] + 1;
      q.push({ x: nx, y: ny });
    }
  }
  return dist;
}

const MAPS = LEVELS.map(({ rows }) => ({
  rows,
  toHouse: flood(rows, HOUSE),
  toExit: flood(rows, EXIT),
}));

export function createGame(seed) {
  const g = {
    tick: 0, rng: seed | 0, score: 0, lives: 3, level: 0,
    phase: 'ready', timer: READY_TICKS, extra: false,
    dots: [], left: 0, eaten: 0, bonus: 0,
    fright: 0, combo: 0, lt: 0,
    p: null, ants: [], events: [],
  };
  loadLevel(g);
  return g;
}

function loadLevel(g) {
  const { rows } = MAPS[g.level];
  g.dots = [];
  g.left = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = rows[y][x];
      const v = c === 'o' ? 2 : c === '.' && !(x === START.x && y === START.y) ? 1 : 0;
      g.dots.push(v);
      if (v) g.left++;
    }
  }
  g.eaten = 0;
  g.bonus = 0;
  resetActors(g);
}

function resetActors(g) {
  g.p = { x: START.x, y: START.y, dir: 1, prog: 0, want: -1, moving: false };
  g.ants = Array.from({ length: TUNING[g.level].ants }, (_, id) => ({
    id,
    x: id === 0 ? EXIT.x : 8 + ((id - 1) % 3),
    y: id === 0 ? EXIT.y : HOUSE.y,
    dir: id === 0 ? 1 : 0,
    prog: 0,
    moving: false,
    scared: false,
    state: id === 0 ? 'roam' : 'wait',
  }));
  g.fright = 0;
  g.combo = 0;
  g.lt = 0;
  g.phase = 'ready';
  g.timer = READY_TICKS;
}

export function setDir(g, dir) {
  g.p.want = dir;
}

// Vale a pena registrar esta tecla?
export const accepts = (g, dir) => dir !== g.p.want;

function random(g) {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

function addScore(g, n) {
  g.score += n;
  if (!g.extra && g.score >= EXTRA_LIFE_AT) {
    g.extra = true;
    g.lives++;
    g.events.push({ t: 'life' });
  }
}

function tile(g, x, y) {
  return y < 0 || y >= H ? '#' : MAPS[g.level].rows[y][wrap(x)];
}

function open(g, e, d, nest) {
  const c = tile(g, e.x + DX[d], e.y + DY[d]);
  return !isWall(c) && (nest || !isNest(c));
}

function flip(e) {
  e.x = wrap(e.x + DX[e.dir]);
  e.y += DY[e.dir];
  e.prog = UNIT - e.prog;
  e.dir = opp(e.dir);
}

// Anda `speed` unidades; em cada centro de quadrado chama arrive() e choose().
function advance(e, speed, choose, arrive) {
  if (e.prog === 0) choose();
  if (!e.moving) return;
  e.prog += speed;
  if (e.prog < UNIT) return;
  const rest = e.prog - UNIT;
  e.x = wrap(e.x + DX[e.dir]);
  e.y += DY[e.dir];
  e.prog = 0;
  arrive();
  choose();
  if (e.moving) e.prog = rest;
}

function movePlayer(g) {
  const p = g.p;
  if (p.prog > 0 && p.want === opp(p.dir)) flip(p);
  // Tolerância: quem aperta a tecla logo depois da esquina ainda faz a curva.
  else if (p.prog > 0 && p.prog <= LATE_TURN && p.want >= 0 && p.want !== p.dir && open(g, p, p.want, false)) p.dir = p.want;
  advance(p, TUNING[g.level].player, () => {
    if (p.want >= 0 && open(g, p, p.want, false)) {
      p.dir = p.want;
      p.moving = true;
    } else {
      p.moving = p.moving && open(g, p, p.dir, false);
    }
  }, () => eat(g));
}

function eat(g) {
  const { x, y } = g.p;
  const i = at(x, y);
  const v = g.dots[i];
  if (v) {
    g.dots[i] = 0;
    g.left--;
    g.eaten++;
    addScore(g, v === 2 ? 50 : 10);
    g.events.push({ t: v === 2 ? 'jar' : 'dot', x, y });
    if (v === 2) {
      g.fright = TUNING[g.level].fright;
      g.combo = 0;
      for (const a of g.ants) {
        if (a.state === 'eaten') continue;
        a.scared = true;
        if (a.state === 'roam' && a.prog > 0) flip(a);
      }
    }
    if (g.eaten === 60 || g.eaten === 120) g.bonus = 540;
  }
  if (g.bonus > 0 && x === BONUS.x && y === BONUS.y) {
    g.bonus = 0;
    const n = 300 * (g.level + 1);
    addScore(g, n);
    g.events.push({ t: 'bonus', x, y, n });
  }
}

function target(g, a) {
  const p = g.p;
  if (g.lt % CYCLE < TUNING[g.level].scatter) return CORNERS[a.id];
  if (a.id === 1) return [p.x + 4 * DX[p.dir], p.y + 4 * DY[p.dir]];
  if (a.id === 2) {
    const lead = g.ants[0];
    return [2 * (p.x + 2 * DX[p.dir]) - lead.x, 2 * (p.y + 2 * DY[p.dir]) - lead.y];
  }
  if (a.id === 3) {
    const near = (a.x - p.x) ** 2 + (a.y - p.y) ** 2 < 36;
    return near ? CORNERS[3] : [p.x, p.y];
  }
  // A quinta corta caminho pela frente; a sexta fecha por trás.
  if (a.id === 4) return [p.x + 2 * DX[p.dir], p.y + 2 * DY[p.dir]];
  if (a.id === 5) return [p.x - 3 * DX[p.dir], p.y - 3 * DY[p.dir]];
  return [p.x, p.y];
}

function chooseAnt(g, a) {
  if (a.state === 'wait') {
    if (g.lt < a.id * TUNING[g.level].release) { a.moving = false; return; }
    a.state = 'leave';
  }
  const m = MAPS[g.level];
  if (a.state === 'eaten' && a.x === HOUSE.x && a.y === HOUSE.y) a.state = 'leave';
  if (a.state === 'leave' && a.x === EXIT.x && a.y === EXIT.y) a.state = 'roam';
  a.moving = true;

  if (a.state !== 'roam') {
    const dist = a.state === 'eaten' ? m.toHouse : m.toExit;
    let best = 99999;
    for (let d = 0; d < 4; d++) {
      if (!open(g, a, d, true)) continue;
      const v = dist[at(wrap(a.x + DX[d]), a.y + DY[d])];
      if (v < best) { best = v; a.dir = d; }
    }
    return;
  }

  const back = opp(a.dir);
  const options = [0, 1, 2, 3].filter((d) => d !== back && open(g, a, d, false));
  if (!options.length) { a.dir = back; return; }
  if (a.scared) { a.dir = options[random(g) % options.length]; return; }
  const [tx, ty] = target(g, a);
  let best = Infinity;
  for (const d of options) {
    const v = (a.x + DX[d] - tx) ** 2 + (a.y + DY[d] - ty) ** 2;
    if (v < best) { best = v; a.dir = d; }
  }
}

function moveAnt(g, a) {
  let speed = TUNING[g.level].ant;
  if (a.id === 0 && g.left <= RAGE_DOTS) speed += RAGE_SPEED;
  if (a.state === 'eaten') speed = 220;
  else if (a.scared || a.state === 'leave') speed = 55;
  advance(a, speed, () => chooseAnt(g, a), () => {});
}

function touching(p, a) {
  const dx = Math.abs((p.x - a.x) * UNIT + DX[p.dir] * p.prog - DX[a.dir] * a.prog);
  const dy = Math.abs((p.y - a.y) * UNIT + DY[p.dir] * p.prog - DY[a.dir] * a.prog);
  return dx + dy < 620;
}

function collide(g) {
  for (const a of g.ants) {
    if (a.state === 'eaten' || !touching(g.p, a)) continue;
    if (a.scared) {
      const n = 200 << g.combo++;
      a.scared = false;
      a.state = 'eaten';
      addScore(g, n);
      g.events.push({ t: 'ant', x: a.x, y: a.y, n });
    } else {
      g.phase = 'dying';
      g.timer = DYING_TICKS;
      g.events.push({ t: 'die' });
      return true;
    }
  }
  return false;
}

export const isOver = (g) => g.phase === 'over' || g.phase === 'win';

export function step(g) {
  if (isOver(g)) return;
  g.tick++;
  g.events.length = 0;

  if (g.phase !== 'play') {
    if (--g.timer > 0) return;
    if (g.phase === 'ready') {
      g.phase = 'play';
    } else if (g.phase === 'dying') {
      if (--g.lives > 0) resetActors(g);
      else { g.phase = 'over'; g.events.push({ t: 'over' }); }
    } else if (g.level + 1 < LEVELS.length) {
      g.level++;
      loadLevel(g);
    } else {
      addScore(g, g.lives * 2000);
      g.phase = 'win';
      g.events.push({ t: 'win' });
    }
    return;
  }

  g.lt++;
  if (g.bonus > 0) g.bonus--;
  if (g.fright > 0 && --g.fright === 0) for (const a of g.ants) a.scared = false;

  movePlayer(g);
  if (g.left === 0) {
    addScore(g, 500 * (g.level + 1));
    g.phase = 'clear';
    g.timer = CLEAR_TICKS;
    g.events.push({ t: 'clear' });
    return;
  }
  if (collide(g)) return;
  for (const a of g.ants) moveAnt(g, a);
  collide(g);
}
