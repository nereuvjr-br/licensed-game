// Desenho dos jogos de ação. Unidades do tabuleiro: 608 x 672.
import * as A from './arcade.js';
import { lic, circle, drawAnt, drawCheese, drawDot, drawJar } from './render.js';
import { face, setup, popper, banner } from './render-snake.js';

const { BW, BH } = A;
const CREAM = '#fff3d6', INK = '#3a1a0c', DOCE = '#c97a2b', WOOD = '#b9793f', WOOD_DARK = '#8a5427';

// ---------- figuras do Lic, com contorno creme ----------
const cache = new Map();
function sprite(img, h, oval) {
  if (!img.complete || !img.naturalWidth) return null;
  const key = `${img.src}:${h}:${oval}`;
  if (cache.has(key)) return cache.get(key);
  const k = 2; // resolução dobrada, para telas nítidas
  const ih = h * k, iw = Math.round((ih * img.naturalWidth) / img.naturalHeight), pad = 5;
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = iw + pad * 2;
    cv.height = ih + pad * 2;
    return [cv, cv.getContext('2d')];
  };
  const [art, a] = make();
  a.imageSmoothingQuality = 'high';
  if (oval) {
    a.beginPath();
    a.ellipse(pad + iw / 2, pad + ih * 0.47, iw / 2, ih / 2, 0, 0, 7);
    a.clip();
  }
  a.drawImage(img, pad, pad, iw, ih);
  const [shape, s] = make();
  s.drawImage(art, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = CREAM;
  s.fillRect(0, 0, shape.width, shape.height);
  const [out, c] = make();
  for (let i = 0; i < 16; i++) c.drawImage(shape, Math.cos((i * Math.PI) / 8) * 4, Math.sin((i * Math.PI) / 8) * 4);
  c.drawImage(art, 0, 0);
  const made = { cv: out, w: out.width / k, h: out.height / k };
  cache.set(key, made);
  return made;
}
function drawSprite(c, img, h, x, y, { flip = 1, turn = 0, sx = 1, sy = 1, oval = false } = {}) {
  const s = sprite(img, h, oval);
  if (!s) return;
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(flip * sx, sy);
  c.drawImage(s.cv, -s.w / 2, -s.h / 2, s.w, s.h);
  c.restore();
}
// A arte original corre para a esquerda.
export const drawBody = (c, h, x, y, o) => drawSprite(c, lic, h, x, y, o);
export const drawFace = (c, h, x, y, o) => drawSprite(c, face, h, x, y, { ...o, oval: true });

