// Desenha a figura de cada cartão com o próprio jogo, simulando alguns segundos de partida.
import { GAMES } from './games.js';
import { MODES } from './modes.js';
import { lic } from './render.js';
import { face } from './render-snake.js';

export async function paintThumbs() {
  await Promise.allSettled([lic.decode(), face.decode()]);
  for (const out of document.querySelectorAll('[data-thumb]')) {
    const name = out.dataset.thumb;
    const { thumb: { ticks, crop, demo }, createRenderer } = MODES[name];
    const stage = document.createElement('canvas');
    stage.className = 'stage';
    document.body.append(stage);
    try {
      const engine = GAMES[name];
      const renderer = createRenderer(stage);
      renderer.reset();
      const g = engine.createGame(7);
      while (g.tick < ticks && !engine.isOver(g)) {
        if (g.phase === 'play') {
          const c = demo(g);
          if (c >= 0 && engine.accepts(g, c)) engine.setDir(g, c);
        }
        engine.step(g);
        // Alguns desenhos têm animação própria (câmera da torre, lado do Lic).
        if (ticks - g.tick < 40) renderer.draw(g);
      }
      const [x, y, w] = crop(g);
      const k = stage.width / 608;
      out.getContext('2d').drawImage(stage, x * k, y * k, w * k, w * 0.75 * k, 0, 0, out.width, out.height);
    } catch (e) {
      console.warn('miniatura', name, e);
    }
    stage.remove();
    await new Promise((r) => setTimeout(r)); // não trava a página
  }
}
