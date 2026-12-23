import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, W, H } from '../public/js/levels.js';
import { createGame, setDir, step, isOver, DX, DY } from '../public/js/engine.js';

const nest = (c) => c === '-' || c === 'H';

test('labirintos: tamanho, conexão, sem becos e sem praças 2x2', () => {
  for (const { name, rows } of LEVELS) {
    assert.equal(rows.length, H, name);
    rows.forEach((r, y) => assert.equal(r.length, W, `${name} linha ${y}`));
    const open = (x, y) => y >= 0 && y < H && rows[y][(x + W) % W] !== '#' && !nest(rows[y][(x + W) % W]);
    const seen = new Set(['9,14']);
    const q = [[9, 14]];
    for (const [x, y] of q) for (let d = 0; d < 4; d++) {
      const nx = (x + DX[d] + W) % W, ny = y + DY[d], k = `${nx},${ny}`;
      if (open(nx, ny) && !seen.has(k)) { seen.add(k); q.push([nx, ny]); }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!open(x, y)) continue;
      assert.ok(seen.has(`${x},${y}`), `${name}: ${x},${y} inalcançável`);
      const exits = [0, 1, 2, 3].filter((d) => open(x + DX[d], y + DY[d])).length;
      assert.ok(exits >= 2, `${name}: beco em ${x},${y}`);
      assert.ok(!(x + 1 < W && open(x + 1, y) && open(x, y + 1) && open(x + 1, y + 1)), `${name}: praça em ${x},${y}`);
    }
    for (const [x, y] of [[9, 8], [9, 12], [9, 14]]) assert.ok(open(x, y), `${name}: ${x},${y} fechado`);
    assert.equal(rows.join('').split('o').length - 1, 4, name);
  }
});

function randomRun(seed) {
  const g = createGame(seed);
  let r = 7;
  while (!isOver(g) && g.tick < 60000) {
    if (g.tick % 13 === 0) { r = (r * 16807) % 2147483647; setDir(g, r % 4); }
    step(g);
  }
  return g;
}

test('motor é determinístico', () => {
  for (const s of [1, 42, -99]) assert.deepEqual(randomRun(s), randomRun(s));
});

test('partida passa por todas as fases até a vitória', () => {
  // Sem formigas: robô que sempre vai ao doce mais próximo.
  const g = createGame(5);
  const levels = new Set();
  while (!isOver(g) && g.tick < 200000) {
    levels.add(g.level);
    g.ants = [];
    const d = nearest(g);
    // Só dá meia-volta com folga para planejar a próxima curva.
    if (!(g.p.prog > 0 && g.p.prog < 400 && d === ((g.p.dir + 2) & 3))) setDir(g, d);
    step(g);
  }
  assert.equal(g.phase, 'win');
  assert.equal(levels.size, LEVELS.length);
  assert.ok(g.score > 10000);
});

function nearest(g) {
  const { rows } = LEVELS[g.level];
  // No meio do caminho, planeja a partir do próximo quadrado.
  const { dir, prog } = g.p;
  const sx = prog ? (g.p.x + DX[dir] + W) % W : g.p.x;
  const sy = prog ? g.p.y + DY[dir] : g.p.y;
  if (prog && g.dots[sy * W + sx]) return dir;
  const seen = new Set([sy * W + sx]);
  const q = [[sx, sy, -1]];
  for (const [x, y, first] of q) {
    if (first >= 0 && g.dots[y * W + x]) return first;
    for (let d = 0; d < 4; d++) {
      const nx = (x + DX[d] + W) % W, ny = y + DY[d];
      if (rows[ny][nx] === '#' || nest(rows[ny][nx]) || seen.has(ny * W + nx)) continue;
      seen.add(ny * W + nx);
      q.push([nx, ny, first < 0 ? d : first]);
    }
  }
  return 0;
}