const rect = (c, color, x, y, w, h, r = 0) => {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
function sky(c, stops) {
  const g = c.createLinearGradient(0, 0, 0, BH);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  c.fillStyle = g;
  c.fillRect(0, 0, BW, BH);
}
function hills(c, color, base, size, shift) {
  c.fillStyle = color;
  c.beginPath();
  const step = size * 2.1;
  for (let x = -((shift % step) + step); x < BW + step * 2; x += step) c.ellipse(x, base, size * 1.35, size * 0.62, 0, Math.PI, 0);
  c.fill();
  c.fillRect(0, base - 1, BW, BH - base + 1);
}
function cloud(c, x, y, s, color) {
  c.fillStyle = color;
  c.beginPath();
  for (const [dx, dy, r] of [[-26, 4, 16], [0, -6, 24], [27, 4, 18]]) { c.moveTo(x + dx * s + r * s, y + dy * s); c.arc(x + dx * s, y + dy * s, r * s, 0, 7); }
  c.rect(x - 28 * s, y + 4 * s, 57 * s, 16 * s);
  c.fill();
}
const ant = (c, x, y, id, scale, tick, dir = 2) => {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  drawAnt(c, 0, 0, { id, dir, state: 'roam', scared: false, moving: true }, tick, 999);
  c.restore();
};
// Toalha xadrez, usada como chão e mesa.
function cloth(c, y, h) {
  rect(c, '#f7ead0', 0, y, BW, h);
  c.fillStyle = 'rgb(201 54 35 / .55)';
  for (let x = 0; x < BW; x += 38) c.fillRect(x, y, 19, h);
  for (let j = 0; j < h; j += 38) c.fillRect(0, y + j, BW, 19);
  rect(c, 'rgb(58 26 12 / .35)', 0, y, BW, 4);
}
// Colher de pau vertical: a concha fica na ponta (y = tip), o cabo sai para fora da tela.
export function drawSpoon(c, x, tip, end, w = 62) {
  const dir = end > tip ? 1 : -1;
  const len = Math.abs(end - tip);
  c.save();
  c.translate(x, tip);
  c.scale(1, dir);
  rect(c, INK, -w * 0.26 - 3, 40, w * 0.52 + 6, len);
  rect(c, WOOD, -w * 0.26, 40, w * 0.52, len);
  rect(c, 'rgb(255 255 255 / .18)', -w * 0.17, 60, 5, len);
  c.fillStyle = INK;
  c.beginPath(); c.roundRect(-w / 2 - 3, -3, w + 6, 84, 30); c.fill();
  c.fillStyle = WOOD;
  c.beginPath(); c.roundRect(-w / 2, 0, w, 78, 28); c.fill();
  c.fillStyle = WOOD_DARK;
  c.beginPath(); c.roundRect(-w / 2 + 9, 8, w - 18, 58, 22); c.fill();
  c.fillStyle = DOCE;
  c.beginPath(); c.roundRect(-w / 2 + 12, 12, w - 24, 46, 18); c.fill();
  c.fillStyle = '#f6cd8b';
  c.beginPath(); c.ellipse(-w * 0.13, 24, 6, 9, 0.4, 0, 7); c.fill();
  c.restore();
}

// y: altura do título e do aviso de início, onde não cobrem nada importante.
function scene(paint, title, y = 190) {
  return (canvas) => {
    const view = setup(canvas);
    const { c } = view;
    const pops = popper(c, CREAM);
    const own = {};
    return {
      reset() { view.fit(); pops.reset(); for (const k in own) delete own[k]; },
      pop: pops.pop,
      draw(g) {
        c.setTransform(view.scale, 0, 0, view.scale, 0, 0);
        c.save();
        c.beginPath();
        c.rect(0, 0, BW, BH);
        c.clip();
        paint(c, g, own);
        pops.draw();
        banner(c, g, title(g), y, y + 48);
        c.restore();
      },
    };
  };
}
const spin = (g) => (g.phase === 'dying' ? (1 - g.timer / 130) * Math.PI * 4 : g.phase === 'over' ? Math.PI : 0);

// ---------- Chuva de Doce ----------
export const chuvaRenderer = scene((c, g, own) => {
  sky(c, ['#27477a', '#4d7aa8', '#e8b777']);
  for (let i = 0; i < 4; i++) cloud(c, ((i * 190 + g.tick * (0.12 + i * 0.05)) % (BW + 160)) - 80, 60 + (i % 2) * 62, 1.1 + (i % 3) * 0.2, 'rgb(255 243 214 / .28)');
  hills(c, '#5f8a4e', 600, 150, 60);
  hills(c, '#467240', 625, 110, 0);
  cloth(c, A.GROUND, BH - A.GROUND);
  for (const it of g.items) {
    if (it.k === 'dot') drawDot(c, it.x, it.y, 2);
    else if (it.k === 'jar') drawJar(c, it.x, it.y, 1.35);
    else if (it.k === 'cheese') drawCheese(c, it.x, it.y, 1.4);
    else {
      // Folhinha de paraquedas, para a formiga se destacar dos doces.
      c.strokeStyle = 'rgb(58 26 12 / .6)';
      c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(it.x - 20, it.y - 30); c.lineTo(it.x, it.y - 6); c.lineTo(it.x + 20, it.y - 30); c.stroke();
      c.fillStyle = '#2f5d34';
      c.beginPath(); c.ellipse(it.x, it.y - 30, 23, 13, 0, Math.PI, 0); c.fill();
      ant(c, it.x, it.y, 0, 1.25, g.tick);
    }
  }
  const dx = g.m.x - (own.x ?? g.m.x);
  own.x = g.m.x;
  if (dx) own.flip = dx < 0 ? 1 : -1;
  const run = dx && g.phase === 'play' ? Math.sin(g.tick * 0.4) : 0;
  drawBody(c, 104, g.m.x, A.GROUND - 48 - Math.abs(run) * 6, { flip: own.flip ?? 1, turn: run * 0.07 + spin(g) });
}, () => 'Chuva de Doce');

// ---------- Lic Voador ----------
export const voadorRenderer = scene((c, g) => {
  const d = g.dist;
  sky(c, ['#2f8f9d', '#7cc4bd', '#f6dfa6']);
  for (let i = 0; i < 4; i++) cloud(c, BW + 80 - ((d * 0.25 + i * 210) % (BW + 200)), 90 + (i * 71) % 170, 1 + (i % 2) * 0.4, 'rgb(255 255 255 / .55)');
  hills(c, '#79b37c', A.FLY.floor - 30, 170, d * 0.35);
  hills(c, '#5a9a63', A.FLY.floor, 110, d * 0.6);
  for (const p of g.pipes) {
    drawSpoon(c, p.x, p.mid - p.gap / 2, -90, A.FLY.width);
    drawSpoon(c, p.x, p.mid + p.gap / 2, BH + 40, A.FLY.width);
    if (p.dot) drawDot(c, p.x, p.mid + p.off, 2 + Math.sin(g.tick * 0.12) * 0.15);
  }
  c.save();
  c.translate(-(d % 38), 0);
  c.fillStyle = '#f7ead0';
  c.fillRect(0, A.FLY.floor, BW + 40, BH);
  c.fillStyle = '#d58675';
  for (let x = 0; x < BW + 40; x += 38) c.fillRect(x, A.FLY.floor, 19, BH);
  c.restore();
  rect(c, INK, 0, A.FLY.floor, BW, 4);

  const bob = g.phase === 'ready' ? Math.sin(g.tick * 0.08) * 8 : 0;
  const turn = g.phase === 'dying' || g.phase === 'over' ? 1.4 : Math.max(-0.45, Math.min(1, g.vy * 0.07));
  // Capa: a mesma toalha xadrez da mesa.
  c.save();
  c.translate(A.FLY.x, g.y + bob);
  c.rotate(turn);
  const flap = Math.sin(g.tick * 0.35) * 6;
  c.fillStyle = CREAM;
  c.beginPath(); c.moveTo(-8, 8); c.quadraticCurveTo(-34, 6 + flap, -62, 14 + flap); c.lineTo(-54, 38 - flap); c.quadraticCurveTo(-24, 34, 4, 28); c.fill();
  c.fillStyle = '#c93623';
  c.beginPath(); c.moveTo(-8, 11); c.quadraticCurveTo(-34, 10 + flap, -57, 17 + flap); c.lineTo(-51, 34 - flap); c.quadraticCurveTo(-24, 30, 2, 25); c.fill();
  c.restore();
  drawFace(c, 60, A.FLY.x, g.y + bob, { flip: -1, turn: turn * 0.6 });
}, () => 'Lic Voador', 390);

// ---------- Corrida do Lic ----------
export const corridaRenderer = scene((c, g) => {
  const d = g.dist, { x, ground } = A.RUN;
  sky(c, ['#5b2a55', '#c4564c', '#f3a64f', '#ffe0a0']);
  circle(c, 440, 330, 74, '#ffe9b0');
  hills(c, '#8c4a4c', 470, 190, d * 0.08);
  hills(c, '#6d3b40', 510, 130, d * 0.2);
  // Cerca da fazenda
  c.fillStyle = '#4a2a2b';
  for (let i = -((d * 0.55) % 70); i < BW; i += 70) c.fillRect(i, 462, 9, 78);
  c.fillRect(0, 476, BW, 8);
  c.fillRect(0, 504, BW, 8);
  rect(c, '#5d7a35', 0, ground, BW, BH - ground);
  rect(c, '#86a34a', 0, ground, BW, 12);
  c.fillStyle = '#4c652b';
  for (let i = -(d % 90); i < BW + 90; i += 90) { c.fillRect(i, ground + 34, 34, 5); c.fillRect(i + 44, ground + 78, 24, 5); }

  for (const s of g.dots) drawDot(c, s.x, ground - s.y, 1.8);
  for (const o of g.obs) {
    if (o.k === 'fly') {
      const y = ground - o.y - o.h / 2, wing = Math.sin(g.tick * 0.9) * 0.5;
      for (const s of [-1, 1]) {
        c.fillStyle = 'rgb(255 255 255 / .75)';
        c.beginPath(); c.ellipse(o.x + 4, y - 14, 8, 19, s * (0.7 + wing), 0, 7); c.fill();
      }
      ant(c, o.x, y, 3, 1.3, g.tick, 1);
    } else if (o.k === 'pan') {
      rect(c, INK, o.x - 21, ground - 50, 42, 50, 6);
      rect(c, '#8b98a5', o.x - 18, ground - 47, 36, 45, 5);
      rect(c, '#5f6c79', o.x - 18, ground - 18, 36, 16, 5);
      rect(c, '#c4ced8', o.x - 13, ground - 42, 5, 32, 2);
      rect(c, INK, o.x - 25, ground - 56, 50, 9, 4);
      rect(c, DOCE, o.x - 19, ground - 58, 38, 6, 3);
    } else {
      const parts = o.k === 'hills' ? [-20, 20] : [0];
      for (const p of parts) {
        c.fillStyle = INK;
        c.beginPath(); c.moveTo(o.x + p - 28, ground + 2); c.quadraticCurveTo(o.x + p - 12, ground - 47, o.x + p, ground - 47); c.quadraticCurveTo(o.x + p + 12, ground - 47, o.x + p + 28, ground + 2); c.fill();
        c.fillStyle = '#a5562c';
        c.beginPath(); c.moveTo(o.x + p - 24, ground); c.quadraticCurveTo(o.x + p - 11, ground - 43, o.x + p, ground - 43); c.quadraticCurveTo(o.x + p + 11, ground - 43, o.x + p + 24, ground); c.fill();
        c.fillStyle = INK;
        c.beginPath(); c.ellipse(o.x + p, ground - 12, 7, 9, 0, 0, 7); c.fill();
        ant(c, o.x + p, ground - 46, 0, 0.7, g.tick, 0);
      }
    }
  }
  const run = g.phase === 'play' && g.y === 0 ? Math.sin(g.tick * 0.45) : 0;
  c.fillStyle = 'rgb(0 0 0 / .25)';
  c.beginPath(); c.ellipse(x, ground + 5, 34 - g.y * 0.1, 6, 0, 0, 7); c.fill();
  drawBody(c, 92, x, ground - 44 - g.y - Math.abs(run) * 5, { flip: -1, turn: run * 0.07 + (g.y > 0 ? -g.vy * 0.015 : 0) + spin(g) });
}, () => 'Corrida do Lic');

// ---------- Quebra-Potes ----------
function brick(c, x, y, v, row) {
  const w = A.BRICK.w - 4, h = A.BRICK.h - 4;
  const jam = ['#c97a2b', '#a9551e', '#d99a45', '#8f3f22'][row % 4];
  rect(c, INK, x, y, w, h, 7);
  rect(c, jam, x + 2, y + 2, w - 4, h - 4, 6);
  rect(c, v > 1 ? '#c93623' : CREAM, x + 2, y + 2, w - 4, 8, 4);
  if (v > 1) { rect(c, CREAM, x + 8, y + 2, 5, 8); rect(c, CREAM, x + 22, y + 2, 5, 8); rect(c, CREAM, x + 36, y + 2, 5, 8); }
  rect(c, 'rgb(255 255 255 / .35)', x + 6, y + 13, 4, h - 18, 2);
  rect(c, 'rgb(255 243 214 / .85)', x + 15, y + 14, w - 24, 9, 2);
}
export const quebraRenderer = scene((c, g, own) => {
  sky(c, ['#1f3f6e', '#16305a']);
  c.strokeStyle = 'rgb(255 255 255 / .05)';
  c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i <= BW; i += 76) { c.moveTo(i, 0); c.lineTo(i, BH); }
  for (let j = 0; j <= BH; j += 56) { c.moveTo(0, j); c.lineTo(BW, j); }
  c.stroke();
  g.bricks.forEach((v, i) => {
    if (v) brick(c, A.BRICK.left + (i % 11) * A.BRICK.w + 2, A.BRICK.top + Math.floor(i / 11) * A.BRICK.h + 2, v, Math.floor(i / 11));
  });
  for (const d of g.drops) {
    circle(c, d.x, d.y, 21, 'rgb(255 243 214 / .22)');
    if (d.k === 'cheese') drawCheese(c, d.x, d.y, 1.1); else drawJar(c, d.x, d.y, 1.05);
  }
  const half = A.paddleHalf(g), y = A.PADDLE_Y;
  own.half = (own.half ?? half) + (half - (own.half ?? half)) * 0.2;
  // A bandeja é uma tábua de madeira, com o Lic segurando por baixo.
  drawFace(c, 62, g.m.x, y + 38, { turn: spin(g) });
  rect(c, INK, g.m.x - own.half - 3, y - 3, own.half * 2 + 6, 20, 10);
  rect(c, WOOD, g.m.x - own.half, y, own.half * 2, 14, 7);
  rect(c, 'rgb(255 255 255 / .3)', g.m.x - own.half + 8, y + 2, own.half * 2 - 16, 3, 2);
  const balls = g.balls.length || g.phase === 'play' || g.phase === 'dying' || g.phase === 'over' ? g.balls : [{ x: g.m.x, y: y - 14 }];
  for (const b of balls) {
    circle(c, b.x, b.y, A.BALL + 2.5, INK);
    circle(c, b.x, b.y, A.BALL, '#f0a94a');
    circle(c, b.x - 3, b.y - 3, 3, '#fff0c9');
  }
}, (g) => A.quebraName(g), 430);

