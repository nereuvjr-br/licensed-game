import test from 'node:test';
import assert from 'node:assert/strict';
import { snake1, snake2, V1, V2, ahead } from '../public/js/snake.js';
import { W, H } from '../public/js/levels.js';

const wall = (rows, i) => rows[Math.floor(i / W)][i % W] === '#';

test('cobrinha: mapas conectados, sem becos e com saída livre', () => {
  for (const { name, rows, start } of [...V1.levels.slice(0, 1), ...V2.levels]) {
    assert.ok(rows.length === H && rows.every((r) => r.length === W), name);
    const s = start.y * W + start.x;
    for (let x = -3; x <= 5; x++) assert.ok(!wall(rows, s + x), `${name}: saída bloqueada`);
    const seen = new Set([s]);
    for (const i of seen) for (let d = 0; d < 4; d++) if (!wall(rows, ahead(i, d))) seen.add(ahead(i, d));
    for (let i = 0; i < W * H; i++) {
      if (wall(rows, i)) continue;
      assert.ok(seen.has(i), `${name}: ${i} inalcançável`);
      assert.ok([0, 1, 2, 3].filter((d) => !wall(rows, ahead(i, d))).length >= 2, `${name}: beco`);
    }
  }
});

test('v1: bater na parede encerra; v2: atravessa a borda', () => {
  const a = snake1.createGame(3), b = snake2.createGame(3);
  while (a.phase !== 'dying' && a.tick < 2000) snake1.step(a);
  assert.equal(a.phase, 'dying');
  while (!snake1.isOver(a)) snake1.step(a);
  assert.equal(a.phase, 'over');
  while (b.tick < 1000) snake2.step(b);
  assert.equal(b.phase, 'play');
});

test('não dá para virar para trás, e duas curvas rápidas são aceitas', () => {
  const g = snake2.createGame(1);
  snake2.setDir(g, 1);
  assert.deepEqual(g.queue, []);
  snake2.setDir(g, 0);
  snake2.setDir(g, 1);
  snake2.setDir(g, 2);
  assert.deepEqual(g.queue, [0, 1]);
});

// Vai pelo caminho mais curto até o doce; sem caminho, segue para onde houver mais espaço.
function bot(eng, g) {
  const { rows } = eng.config.levels[g.level];
  const body = new Set(g.body);
  const free = (i) => !wall(rows, i) && !body.has(i);
  let best = -1, room = -1;
  for (let d = 0; d < 4; d++) {
    const n = ahead(g.body[0], d);
    if (d === ((g.dir + 2) & 3) || !free(n)) continue;
    const dist = new Map([[n, 1]]);
    for (const [i, k] of dist) for (let e = 0; e < 4; e++) { const m = ahead(i, e); if (free(m) && !dist.has(m)) dist.set(m, k + 1); }
    const v = Math.min(dist.size, g.body.length * 2) * 1000 - (dist.get(g.food) ?? 900);
    if (v > room) { room = v; best = d; }
  }
  return best;
}

test('v2 pode ser vencida e v1 acelera', () => {
  const g = snake2.createGame(9);
  while (!snake2.isOver(g) && g.tick < 200000) {
    if (g.phase === 'play' && g.wait === 1) { const d = bot(snake2, g); if (d >= 0) snake2.setDir(g, d); }
    snake2.step(g);
  }
  assert.equal(g.phase, 'win');
  const a = snake1.createGame(9);
  while (!snake1.isOver(a) && a.tick < 200000 && a.level < 8) {
    if (a.phase === 'play' && a.wait === 1) { const d = bot(snake1, a); if (d >= 0) snake1.setDir(a, d); }
    snake1.step(a);
  }
  assert.equal(a.level, 8);
  assert.equal(a.every, 5);
});
