import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, cleanName } from '../server.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { GAMES } from '../public/js/games.js';

async function boot(t, dbPath = ':memory:') {
  const clock = { ms: 0 };
  const server = createApp({ dbPath, now: () => clock.ms });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://localhost:${server.address().port}`;
  const post = async (url, body = {}) => {
    const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  return { clock, base, post };
}

// Joga localmente como o navegador e devolve pacotes de 60 ticks.
function play(seed, game) {
  const { createGame, setDir, step, isOver } = GAMES[game];
  const g = createGame(seed);
  const chunks = [];
  let inputs = [], r = 11;
  while (!isOver(g)) {
    if (g.tick % 17 === 0) {
      r = (r * 16807) % 2147483647;
      inputs.push([g.tick, r % 4]);
      setDir(g, r % 4);
    }
    step(g);
    if (g.tick % 60 === 0 || isOver(g)) { chunks.push({ tick: g.tick, inputs }); inputs = []; }
  }
  return { g, chunks };
}

async function finish(ctx, extra = {}, game = 'labirinto') {
  const { id, seed } = await ctx.post('/api/games', { game });
  const { g, chunks } = play(seed, game);
  let last;
  for (const c of chunks) {
    ctx.clock.ms += 1000;
    last = await ctx.post(`/api/games/${id}/inputs`, { ...c, ...extra });
    assert.equal(last.status, 200);
  }
  return { id, g, last };
}

test('servidor chega à mesma pontuação e ignora pontos enviados', async (t) => {
  const ctx = await boot(t);
  const { id, g, last } = await finish(ctx, { score: 999999 });
  assert.equal(last.over, true);
  assert.equal(last.score, g.score);
  const saved = await ctx.post(`/api/games/${id}/score`, { name: 'Lic', score: 999999 });
  assert.equal(saved.score, g.score);
  assert.equal(saved.position, 1);
  const again = await ctx.post(`/api/games/${id}/score`, { name: 'Lic' });
  assert.equal(again.status, 404, 'mesma partida não entra duas vezes');
});

test('não dá para registrar antes do fim nem inventar partida', async (t) => {
  const ctx = await boot(t);
  const { id } = await ctx.post('/api/games');
  assert.equal((await ctx.post(`/api/games/${id}/score`, { name: 'Lic' })).error, 'partida_em_andamento');
  assert.equal((await ctx.post(`/api/games/${crypto.randomUUID()}/score`, { name: 'Lic' })).status, 404);
});

test('acelerar o jogo invalida a partida', async (t) => {
  const ctx = await boot(t);
  const { id } = await ctx.post('/api/games');
  ctx.clock.ms = 1000;
  assert.equal((await ctx.post(`/api/games/${id}/inputs`, { tick: 500, inputs: [] })).error, 'rapido_demais');
  ctx.clock.ms = 60000;
  assert.equal((await ctx.post(`/api/games/${id}/inputs`, { tick: 60, inputs: [] })).status, 409);
});

test('câmera lenta / pausa longa invalida a partida', async (t) => {
  const ctx = await boot(t);
  const { id } = await ctx.post('/api/games');
  ctx.clock.ms = 120_000;
  assert.equal((await ctx.post(`/api/games/${id}/inputs`, { tick: 60, inputs: [] })).error, 'pausa_demais');
});

test('jogadas já enviadas não podem ser refeitas', async (t) => {
  const ctx = await boot(t);
  const { id } = await ctx.post('/api/games');
  ctx.clock.ms = 3000;
  await ctx.post(`/api/games/${id}/inputs`, { tick: 150, inputs: [[130, 3]] });
  const replay = await ctx.post(`/api/games/${id}/inputs`, { tick: 140, inputs: [[125, 1]] });
  assert.equal(replay.tick, 150);
  assert.equal((await ctx.post(`/api/games/${id}/inputs`, { tick: 170, inputs: [[125, 1]] })).status, 400);
});

test('entradas malformadas são recusadas', async (t) => {
  const ctx = await boot(t);
  const { id } = await ctx.post('/api/games');
  ctx.clock.ms = 5000;
  for (const b of [{ tick: 'x', inputs: [] }, { tick: 60, inputs: [[1, 9]] }, { tick: 60, inputs: [[5, 1], [5, 2]] }, { tick: 60, inputs: [null] }, { tick: 60 }]) {
    assert.equal((await ctx.post(`/api/games/${id}/inputs`, b)).status, 400);
  }
  for (const p of ['/..%2fserver.js', '/..%2fpackage.json', '/%00', '/..%5cserver.js']) {
    assert.notEqual((await fetch(ctx.base + p)).status, 200, p);
  }
});

test('ranking ordena e nomes são validados', async (t) => {
  const ctx = await boot(t);
  for (const name of ['Ana', 'Zé 2', 'João']) {
    const { id } = await finish(ctx);
    assert.equal((await ctx.post(`/api/games/${id}/score`, { name: '<b>x</b>' })).error, 'nome_invalido');
    assert.equal((await ctx.post(`/api/games/${id}/score`, { name })).status, 200);
  }
  const { top, total } = await (await fetch(`${ctx.base}/api/ranking`)).json();
  assert.equal(total, 3);
  assert.deepEqual(top.map((r) => r.score), top.map((r) => r.score).sort((a, b) => b - a));
  assert.equal(cleanName('  Vó   Maria '), 'Vó Maria');
  assert.equal(cleanName('a'), null);
});

test('conta só partidas ativas', async (t) => {
  const ctx = await boot(t);
  const online = async () => (await (await fetch(`${ctx.base}/api/online`)).json()).online;
  assert.equal(await online(), 0);
  const a = await ctx.post('/api/games');
  await ctx.post('/api/games');
  assert.equal(await online(), 2);
  ctx.clock.ms = 10_000;
  assert.equal((await ctx.post(`/api/games/${a.id}/inputs`, { tick: 500, inputs: [] })).online, 2);
  ctx.clock.ms = 16_000;
  assert.equal(await online(), 1, 'quem parou de jogar sai da contagem');
  await finish(ctx);
  assert.equal(await online(), 0, 'partida terminada não conta');
});

test('cada jogo tem seu ranking e o servidor confere todos', async (t) => {
  const ctx = await boot(t);
  for (const game of Object.keys(GAMES)) {
    const { id, g, last } = await finish(ctx, { score: 1e6 }, game);
    assert.equal(last.over, true, game);
    const saved = await ctx.post(`/api/games/${id}/score`, { name: `Lic ${game}`.slice(0, 14) });
    assert.equal(saved.score, g.score, game);
    assert.equal(saved.total, 1, game);
    const r = await (await fetch(`${ctx.base}/api/ranking?game=${game}`)).json();
    assert.deepEqual(r.top.map((x) => x.name), [`Lic ${game}`.slice(0, 14)]);
  }
  assert.equal((await ctx.post('/api/games', { game: 'constructor' })).error, 'jogo_invalido');
  assert.equal((await fetch(`${ctx.base}/api/ranking?game=x`)).status, 400);
});

test('banco antigo é migrado sem perder pontos', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lic-'));
  const file = path.join(dir, 'r.db');
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    score INTEGER NOT NULL, level INTEGER NOT NULL, won INTEGER NOT NULL, ticks INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO scores (game_id, name, score, level, won, ticks) VALUES ('a', 'Antigo', 500, 2, 0, 99)`);
  db.close();
  const ctx = await boot(t, file);
  t.after(() => new Promise((r) => setTimeout(() => { rmSync(dir, { recursive: true, force: true }); r(); }, 100)));
  assert.equal((await (await fetch(`${ctx.base}/api/ranking`)).json()).top[0].name, 'Antigo');
  assert.equal((await (await fetch(`${ctx.base}/api/ranking?game=cobrinha1`)).json()).total, 0);
});

test('página aponta para arquivos versionados; versão velha nunca é guardada', async (t) => {
  const { base } = await boot(t);
  const page = await fetch(base);
  const html = await page.text();
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const urls = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((m) => m[1])
    .filter((u) => !u.startsWith('/jogo/') && u !== '/site.webmanifest');
  assert.ok(urls.length >= 4);
  for (const u of urls) {
    assert.match(u, /^\/v\/[0-9a-f]{12}\//);
    const r = await fetch(base + u);
    assert.equal(r.status, 200, u);
    assert.match(r.headers.get('cache-control'), /immutable/);
  }
  const old = await fetch(`${base}/v/000000000000/js/main.js`);
  assert.equal(old.headers.get('cache-control'), 'no-store');
  assert.notEqual((await fetch(`${base}/v/000000000000/..%2f..%2fserver.js`)).status, 200);
});

test('ranking geral soma as posições por nome', async (t) => {
  const ctx = await boot(t);
  for (const [game, name] of [['cobrinha1', 'Ana'], ['voador', 'ana'], ['torre', 'Beto']]) {
    const { id } = await finish(ctx, {}, game);
    await ctx.post(`/api/games/${id}/score`, { name });
  }
  const { top } = await (await fetch(`${ctx.base}/api/geral`)).json();
  assert.deepEqual(top.map((p) => [p.name, p.score, p.games]), [['Ana', 20, 2], ['Beto', 10, 1]]);
});

test('buscadores: cada jogo tem página própria, sitemap e robots', async (t) => {
  const { base } = await boot(t);
  const get = async (p) => { const r = await fetch(base + p, { redirect: 'manual' }); return [r.status, await r.text(), r.headers]; };
  const seen = new Set();
  const [, map] = await get('/sitemap.xml');
  for (const p of ['/', ...Object.keys(GAMES).map((g) => `/jogo/${g}`)]) {
    const [status, html] = await get(p);
    assert.equal(status, 200, p);
    const pick = (re) => html.match(re)[1];
    const title = pick(/<title>([^<]+)</), desc = pick(/name="description" content="([^"]+)"/);
    assert.ok(title.length <= 65 && desc.length >= 100 && desc.length <= 165, `${p}: ${title.length}/${desc.length}`);
    assert.equal(pick(/og:title" content="([^"]+)"/), title);
    const url = pick(/rel="canonical" href="([^"]+)"/);
    assert.equal(new URL(url).pathname, p);
    assert.equal(pick(/og:url" content="([^"]+)"/), url);
    assert.ok(map.includes(`<loc>${url}</loc>`), p);
    JSON.parse(pick(/ld\+json">(.+?)<\/script>/));
    seen.add(title).add(desc);
  }
  assert.equal(seen.size, 20);
  assert.match((await get('/robots.txt'))[1], /Sitemap: https:/);
  assert.equal((await get('/jogo/constructor'))[0], 404);
  assert.equal((await get('/index.html'))[0], 301);
  for (const n of ['icone-96.png', 'icone-180.png', 'icone-192.png', 'icone-512.png', 'compartilhar.jpg']) assert.equal((await get(`/assets/${n}`))[0], 200, n);
  assert.match((await get('/site.webmanifest'))[2].get('content-type'), /manifest/);
  assert.match((await fetch(base)).headers.get('content-security-policy'), /manifest-src 'self'/);
});
