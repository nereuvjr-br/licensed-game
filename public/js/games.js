// Jogos disponíveis. O servidor e o navegador usam esta mesma lista.
import * as maze from './engine.js';
import { snake1, snake2 } from './snake.js';
import { chuva, voador, corrida, quebra, torre, invasao } from './arcade.js';

export const GAMES = {
  labirinto: maze, cobrinha1: snake1, cobrinha2: snake2, chuva, voador, corrida, quebra, torre, invasao,
};
export const DEFAULT_GAME = 'labirinto';
