// Fails when the public build contains anything of the debug mode.
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const found = ['__DEBUG__', 'deepSpace', 'KeyB', 'debug-tag', 'Отладка', 'progress is not saved', 'Return to my progress', 'Start an event here', 'Запустить событие'].filter((s) => html.includes(s));
if (found.length) { console.error(`dist/index.html contains traces of the debug mode: ${found.join(', ')}`); process.exit(1); }
console.log('public build: no debug mode inside');
