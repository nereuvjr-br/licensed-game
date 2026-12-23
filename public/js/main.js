import { TPS } from './engine.js';
import { GAMES, DEFAULT_GAME } from './games.js';
import { MODES } from './modes.js';
import { call, createLink } from './net.js';
import { BW, RELEASE, TARGET, TARGET_STEP } from './arcade.js';
import { sfx, unlock, toggleMute, isMuted } from './sound.js';

const $ = (id) => document.getElementById(id);
const FACE = new URL('../assets/lic-rosto.webp', import.meta.url).href;
const PAUSE_BUDGET_MS = 90_000;
const STEP_MS = 1000 / TPS;
const KEYS = {
  ArrowUp: 0, KeyW: 0, ArrowLeft: 1, KeyA: 1, ArrowDown: 2, KeyS: 2, ArrowRight: 3, KeyD: 3,
};
const fmt = (n) => n.toLocaleString('pt-BR');
const renderers = {};

let mode = DEFAULT_GAME, engine = null, renderer = null;
let g = null, link = null, gameId = null;
let running = false, paused = false, keys = [];
let lastFlush = 0, general = false;
let padFinger = null, padDir = -1;
let last = 0, acc = 0, startedAt = 0, frame = 0, pauseTimer = 0;
const shown = {};

// ---------- telas ----------
function show(name) {
  for (const s of ['home', 'pause', 'end']) $(s).hidden = s !== name;
  $('game').hidden = name === 'home';
}

function rankRow(r, position, me) {
  const li = document.createElement('li');
  if (me) li.className = 'me';
  const pos = document.createElement('span');
  const name = document.createElement('span');
  const score = document.createElement('b');
  pos.textContent = `${position}º`;
  name.textContent = r.name;
  score.textContent = fmt(r.score);
  li.append(pos, name, score);
  return li;
}

// ---------- escolha do jogo ----------
function pickMode(name) {
  mode = Object.hasOwn(MODES, name) ? name : DEFAULT_GAME;
  const m = MODES[mode];
  try { localStorage.setItem('jogo', mode); } catch { /* sem armazenamento */ }
  for (const r of document.querySelectorAll('[name=mode]')) r.checked = r.value === mode;
  $('about').textContent = m.about;
  $('gameTitle').textContent = $('playName').textContent = m.title;
  $('preview').src = document.querySelector(`[name=mode][value=${mode}] + span img`).src;
  [$('hintMouse').textContent, $('hintTouch').textContent] = m.hint;
  $('homeMsg').textContent = '';
  $('legend').replaceChildren(...m.legend.map(([draw, scale, label, points]) => {
    const li = document.createElement('li');
    const cv = document.createElement('canvas');
    const span = document.createElement('span');
    const b = document.createElement('b');
    cv.width = cv.height = 68;
    const c = cv.getContext('2d');
    c.scale(2, 2);
    draw(c, 17, 18, scale);
    b.textContent = points;
    span.append(label, b);
    li.append(cv, span);
    return li;
  }));
}

async function goHome() {
  show('home');
  document.body.style.backgroundColor = '';
  $('playBtn').focus({ preventScroll: true });
  refreshOnline();
  loadRanking();
}

async function loadRanking() {
  try {
    const asked = general ? 'geral' : mode;
    $('rankTitle').textContent = general ? 'Ranking geral' : 'Ranking';
    $('rankNote').hidden = !general;
    $('legend').hidden = general;
    $('tabGame').setAttribute('aria-pressed', String(!general));
    $('tabAll').setAttribute('aria-pressed', String(general));
    const { top } = await call(general ? '/api/geral' : `/api/ranking?game=${mode}`);
    if (asked !== (general ? 'geral' : mode)) return;
    $('homeRank').replaceChildren(...top.map((r, i) => rankRow(r, i + 1)));
    $('homeEmpty').hidden = top.length > 0;
  } catch {
    $('homeMsg').textContent = 'Não consegui carregar o ranking. O servidor está ligado?';
  }
}