// ---------- Torre de Potes ----------
function crate(c, x, y, w, shade) {
  const h = A.FLOOR_H;
  const jam = ['#c97a2b', '#a9551e', '#d99a45'][shade % 3];
  rect(c, INK, x, y, w, h, 6);
  if (w < 8) return;
  rect(c, jam, x + 3, y + 9, w - 6, h - 12, 5);
  rect(c, 'rgb(255 243 214 / .9)', x + 3, y + 21, w - 6, 13);
  rect(c, '#c93623', x + 1, y + 1, w - 2, 11, 4);
  c.fillStyle = CREAM;
  for (let i = x + 8; i < x + w - 10; i += 18) c.fillRect(i, y + 2, 8, 9);
  if (w > 26) rect(c, 'rgb(255 255 255 / .4)', x + 8, y + 15, 4, h - 22, 2);
}
export const torreRenderer = scene((c, g, own) => {
  const h = A.FLOOR_H;
  own.floors = (own.floors ?? g.floors) + (g.floors - (own.floors ?? g.floors)) * 0.15;
  const cam = own.floors * h;
  const night = Math.min(1, g.floors / 40);
  sky(c, night < 0.5 ? ['#3a6a8f', '#e79a6a', '#f8d89a'] : ['#1a1536', '#4b2a5c', '#b0587a']);
  if (night >= 0.5) for (let i = 0; i < 40; i++) circle(c, (i * 151) % BW, (i * 89 + cam * 0.1) % 420, 1.5, 'rgb(255 255 255 / .7)');
  for (let i = 0; i < 4; i++) cloud(c, ((i * 187 + g.tick * 0.2) % (BW + 160)) - 80, ((i * 173 + cam * 0.35) % (BH + 120)) - 60, 1.2, 'rgb(255 255 255 / .3)');

  const base = 470; // topo da torre fica sempre perto daqui
  const tableY = base + h + Math.min(cam, 2000);
  if (tableY < BH) cloth(c, tableY, BH - tableY + 40);
  const n = g.stack.length;
  const topY = base - (g.floors - own.floors) * h;
  for (let i = 0; i < n; i++) {
    const s = g.stack[i];
    const y = topY + (n - 1 - i) * h;
    if (y < BH) crate(c, s.x, y, s.w, g.floors - (n - 1 - i));
  }
  if (g.cut && g.tick - g.cut.tick < 60) {
    const t = g.tick - g.cut.tick;
    c.save();
    c.translate(g.cut.x + g.cut.w / 2 + g.cut.dir * t * 1.6, topY + h / 2 + t * t * 0.18);
    c.rotate(g.cut.dir * t * 0.05);
    crate(c, -g.cut.w / 2, -h / 2, g.cut.w, g.floors);
    c.restore();
  }
  const { cur } = g;
  const from = 250, to = topY - h;
  const fell = g.phase === 'dying' ? 260 + (130 - g.timer) * 9 : 0;
  const y = cur.fall ? from + (to - from) * Math.min(1, cur.fall / A.FALL) ** 2 + fell : from;
  crate(c, cur.x, y, cur.w, g.floors + 1);
  const cx = cur.x + cur.w / 2;
  // O Lic leva o próximo pote pendurado numa corda.
  c.strokeStyle = CREAM;
  c.lineWidth = 3;
  if (!cur.fall) {
    c.beginPath(); c.moveTo(cx, 176); c.lineTo(cur.x + 10, from); c.moveTo(cx, 176); c.lineTo(cur.x + cur.w - 10, from); c.stroke();
  }
  drawBody(c, 112, cx, 132, { flip: cur.dir > 0 ? -1 : 1, turn: Math.sin(g.tick * 0.12) * 0.06 });
  if (g.combo > 1) {
    c.fillStyle = '#ffd48a';
    c.font = '26px Chango, "Arial Black", sans-serif';
    c.textAlign = 'center';
    c.fillText(`Perfeito x${g.combo}`, BW / 2, 38);
  }
}, () => 'Torre de Potes', 348);

