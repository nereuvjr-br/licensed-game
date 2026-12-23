import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from '../public/js/arcade.js';

const { BW } = A;
const goTo = (x) => A.TARGET + Math.max(0, Math.min(BW / A.TARGET_STEP - 1, Math.floor(x / A.TARGET_STEP)));

// Robôs simples, só para provar que dá para jogar bem.
export const BOTS = {
  chuva(g) {
    const danger = (x) => g.items.some((i) => i.k === 'ant' && i.y > 300 && i.y < A.GROUND && Math.abs(i.x + i.vx * 20 - x) < 52);
    let best = g.m.x, value = -1e9;
    for (let x = 36; x < BW - 30; x += 16) {
      let v = -Math.abs(x - g.m.x) * 0.02 - (danger(x) ? 500 : 0);
      for (const i of g.items) {
        const t = (A.GROUND - 60 - i.y) / i.vy;
        if (i.k !== 'ant' && t > 0 && Math.abs(i.x - x) < 30 && Math.abs(x - g.m.x) / 7.5 < t) v += 100 / (1 + t / 20);
      }
      if (v > value) { value = v; best = x; }
    }
    return goTo(best);
  },
  voador(g) {
    const p = g.pipes.find((q) => q.x > A.FLY.x - 55);
    return g.y + g.vy * 2 > (p ? p.mid + 24 : 280) && g.vy > -1 ? 0 : -1;
  },
  corrida(g) {
    const speed = 6 + 0.55 * g.level;
    const o = g.obs.find((q) => q.x > A.RUN.x - 30 && q.k !== 'fly');
    return g.y === 0 && o && o.x - A.RUN.x < speed * 13 + o.w / 2 ? 0 : -1;
  },
  quebra(g) {
    const b = [...g.balls].filter((q) => q.vy > 0).sort((p, q) => q.y - p.y)[0];
    if (!b) return goTo(g.m.x);
    let x = b.x + (b.vx / b.vy) * (A.PADDLE_Y - b.y);
    while (x < 0 || x > BW) x = x < 0 ? -x : 2 * BW - x;
    return goTo(x + ((g.tick >> 7) % 5 - 2) * 18);
  },
  torre(g) {
    const top = g.stack.at(-1);
    return !g.cur.fall && Math.abs(g.cur.x - top.x) < 4 ? 0 : -1;
  },
  invasao(g) {
    const hit = (x) => g.acid.some((s) => s.y > 380 && s.y < A.SHIP_Y + 30 && Math.abs(s.x - x) < 34);
    const lowest = [...g.ants].sort((a, b) => b.r - a.r || Math.abs(A.antX(g, a) - g.m.x) - Math.abs(A.antX(g, b) - g.m.x))[0];
    const want = lowest ? A.antX(g, lowest) + g.dir * 20 : BW / 2;
    let best = g.m.x, value = -1e9;
    for (let x = 32; x < BW - 30; x += 12) {
      const v = -(hit(x) ? 1000 : 0) - Math.abs(x - want) - Math.abs(x - g.m.x) * 0.2;
      if (v > value) { value = v; best = x; }
    }
    return goTo(best);
  },
};

export function run(name, seed, maxTicks = 40000) {
  const eng = A[name];
  const g = eng.createGame(seed);
  while (!eng.isOver(g) && g.tick < maxTicks) {
    if (g.phase === 'play') { const c = BOTS[name](g); if (c >= 0) eng.setDir(g, c); }
    eng.step(g);
  }
  return g;
}

test('ação: determinísticos e sem matemática que varia por navegador', () => {
  const src = readFileSync(new URL('../public/js/arcade.js', import.meta.url), 'utf8').replace(/\/\/.*/g, '');
  assert.doesNotMatch(src, /Math\.(sin|cos|tan|atan2?|hypot|pow|random|exp|log)|\*\*|Date|performance/);
  for (const n of Object.keys(BOTS)) assert.deepEqual(run(n, 11, 8000), run(n, 11, 8000), n);
});

test('ação: dá para avançar em todos os jogos', () => {
  const top = Object.fromEntries(Object.keys(BOTS).map((n) => [n, Math.max(...[1, 2, 3, 4].map((s) => run(n, s).level))]));
  for (const [n, level] of Object.entries(top)) assert.ok(level >= 3, `${n} parou no nível ${level}`);
});

test('ação: parado, a partida acaba sozinha', () => {
  for (const n of Object.keys(BOTS)) {
    const g = A[n].createGame(2);
    while (!A[n].isOver(g) && g.tick < 200000) A[n].step(g);
    assert.equal(g.phase, 'over', n);
  }
});

test('ação: comandos inválidos são ignorados', () => {
  for (const n of Object.keys(BOTS)) {
    const g = A[n].createGame(2);
    while (g.phase !== 'play') A[n].step(g);
    const before = JSON.stringify(g);
    for (const c of [2, 5, 9, 86, 999]) A[n].setDir(g, c);
    assert.equal(JSON.stringify(g), before, n);
  }
});