// ---------- partida ----------
async function start() {
  unlock();
  const buttons = [$('playBtn'), $('againBtn')];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const { id, seed } = await call('/api/games', { game: mode });
    link?.stop();
    gameId = id;
    engine = GAMES[mode];
    renderer = renderers[mode] ??= MODES[mode].createRenderer($('board'));
    g = engine.createGame(seed);
    link = createLink(id, g, (msg) => { $('net').textContent = msg; }, showPing, showOnline);
    keys = [];
    held.length = 0;
    drag = null;
    lastFlush = 0;
    $('game').dataset.input = MODES[mode].input;
    $('tapLabel').textContent = MODES[mode].action ?? '';
    paused = false;
    running = true;
    acc = 0;
    startedAt = last = performance.now();
    for (const k in shown) delete shown[k];
    $('net').textContent = '';
    showPing(null);
    renderer.reset();
    show('game');
    document.activeElement?.blur();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  } catch (e) {
    const msg = e.code === 'muitas_requisicoes'
      ? 'Muitas partidas seguidas. Espere um minuto.'
      : 'Não consegui iniciar a partida. Tente de novo.';
    $('homeMsg').textContent = msg;
    $('endMsg').textContent = msg;
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

function loop(now) {
  if (!running || paused) return;
  acc += Math.min(Math.max(now - last, 0), 500);
  last = now;
  while (acc >= STEP_MS && !engine.isOver(g)) {
    acc -= STEP_MS;
    // Uma tecla por tick, na ordem em que foram apertadas.
    let pressed = false, moved = false;
    while (keys.length && !pressed) {
      const dir = keys.shift();
      if (!engine.accepts(g, dir)) continue;
      link.record(dir);
      engine.setDir(g, dir);
      pressed = true;
      moved = dir >= TARGET;
    }
    const phase = g.phase;
    engine.step(g);
    // A tecla vai na hora; é ela que mede a resposta. Arrastar gera dezenas de posições por segundo, então vai em grupos.
    if (pressed && now - lastFlush > (moved ? 250 : 60)) { lastFlush = now; link.flush(); }
    if (MODES[mode].input === 'dir' && phase !== 'ready' && g.phase === 'ready') { keys = []; padDir = -1; }
    for (const e of g.events) {
      sfx[e.t]?.();
      if (e.n) renderer.pop(e.x, e.y, e.n);
    }
  }
  renderer.draw(g);
  hud();
  if (engine.isOver(g)) finish();
  else frame = requestAnimationFrame(loop);
}

// Ida e volta da tecla até o servidor.
function showPing(ms) {
  $('ping').textContent = ms === null ? 'Resposta: … ms' : `Resposta: ${ms} ms`;
  $('ping').dataset.level = ms === null ? '' : ms < 100 ? 'good' : ms < 250 ? 'fair' : 'slow';
}

function showOnline(n) {
  const text = (k) => (k === 1 ? '1 pessoa jogando' : `${k} pessoas jogando`);
  $('online').textContent = text(Math.max(1, n)); // quem lê isto está jogando
  $('homeOnline').textContent = n === 0 ? 'Ninguém jogando. O doce está sozinho!' : `${text(n)} agora`;
}

async function refreshOnline() {
  if ($('home').hidden || document.hidden) return;
  try { showOnline((await call('/api/online')).online); } catch { /* tenta de novo no próximo ciclo */ }
}
setInterval(refreshOnline, 5000);

function hud() {
  if (shown.score !== g.score) $('score').textContent = fmt(shown.score = g.score);
  const [label, name, floor] = MODES[mode].hud(g);
  if (shown.label !== label) $('levelNo').textContent = shown.label = label;
  if (shown.name !== name) $('levelName').textContent = shown.name = name;
  if (shown.floor !== floor) document.body.style.backgroundColor = shown.floor = floor;
  if (shown.lives !== g.lives) {
    shown.lives = g.lives;
    $('lives').replaceChildren(...Array.from({ length: g.lives }, () => {
      const i = new Image();
      i.src = FACE;
      i.alt = '';
      return i;
    }));
    $('lives').setAttribute('aria-label', `${g.lives} vidas`);
  }
}

// Mudar o tamanho apaga o tabuleiro. Com a partida parada, ninguém mais o desenharia.
new ResizeObserver(() => requestAnimationFrame(() => {
  if (g && $('board').clientWidth && (paused || !running)) renderer.draw(g);
})).observe($('board'));

// ---------- pausa ----------
const pauseLeft = () => PAUSE_BUDGET_MS - (performance.now() - startedAt - g.tick * STEP_MS);

function pause(quitting = false) {
  if (!running || paused) return;
  paused = true;
  letGo();
  $('pauseTitle').textContent = quitting ? 'Já vai embora?' : 'Pausa pro docinho';
  $('quitWarn').hidden = !quitting;
  cancelAnimationFrame(frame);
  show('pause');
  const tick = () => { $('pauseLeft').textContent = Math.max(0, Math.floor(pauseLeft() / 1000)); };
  tick();
  pauseTimer = setInterval(tick, 250);
  $('resumeBtn').focus();
}

function resume() {
  if (!paused) return;
  clearInterval(pauseTimer);
  paused = false;
  show('game');
  document.activeElement?.blur();
  last = performance.now();
  acc = 0;
  frame = requestAnimationFrame(loop);
}

function leave() {
  if (!paused) return;
  clearInterval(pauseTimer);
  link.stop();
  running = paused = false;
  gameId = null;
  goHome();
}

// ---------- fim ----------
async function finish() {
  running = false;
  const id = gameId;
  $('endTitle').textContent = g.phase === 'win' ? MODES[mode].winTitle ?? 'Lic comeu tudo!' : 'PERDEU, CANALHA!!!';
  const { jokes } = MODES[mode];
  $('endJoke').textContent = g.phase === 'win' ? 'O médico pediu demissão, e o Lic perguntou se tinha mais.' : jokes[Math.floor(Math.random() * jokes.length)];
  $('endScore').textContent = fmt(g.score);
  $('endMsg').textContent = 'Conferindo sua pontuação…';
  $('nameForm').hidden = true;
  $('endRank').hidden = true;
  await new Promise((r) => setTimeout(r, 500));
  show('end');
  const { final, dead } = await link.settle();
  if (id !== gameId || $('end').hidden) return;
  if (final) {
    $('endScore').textContent = fmt(final.score);
    $('endMsg').textContent = MODES[mode].summary(g);
    $('nameForm').hidden = false;
    $('name').focus();
  } else {
    $('endMsg').textContent = dead === 'pausa_demais'
      ? 'O tempo de pausa passou do limite, então esta partida não entra no ranking.'
      : 'O servidor não conseguiu conferir esta partida, então ela não entra no ranking.';
  }
}

$('nameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    const r = await call(`/api/games/${gameId}/score`, { name: $('name').value });
    $('nameForm').hidden = true;
    $('endMsg').textContent = `${r.name}, você ficou em ${r.position}º de ${r.total}.`;
    const rows = r.top.map((t, i) => rankRow(t, i + 1, t.id === r.id));
    if (r.position > r.top.length) {
      const mine = rankRow(r, r.position, true);
      mine.classList.add('gap');
      rows.push(mine);
    }
    $('endRank').replaceChildren(...rows);
    $('endRank').hidden = false;
    $('againBtn').focus();
  } catch (err) {
    $('endMsg').textContent = err.code === 'nome_invalido'
      ? 'Use de 2 a 14 letras ou números no nome.'
      : 'Não consegui salvar. Tente de novo.';
  } finally {
    btn.disabled = false;
  }
});