// ---------- Invasão das Formigas ----------
export const invasaoRenderer = scene((c, g) => {
  sky(c, ['#10142e', '#1d2a45', '#2c4a3f']);
  for (let i = 0; i < 60; i++) circle(c, (i * 137 + 20) % BW, (i * 71) % 520, i % 5 ? 1.2 : 2.2, `rgb(255 243 214 / ${0.35 + 0.3 * Math.sin(g.tick * 0.03 + i)})`);
  hills(c, '#1f3a2c', BH - 24, 120, 40);
  if (g.queen) {
    ant(c, g.queen.x, 44, 4, 1.9, g.tick, g.queen.v > 0 ? 3 : 1);
    c.fillStyle = '#f7b32b';
    c.beginPath(); const qx = g.queen.x + (g.queen.v > 0 ? 14 : -14); c.moveTo(qx - 11, 28); c.lineTo(qx - 11, 12); c.lineTo(qx - 4, 20); c.lineTo(qx, 10); c.lineTo(qx + 4, 20); c.lineTo(qx + 11, 12); c.lineTo(qx + 11, 28); c.fill();
  }
  for (const a of g.ants) ant(c, A.antX(g, a), A.antY(g, a), [0, 1, 3, 2, 5][a.r], 1.2, g.tick + a.c * 5, 2);
  A.SHIELD.xs.forEach((x, k) => {
    const hp = g.shields[k];
    if (hp <= 0) return;
    drawJar(c, x, A.SHIELD.y, 2.3);
    // Rachaduras conforme apanha
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.beginPath();
    for (let i = 0; i < 6 - hp; i++) { const sx = x - 18 + ((i * 17) % 38), sy = A.SHIELD.y - 16 + ((i * 13) % 34); c.moveTo(sx, sy); c.lineTo(sx + 6, sy + 7); c.lineTo(sx + 1, sy + 13); }
    c.stroke();
  });
  for (const s of g.shots) drawDot(c, s.x, s.y, 1.4);
  for (const s of g.acid) {
    c.fillStyle = '#b8f04a';
    c.beginPath(); c.ellipse(s.x, s.y, 4.5, 10, 0, 0, 7); c.fill();
    c.fillStyle = '#f3ffd0';
    c.beginPath(); c.ellipse(s.x, s.y + 3, 2, 4, 0, 0, 7); c.fill();
  }
  const blink = g.phase === 'dying' && (g.timer >> 3) & 1;
  if (!blink) drawBody(c, 84, g.m.x, A.SHIP_Y, { turn: g.phase === 'dying' ? Math.sin(g.timer * 0.5) * 0.3 : 0 });
}, (g) => `Onda ${g.level + 1}`, 390);
