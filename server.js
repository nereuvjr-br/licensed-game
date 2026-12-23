import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { TPS } from './public/js/engine.js';
import { GAMES, DEFAULT_GAME } from './public/js/games.js';
import { INFO } from './public/js/info.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');

// Endereço público, usado no que os buscadores e as redes sociais leem.
const HTML_SITE = 'https://licensed.nereujr.com.br'; // o que está escrito no index.html
const SITE = (process.env.SITE_URL || HTML_SITE).replace(/\/+$/, '');

const AHEAD_TICKS = 60; // folga para oscilação de rede
const PAUSE_BUDGET_S = 95; // o cliente mostra 90 s; o resto é folga
const MAX_CHUNK = 600;
const CLAIM_MS = 15 * 60_000;
const MAX_GAMES = 5000;
const ONLINE_MS = 15_000; // sem jogadas novas por esse tempo (pausa, aba fechada), sai da contagem

const NOTHING = 'Não tem nada aqui. O Lic já comeu.';
const MIME = {
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; manifest-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

// Impressão digital de public/. Entra no endereço dos arquivos (/v/<versão>/js/...), então uma
// publicação nova nunca mistura a página nova com JavaScript antigo guardado no navegador ou na Cloudflare.
function fingerprint() {
  const hash = createHash('sha256');
  const files = readdirSync(PUBLIC, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath, f.name)).sort();
  for (const f of files) hash.update(path.relative(PUBLIC, f)).update(readFileSync(f));
  return hash.digest('hex').slice(0, 12);
}
const BUILD = fingerprint();
const version = () => (process.env.NODE_ENV === 'production' ? BUILD : fingerprint());

// A mesma página, com título, descrição e endereço próprios quando é a de um jogo.
function pageFor(html, game) {
  const base = html.replaceAll(HTML_SITE, SITE)
    .replace(/(href|src)="\/(?=js\/|assets\/|style\.css)/g, `$1="/v/${version()}/`);
  if (!game) return base;
  const { title, about, seo } = INFO[game];
  const full = `${title}: jogue grátis online | Doce do Lic`;
  return base
    .replace(/<title>[^<]*/, `<title>${full}`)
    .replace(/((?:property|name)="og:title" content=")[^"]*/, `$1${full}`)
    .replace(/(name="description" content=")[^"]*/, `$1${seo}`)
    .replace(/(property="og:description" content=")[^"]*/, `$1${seo}`)
    .replace(/(rel="canonical" href=")[^"]*/, `$1${SITE}/jogo/${game}`)
    .replace(/(property="og:url" content=")[^"]*/, `$1${SITE}/jogo/${game}`)
    .replace('<h2 id="gameTitle">', `<h2 id="gameTitle">${title}`)
    .replace('<p id="about">', `<p id="about">${about}`);
}
const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...Object.keys(GAMES).map((g) => `/jogo/${g}`)].map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}
</urlset>
`;

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{N} _.-]{2,14}$/u.test(name) && /[\p{L}\p{N}]/u.test(name) ? name : null;
}