// ---------- controles ----------
const held = []; // teclas de lado que estão apertadas, na ordem
let drag = null; // dedo ou botão do mouse, nos jogos de arrastar e de tocar

function press(dir) {
  const { input } = MODES[mode];
  // Só a posição mais recente do dedo interessa.
  if (dir >= TARGET && keys.at(-1) >= TARGET) keys[keys.length - 1] = dir;
  else if (keys.length < (input === 'dir' ? 4 : 16)) keys.push(dir);
}
function moveTo(x) {
  press(TARGET + Math.floor(Math.min(Math.max(x, 0), BW - 1) / TARGET_STEP));
}
function letGo() {
  if (MODES[mode].input === 'dir') return;
  if (held.length || drag) press(RELEASE);
  held.length = 0;
  drag = null;
  $('pad').classList.remove('down');
}

addEventListener('keydown', (e) => {
  if (!running || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) (paused ? resume : pause)();
  } else if (!paused) {
    const { input } = MODES[mode];
    const dir = KEYS[e.code];
    if (input === 'tap') {
      if (e.code !== 'Space' && dir !== 0) return;
      e.preventDefault();
      if (!e.repeat) { held.push(e.code); press(0); }
    } else if (dir !== undefined) {
      e.preventDefault();
      if (input === 'dir') press(dir);
      else if (dir % 2 && !e.repeat) { held.push(e.code); press(dir); }
    }
  }
});
addEventListener('keyup', (e) => {
  const i = held.indexOf(e.code);
  if (i < 0) return;
  held.splice(i, 1);
  if (!held.length) press(RELEASE);
  else if (MODES[mode].input === 'move') press(KEYS[held.at(-1)]); // volta para a que ainda está apertada
});

// Direcional: vale a posição do dedo em relação ao centro, então dá para escorregar entre os lados.

function movePad(e) {
  const box = $('pad').firstElementChild.getBoundingClientRect();
  const dx = e.clientX - (box.left + box.width / 2), dy = e.clientY - (box.top + box.height / 2);
  if (Math.hypot(dx, dy) < 12) return;
  const across = Math.abs(dx) > Math.abs(dy);
  // Perto da diagonal mantém a direção atual, para o dedo não ficar "tremendo" entre duas.
  if (padDir >= 0 && Math.abs(Math.abs(dx) - Math.abs(dy)) < 8) return;
  const dir = across ? (dx < 0 ? 1 : 3) : (dy < 0 ? 0 : 2);
  if (dir === padDir) return;
  lightPad(dir);
  if (running && !paused) press(dir);
}
function lightPad(dir) {
  padDir = dir;
  for (const p of $('pad').querySelectorAll('[data-dir]')) p.classList.toggle('on', Number(p.dataset.dir) === dir);
}
$('pad').addEventListener('pointerdown', (e) => {
  if (MODES[mode].input !== 'dir') return;
  e.stopPropagation();
  padFinger = e.pointerId;
  padDir = -1;
  $('pad').setPointerCapture(e.pointerId);
  movePad(e);
});
$('pad').addEventListener('pointermove', (e) => { if (e.pointerId === padFinger) movePad(e); });
for (const ev of ['pointerup', 'pointercancel']) {
  $('pad').addEventListener(ev, (e) => { if (e.pointerId === padFinger) { padFinger = null; lightPad(-1); } });
}

