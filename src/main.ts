import { Game } from './game';

const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!);
// Lets automated tests and the console reach the game, in local builds only.
if (__DEBUG__) (window as unknown as { deepSpace: Game }).deepSpace = game;
void game.boot();
