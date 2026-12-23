// Refaz as imagens dos cartões (public/assets/jogos) jogando alguns segundos de cada jogo.
// Uso: node tools/miniaturas.mjs e abrir http://localhost:3100 até aparecer "Pronto".
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.js': 'text/javascript', '.webp': 'image/webp' };

async function client() {
  const { GAMES } = await import('/js/games.js');
  const { MODES } = await import('/js/modes.js');
  const { lic } = await import('/js/render.js');
  const { face } = await import('/js/render-snake.js');
  await Promise.all([lic.decode(), face.decode()]);
  const to = (x) => 10 + Math.max(0, Math.min(75, Math.floor(x / 8)));
  const chase = (g) => { // cobrinha: vai atrás do doce
    if (g.queue.length) return -1;
    const x = g.body[0] % 19, y = Math.floor(g.body[0] / 19), fx = g.food % 19, fy = Math.floor(g.food / 19);
    const want = fx > x ? 3 : fx < x ? 1 : fy < y ? 0 : 2;
    return want === ((g.dir + 2) & 3) ? (want % 2 ? 0 : 1) : want;
  };
  // ticks simulados, recorte [x, y, largura] e quem joga.
  const SCENES = {
    labirinto: [300, () => [130, 330, 350], () => 1],
    cobrinha1: [900, (g) => near(g, 420), chase],
    cobrinha2: [900, (g) => near(g, 420), chase],
    chuva: [1500, () => [0, 288, 608], (g) => { const i = g.items.find((d) => d.k !== 'ant' && d.y > 150); return i ? to(i.x) : -1; }],
    voador: [470, () => [0, 110, 608], (g) => { const p = g.pipes.find((q) => q.x > 115); return g.y + g.vy * 2 > (p ? p.mid + 24 : 280) && g.vy > -1 ? 0 : -1; }],
    corrida: [262, () => [0, 270, 520], (g) => (g.tick > 236 ? 0 : -1)],
    quebra: [420, () => [0, 288, 608], (g) => (g.balls[0] ? to(g.balls[0].x + 20) : -1), 4],
    torre: [760, () => [-60, 72, 728], (g) => (!g.cur.fall && Math.abs(g.cur.x - g.stack.at(-1).x) < 13 ? 0 : -1)],
    invasao: [1000, () => [0, 288, 608], () => to(40)],
  };
  const near = (g, w) => {
    const x = (g.body[0] % 19) * 32, y = Math.floor(g.body[0] / 19) * 32;
    return [Math.min(Math.max(x - w / 2, 0), 608 - w), Math.min(Math.max(y - w * 0.31, 0), 672 - w / 1.6), w];
  };
  const stage = document.querySelector('#stage'), log = document.querySelector('p');
  for (const [name, [ticks, crop, bot, level]] of Object.entries(SCENES)) {
    const engine = GAMES[name], renderer = MODES[name].createRenderer(stage);
    renderer.reset();
    let g;
    for (let seed = 7; seed < 60; seed++) { // procura uma partida sem morte no caminho
      g = engine.createGame(seed);
      if (level) Object.assign(g, { level: level - 1, phase: 'clear', timer: 1 });
      while (g.tick < ticks && !['dying', 'over'].includes(g.phase)) {
        if (g.phase === 'play') { const c = bot(g); if (c >= 0 && engine.accepts(g, c)) engine.setDir(g, c); }
        engine.step(g);
        if (ticks - g.tick < 40) renderer.draw(g);
      }
      if (g.phase === 'play') break;
    }
    const [x, y, w] = crop(g), k = stage.width / 608;
    const out = document.createElement('canvas');
    out.width = 640; out.height = 400;
    const c = out.getContext('2d'), s = 640 / w;
    c.imageSmoothingQuality = 'high';
    if (w > 608) { // completa os lados com a cor da borda
      c.drawImage(stage, 0, y * k, 1, (w / 1.6) * k, 0, 0, 320, 400);
      c.drawImage(stage, stage.width - 1, y * k, 1, (w / 1.6) * k, 320, 0, 320, 400);
      c.drawImage(stage, 0, y * k, stage.width, (w / 1.6) * k, -x * s, 0, 608 * s, 400);
    } else c.drawImage(stage, x * k, y * k, w * k, (w / 1.6) * k, 0, 0, 640, 400);
    const blob = await new Promise((r) => out.toBlob(r, 'image/webp', 0.84));
    await fetch(`/salvar/${name}`, { method: 'POST', body: blob });
    document.body.append(out);
    log.textContent = `${name}: ${g.phase}, ${Math.round(blob.size / 1024)} KB`;
  }
  log.textContent = 'Pronto';
}

const PAGE = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#fff}canvas{width:300px;margin:4px}#stage{position:fixed;left:-9999px;width:1216px;aspect-ratio:19/21}</style><canvas id="stage"></canvas><p></p><script type="module">(${client})()</script>`;

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const save = req.method === 'POST' && pathname.match(/^\/salvar\/([a-z0-9]+)$/);
  try {
    if (save) {
      const parts = [];
      for await (const p of req) parts.push(p);
      await writeFile(path.join(PUBLIC, 'assets/jogos', `${save[1]}.webp`), Buffer.concat(parts));
      return res.end();
    }
    if (pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE);
    const file = path.join(PUBLIC, pathname);
    if (!file.startsWith(PUBLIC)) throw new Error('fora');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
  } catch { res.writeHead(404).end(); }
}).listen(3100, '127.0.0.1', () => console.log('Abra http://localhost:3100'));
