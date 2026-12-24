import { Game } from './game';

const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!);
// Lets automated tests reach the game; nothing in the game depends on it.
(window as unknown as { deepSpace: Game }).deepSpace = game;
void game.boot();
