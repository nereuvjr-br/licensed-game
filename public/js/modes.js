// O que muda na tela de um jogo para o outro.
import { LEVELS } from './levels.js';
import { V1, V2 } from './snake.js';
import { chuvaMult, quebra, quebraName, runMeters, invasao } from './arcade.js';
import { createRenderer, drawAnt, drawDot, drawJar, drawCheese, THEMES } from './render.js';
import * as R from './render-arcade.js';
import { createLcdRenderer, createColorRenderer, drawPixelDot, LCD, SNAKE_THEMES } from './render-snake.js';

const doces = (n) => (n === 1 ? '1 doce' : `${n} doces`);

const drawFoe = (id) => (c, x, y, s) => {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  drawAnt(c, 0, 0, { id, dir: 2, state: 'roam', scared: false, moving: false }, 0, 999);
  c.restore();
};

const DIR_HINT = ['Use as setas ou WASD. P pausa.', 'Use o direcional ou deslize o dedo.'];
const MOVE_HINT = ['Use as setas ou mexa o mouse. P pausa.', 'Arraste o dedo para os lados.'];
const TAP_HINT = ['Use a barra de espaço ou clique. P pausa.', 'Toque em qualquer lugar da tela.'];

// input: 'dir' (4 direções), 'move' (para os lados) ou 'tap' (um toque).
// thumb: quantos ticks simular e que pedaço do tabuleiro (x, y, largura) mostrar no cartão.
export const MODES = {
  labirinto: {
    input: 'dir',
    hint: DIR_HINT,
    thumb: { ticks: 300, crop: () => [130, 330, 350], demo: () => 1 },
    title: 'Labirinto',
    about: 'Coma todo o doce de leite do mapa e fuja das formigas.',
    legend: [
      [drawDot, 1.7, 'Doce de leite', '10'],
      [drawJar, 1, 'Pote: formigas fogem', '50'],
      [drawCheese, 1.1, 'Queijo', '300+'],
    ],
    createRenderer,
    hud: (g) => [`Fase ${g.level + 1} de ${LEVELS.length}`, LEVELS[g.level].name, THEMES[g.level].floor],
    summary: (g) => (g.phase === 'win'
      ? `Você limpou as ${LEVELS.length} fases.`
      : `Você chegou à fase ${g.level + 1}: ${LEVELS[g.level].name}.`),
  },
  cobrinha1: {
    input: 'dir',
    hint: DIR_HINT,
    thumb: { ticks: 118, crop: () => [200, 215, 270], demo: () => -1 },
    title: 'Cobrinha 1',
    about: 'O Lic cresce a cada doce. Não bata na parede nem em você mesmo.',
    legend: [[drawPixelDot, 1, 'Doce de leite, por nível', '10 a 90']],
    createRenderer: createLcdRenderer,
    hud: (g) => [`Nível ${g.level + 1} de ${V1.levels.length}`, doces(g.eaten), LCD.page],
    summary: (g) => `Você comeu ${doces(g.eaten)} e chegou ao nível ${g.level + 1}.`,
  },
  cobrinha2: {
    input: 'dir',
    hint: DIR_HINT,
    thumb: { ticks: 118, crop: () => [200, 215, 270], demo: () => -1 },
    title: 'Cobrinha 2',
    about: 'Agora dá para atravessar as bordas. Coma 15 doces para passar de fase.',
    legend: [
      [drawDot, 1.7, 'Doce de leite, por fase', '10 a 60'],
      [drawJar, 1, 'Pote: some em 7 segundos', 'até 270'],
    ],
    createRenderer: createColorRenderer,
    hud: (g) => [
      `Fase ${g.level + 1} de ${V2.levels.length}`,
      `${V2.levels[g.level].name} ${g.eaten}/${V2.goal}`,
      SNAKE_THEMES[g.level].floor,
    ],
    summary: (g) => (g.phase === 'win'
      ? `Você passou pelas ${V2.levels.length} fases.`
      : `Você chegou à fase ${g.level + 1}: ${V2.levels[g.level].name}.`),
  },
  chuva: {
    title: 'Chuva de Doce',
    input: 'move',
    hint: MOVE_HINT,
    thumb: { ticks: 900, crop: () => [24, 235, 540], demo: (g) => { const i = g.items.find((d) => d.k !== 'ant' && d.y > 150); return i ? 10 + Math.floor(i.x / 8) : -1; } },
    about: 'Pegue os doces que caem e desvie das formigas de paraquedas.',
    legend: [
      [drawDot, 1.7, 'Doce de leite', '10'],
      [drawJar, 1, 'Pote', '50'],
      [drawCheese, 1.1, 'Queijo', '100'],
      [drawFoe(0), 1, '10 seguidos sem perder', 'até x5'],
    ],
    createRenderer: R.chuvaRenderer,
    hud: (g) => [`Nível ${g.level + 1} de 10`, chuvaMult(g) > 1 ? `${doces(g.caught)} x${chuvaMult(g)}` : doces(g.caught), '#1c3252'],
    summary: (g) => `Você pegou ${doces(g.caught)} e chegou ao nível ${g.level + 1}.`,
  },
  voador: {
    title: 'Lic Voador',
    input: 'tap',
    action: 'Voar',
    hint: TAP_HINT,
    thumb: { ticks: 420, crop: (g) => [60, Math.min(Math.max(g.y - 150, 0), 350), 420], demo: (g) => { const p = g.pipes.find((q) => q.x > 115); return g.y + g.vy * 2 > (p ? p.mid + 24 : 280) && g.vy > -1 ? 0 : -1; } },
    about: 'Cada toque é um pulo. Passe no meio das colheres de pau.',
    legend: [
      [drawDot, 1.7, 'Doce de leite', '10'],
      [(c, x) => { c.save(); c.translate(x, 2); c.scale(0.36, 0.36); R.drawSpoon(c, 0, 0, 90); c.restore(); }, 1, 'Colher que passou', '20'],
    ],
    createRenderer: R.voadorRenderer,
    hud: (g) => [`Nível ${g.level + 1} de 10`, g.passed === 1 ? '1 colher' : `${g.passed} colheres`, '#1d5560'],
    summary: (g) => (g.passed ? `Você passou por ${g.passed === 1 ? '1 colher' : `${g.passed} colheres`}.` : 'A primeira colher levou a melhor.'),
  },
  corrida: {
    title: 'Corrida do Lic',
    input: 'tap',
    action: 'Pular',
    hint: ['Barra de espaço ou clique. Segure para pular mais alto.', 'Toque para pular. Segure para ir mais alto.'],
    thumb: { ticks: 230, crop: () => [30, 330, 340], demo: () => -1 },
    about: 'O Lic não para! Pule formigueiros e panelas, e passe por baixo das que voam.',
    legend: [
      [drawDot, 1.7, 'Doce de leite', '10'],
      [drawFoe(3), 1, 'Voadora: não pule', ''],
    ],
    createRenderer: R.corridaRenderer,
    hud: (g) => [`Ritmo ${g.level + 1}`, `${runMeters(g)} m`, '#3b1c38'],
    summary: (g) => `Você correu ${runMeters(g)} metros.`,
  },
  quebra: {
    title: 'Quebra-Potes',
    input: 'move',
    hint: MOVE_HINT,
    thumb: { ticks: 700, crop: () => [0, 90, 608], demo: (g) => (g.balls[0] ? 10 + Math.max(0, Math.min(75, Math.floor((g.balls[0].x + 20) / 8))) : -1) },
    about: 'Rebata a bolinha de doce com a tábua e quebre todos os potes.',
    legend: [
      [drawDot, 1.7, 'Pote quebrado, por fase', '10 a 80'],
      [drawJar, 1, 'Pote que cai: 3 bolinhas', '50'],
      [drawCheese, 1.1, 'Queijo: tábua maior', '50'],
    ],
    createRenderer: R.quebraRenderer,
    hud: (g) => [`Fase ${g.level + 1} de ${quebra.levels}`, quebraName(g), '#122748'],
    winTitle: 'Lic quebrou tudo!',
    summary: (g) => (g.phase === 'win' ? `Você limpou as ${quebra.levels} fases.` : `Você chegou à fase ${g.level + 1}: ${quebraName(g)}.`),
  },
  torre: {
    title: 'Torre de Potes',
    input: 'tap',
    action: 'Soltar',
    hint: TAP_HINT,
    thumb: { ticks: 1000, crop: () => [44, 70, 540], demo: (g) => (!g.cur.fall && Math.abs(g.cur.x - g.stack.at(-1).x) < 16 ? 0 : -1) },
    about: 'Solte o pote bem em cima do outro. O que sobra para fora cai.',
    legend: [
      [drawJar, 1, 'Pote empilhado', '10'],
      [drawJar, 1, 'Encaixe perfeito', '20 a 110'],
    ],
    createRenderer: R.torreRenderer,
    hud: (g) => [`Nível ${g.level + 1} de 13`, g.floors === 1 ? '1 pote' : `${g.floors} potes`, '#2a3350'],
    summary: (g) => `Sua torre ficou com ${g.floors === 1 ? '1 pote' : `${g.floors} potes`}.`,
  },
  invasao: {
    title: 'Invasão das Formigas',
    input: 'move',
    hint: ['Use as setas ou mexa o mouse. O tiro sai sozinho.', 'Arraste o dedo. O tiro sai sozinho.'],
    thumb: { ticks: 420, crop: () => [0, 200, 608], demo: () => -1 },
    about: 'Atire doce de leite nas formigas antes que elas cheguem no Lic.',
    legend: [
      [drawFoe(0), 1, 'Formiga, por fileira', '10 a 50'],
      [drawFoe(4), 1.2, 'Rainha', '150+'],
      [drawJar, 1, 'Pote: protege do ácido', ''],
    ],
    createRenderer: R.invasaoRenderer,
    hud: (g) => [`Onda ${g.level + 1} de ${invasao.levels}`, g.ants.length === 1 ? '1 formiga' : `${g.ants.length} formigas`, '#0c1024'],
    winTitle: 'Lic venceu a invasão!',
    summary: (g) => (g.phase === 'win' ? `Você segurou as ${invasao.levels} ondas.` : `Você chegou à onda ${g.level + 1}.`),
  },
};