export function createApp({ dbPath, now = () => performance.now(), trustProxy = false }) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      score INTEGER NOT NULL,
      level INTEGER NOT NULL,
      won INTEGER NOT NULL,
      ticks INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  // Bancos criados antes da cobrinha não têm a coluna do jogo.
  if (!db.prepare('PRAGMA table_info(scores)').all().some((c) => c.name === 'game')) {
    db.exec(`ALTER TABLE scores ADD COLUMN game TEXT NOT NULL DEFAULT '${DEFAULT_GAME}'`);
  }
  db.exec(`
    DROP INDEX IF EXISTS scores_rank;
    CREATE INDEX IF NOT EXISTS scores_game_rank ON scores (game, score DESC, id ASC);
  `);
  const insert = db.prepare('INSERT INTO scores (game, game_id, name, score, level, won, ticks) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const top = db.prepare('SELECT id, name, score, level, won FROM scores WHERE game = ? ORDER BY score DESC, id ASC LIMIT 10');
  const count = db.prepare('SELECT COUNT(*) AS n FROM scores WHERE game = ?');
  const best = db.prepare('SELECT name, MAX(score) AS s FROM scores WHERE game = ? GROUP BY name ORDER BY s DESC, MIN(id) ASC LIMIT 100');
  const above = db.prepare('SELECT COUNT(*) AS n FROM scores WHERE game = ? AND (score > ? OR (score = ? AND id < ?))');

  const games = new Map();
  const hits = new Map();

  function limit(ip, kind, max) {
    const key = `${kind}:${ip}`;
    const minute = Math.floor(now() / 60_000);
    const h = hits.get(key);
    if (!h || h.minute !== minute) hits.set(key, { minute, n: 1 });
    else if (++h.n > max) throw new ApiError(429, 'muitas_requisicoes');
  }

  const sweep = setInterval(() => {
    const t = now();
    const minute = Math.floor(t / 60_000);
    for (const [k, h] of hits) if (h.minute < minute) hits.delete(k);
    for (const [id, s] of games) if (t - s.seen > CLAIM_MS) games.delete(id);
  }, 60_000);
  sweep.unref();

  function online() {
    const t = now();
    let n = 0;
    for (const s of games.values()) if (!s.invalid && !s.engine.isOver(s.g) && t - s.seen < ONLINE_MS) n++;
    return n;
  }

  function getGame(id) {
    const s = games.get(id);
    if (!s) throw new ApiError(404, 'partida_nao_encontrada');
    if (s.invalid) throw new ApiError(409, s.invalid);
    return s;
  }

  function gameName(raw) {
    const name = raw ?? DEFAULT_GAME;
    if (typeof name !== 'string' || !Object.hasOwn(GAMES, name)) throw new ApiError(400, 'jogo_invalido');
    return name;
  }

  function reject(s, reason) {
    s.invalid = reason;
    throw new ApiError(409, reason);
  }

  const api = {
    'GET /api/ranking': (_, __, ___, query) => {
      const game = gameName(query.get('game'));
      return { top: top.all(game), total: count.get(game).n };
    },

    // Soma de todos os jogos: 10 pontos para o 1º lugar, 9 para o 2º... contando só o melhor resultado de cada nome.
    'GET /api/geral': () => {
      const people = new Map();
      for (const game of Object.keys(GAMES)) {
        const seen = new Set();
        for (const { name } of best.all(game)) {
          const key = name.toLocaleLowerCase('pt-BR');
          if (seen.has(key)) continue;
          const p = people.get(key) ?? { name, score: 0, games: 0 };
          p.score += 10 - seen.size;
          p.games++;
          people.set(key, p);
          seen.add(key);
          if (seen.size === 10) break;
        }
      }
      return { top: [...people.values()].sort((a, b) => b.score - a.score || b.games - a.games).slice(0, 10) };
    },

    'GET /api/online': () => ({ online: online() }),

    'POST /api/games': (_, body, ip) => {
      const game = gameName(body.game);
      limit(ip, 'start', 30);
      if (games.size >= MAX_GAMES) throw new ApiError(503, 'servidor_cheio');
      const id = randomUUID();
      const seed = randomInt(0, 2 ** 31);
      games.set(id, { game, engine: GAMES[game], g: GAMES[game].createGame(seed), start: now(), seen: now(), invalid: null });
      return { id, seed };
    },

    // O cliente só manda QUAIS TECLAS apertou e em que tick. Nunca manda pontos.
    'POST /api/games/:id/inputs': (id, body) => {
      const s = getGame(id);
      const { g, engine } = s;
      const { isOver, setDir, step } = engine;
      const { tick, inputs } = body;
      if (!Number.isSafeInteger(tick) || tick < 0 || !Array.isArray(inputs)) throw new ApiError(400, 'dados_invalidos');
      // Reenvio de um pacote que já chegou: o passado não pode ser reescrito.
      if (tick > g.tick && !isOver(g)) {
        const elapsed = ((now() - s.start) / 1000) * TPS;
        if (tick - g.tick > MAX_CHUNK || inputs.length > tick - g.tick) throw new ApiError(400, 'dados_invalidos');
        let prev = g.tick - 1;
        for (const it of inputs) {
          if (!Array.isArray(it) || it.length !== 2) throw new ApiError(400, 'dados_invalidos');
          const [t, d] = it;
          if (!Number.isInteger(t) || t <= prev || t >= tick || !Number.isInteger(d) || d < 0 || d > (engine.maxInput ?? 3)) {
            throw new ApiError(400, 'dados_invalidos');
          }
          prev = t;
        }
        if (tick > elapsed + AHEAD_TICKS) reject(s, 'rapido_demais');
        if (elapsed - tick > PAUSE_BUDGET_S * TPS) reject(s, 'pausa_demais');
        let i = 0;
        while (g.tick < tick && !isOver(g)) {
          if (i < inputs.length && inputs[i][0] === g.tick) setDir(g, inputs[i++][1]);
          step(g);
        }
        s.seen = now();
      }
      return { tick: g.tick, over: isOver(g), score: g.score, level: g.level + 1, won: g.phase === 'win', online: online() };
    },

    'POST /api/games/:id/score': (id, body) => {
      const s = getGame(id);
      const { g, game } = s;
      if (!s.engine.isOver(g)) throw new ApiError(409, 'partida_em_andamento');
      const name = cleanName(body.name);
      if (!name) throw new ApiError(400, 'nome_invalido');
      const won = g.phase === 'win' ? 1 : 0;
      const row = Number(insert.run(game, id, name, g.score, g.level + 1, won, g.tick).lastInsertRowid);
      games.delete(id);
      return {
        id: row, name, score: g.score, level: g.level + 1, won,
        position: above.get(game, g.score, g.score, row).n + 1,
        total: count.get(game).n, top: top.all(game),
      };
    },
  };

  async function readBody(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ApiError(415, 'use_json');
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > 16_384) throw new ApiError(413, 'grande_demais');
      parts.push(c);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* tratado abaixo */ }
    if (!body || typeof body !== 'object') throw new ApiError(400, 'json_invalido');
    return body;
  }

  function send(res, status, type, data, extra = {}) {
    res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
    res.end(data);
  }

  async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Método não permitido');
    if (trustProxy && req.headers['x-forwarded-proto'] === 'http') {
      return send(res, 301, 'text/plain', '', { Location: SITE + encodeURI(pathname) });
    }
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain; charset=utf-8', `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);
    if (pathname === '/sitemap.xml') return send(res, 200, 'application/xml; charset=utf-8', sitemap());
    if (pathname === '/index.html') return send(res, 301, 'text/plain', '', { Location: '/' });
    const game = pathname.match(/^\/jogo\/(\w+)$/)?.[1];
    if (pathname === '/' || (game && Object.hasOwn(GAMES, game))) {
      const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
      return send(res, 200, MIME['.html'], pageFor(html, game), { 'Cache-Control': 'no-store' });
    }
    const v = pathname.match(/^\/v\/([0-9a-f]{12})(\/.+)$/);
    const file = path.join(PUBLIC, v ? v[2] : pathname);
    const cache = v && v[1] === version() ? 'public, max-age=31536000, immutable' : 'no-store';
    const type = MIME[path.extname(file).toLowerCase()];
    if (!file.startsWith(PUBLIC + path.sep) || !type) return send(res, 404, MIME['.txt'], NOTHING);
    try {
      send(res, 200, type, await readFile(file), { 'Cache-Control': cache });
    } catch {
      send(res, 404, MIME['.txt'], NOTHING);
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      let pathname, query;
      try {
        const url = new URL(req.url, 'http://x');
        pathname = decodeURIComponent(url.pathname);
        query = url.searchParams;
      }
      catch { throw new ApiError(400, 'url_invalida'); }
      if (pathname.includes('\0')) throw new ApiError(400, 'url_invalida');
      if (!pathname.startsWith('/api/')) return await serveStatic(req, res, pathname);

      const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
      limit(ip, 'api', 3000);
      const m = pathname.match(/^\/api\/games\/([0-9a-f-]{36})\/(inputs|score)$/);
      const route = api[`${req.method} ${m ? `/api/games/:id/${m[2]}` : pathname}`];
      if (!route) throw new ApiError(404, 'rota_nao_encontrada');
      const body = req.method === 'POST' ? await readBody(req) : null;
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify(route(m?.[1], body, ip, query)));
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e);
      if (res.headersSent) return res.end();
      const err = e instanceof ApiError ? e : new ApiError(500, 'erro_interno');
      send(res, err.status, 'application/json; charset=utf-8', JSON.stringify({ error: err.code }));
    }
  });
  server.on('close', () => { clearInterval(sweep); db.close(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  const port = Number(process.env.PORT) || 3000;
  createApp({ dbPath: path.join(ROOT, 'data', 'ranking.db'), trustProxy: process.env.TRUST_PROXY === '1' })
    .listen(port, () => console.log(`Jogo no ar: http://localhost:${port}`));
}