let touch = null;
$('game').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || !running || paused) return;
  const { input } = MODES[mode];
  if (input === 'dir') { touch = { x: e.clientX, y: e.clientY }; return; }
  if (drag && drag.id !== e.pointerId && input === 'move') return;
  drag = { id: e.pointerId, x: e.clientX, at: g.m?.x ?? 0 };
  $('pad').classList.add('down');
  if (input === 'tap') press(0);
});
// Arrastar vale em qualquer lugar da tela e é relativo: o Lic anda junto com o dedo, um pouco mais rápido.
addEventListener('pointermove', (e) => {
  if (!running || paused || MODES[mode].input !== 'move') return;
  const box = $('board').getBoundingClientRect();
  if (e.pointerType === 'mouse') {
    if (!held.length) moveTo(((e.clientX - box.left) / box.width) * BW);
  } else if (drag?.id === e.pointerId) {
    drag.at = Math.min(Math.max(drag.at + ((e.clientX - drag.x) / box.width) * BW * 1.4, 0), BW - 1);
    drag.x = e.clientX;
    moveTo(drag.at);
  }
});
for (const ev of ['pointerup', 'pointercancel']) {
  addEventListener(ev, (e) => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    $('pad').classList.remove('down');
    if (MODES[mode].input === 'tap') press(RELEASE);
  });
}
addEventListener('pointermove', (e) => {
  if (!touch || !running || paused) return;
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.hypot(dx, dy) < 22) return;
  press(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : (dy < 0 ? 0 : 2));
  touch = { x: e.clientX, y: e.clientY };
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { touch = null; });

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

const muteLabel = () => {
  $('muteBtn').classList.toggle('off', isMuted());
  $('muteBtn').setAttribute('aria-label', isMuted() ? 'Ligar o som' : 'Desligar o som');
};
$('muteBtn').addEventListener('click', (e) => { toggleMute(); muteLabel(); e.currentTarget.blur(); });
$('pauseBtn').addEventListener('click', () => pause());
$('quitBtn').addEventListener('click', () => pause(true));
$('leaveBtn').addEventListener('click', leave);
$('resumeBtn').addEventListener('click', resume);
$('playBtn').addEventListener('click', start);
$('againBtn').addEventListener('click', start);
$('homeBtn').addEventListener('click', () => { gameId = null; goHome(); });

for (const r of document.querySelectorAll('[name=mode]')) {
  r.addEventListener('change', () => { general = false; pickMode(r.value); loadRanking(); history.replaceState(null, '', `/jogo/${mode}`); });
}
for (const [id, all] of [['tabGame', false], ['tabAll', true]]) {
  $(id).addEventListener('click', () => { general = all; loadRanking(); });
}
// ---------- contribuição ----------
// Os dados vêm de public/pix/, criado por tools/pix.py. Sem essa pasta, o botão não aparece.
(async () => {
  const at = (f) => new URL(`../pix/${f}`, import.meta.url).href;
  try {
    const r = await fetch(at('pix.json'));
    if (!r.ok) return;
    const p = await r.json();
    $('pixKey').textContent = p.key;
    $('pixName').textContent = p.name;
    $('pixBank').textContent = p.bank;
    $('pixCode').value = p.code;
    $('pixQr').src = at('qr.svg');
    $('pixBtn').hidden = false;
  } catch { /* segue sem o botão */ }
})();
const pixHelp = $('pixMsg').textContent;
$('pixBtn').addEventListener('click', () => { $('pixMsg').textContent = pixHelp; $('pix').showModal(); });
$('pixClose').addEventListener('click', () => $('pix').close());
$('pix').addEventListener('click', (e) => { if (e.target === $('pix')) $('pix').close(); }); // toque fora
$('pixCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('pixCode').value);
    $('pixMsg').textContent = 'Código copiado. Agora é só colar no app do banco.';
  } catch {
    $('pixCode').select();
    $('pixMsg').textContent = 'Não consegui copiar sozinho. O código está selecionado, é só copiar.';
  }
});

let saved = null;
try { saved = localStorage.getItem('jogo'); } catch { /* sem armazenamento */ }
// Quem chega por /jogo/<nome> já encontra esse jogo escolhido.
pickMode(location.pathname.match(/^\/jogo\/(\w+)$/)?.[1] ?? saved);
muteLabel();
goHome();
