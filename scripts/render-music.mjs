// Renders the music of the game without the game, in the installed Google Chrome.
//   node scripts/render-music.mjs record <folder> <kind> [seconds] [section] [--synth]
//   node scripts/render-music.mjs levels [kind ...]   the table GAIN of src/audio/themes.ts
//   node scripts/render-music.mjs parts <kind>      loudness with and without each group of recordings
//   node scripts/render-music.mjs match               the table LEVEL of src/audio/sampler.ts (run it with all LEVEL at 1)
// `--synth`: without the recordings. CHROME=path chooses another browser.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';

const game = path.resolve(import.meta.dirname, '..'), synth = process.argv.includes('--synth'), [mode, ...args] = process.argv.slice(2).filter((a) => a !== '--synth');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bundle = await build({ configFile: false, root: game, logLevel: 'error', define: { __DEBUG__: 'false' }, worker: { format: 'iife' }, build: { write: false, assetsInlineLimit: 1e8, minify: false, lib: { entry: path.join(game, 'scripts/render-music.ts'), formats: ['iife'], name: 'harness' } } });
const js = [bundle].flat()[0].output.find((o) => o.type === 'chunk').code;

/** The page asks for one job after another and sends the answers back. */
const jobs = [], waiting = [];
let finished;
const done = new Promise((resolve) => (finished = resolve));
const server = http.createServer((req, res) => {
  if (req.url === '/') return res.end('<!doctype html><meta charset="utf-8"><script src="/harness.js"></script><script src="/run.js"></script>');
  if (req.url === '/harness.js') return res.end(js);
  if (req.url === '/run.js') return res.end(`(async () => { for (;;) { const job = await (await fetch('/job')).json(); if (!job) break; let answer; try { answer = { ok: await harness[job.call](...job.args) }; } catch (e) { answer = { error: String(e.stack || e) }; } await fetch('/answer', { method: 'POST', body: JSON.stringify(answer) }); } })();`);
  if (req.url === '/job') { const job = jobs.shift(); if (!job) { res.end('null'); return finished(); } waiting.push(job); return res.end(JSON.stringify(job)); }
  if (req.url !== '/answer') { res.statusCode = 404; return res.end(); }
  let body = [];
  req.on('data', (d) => body.push(d));
  req.on('end', () => { const a = JSON.parse(Buffer.concat(body).toString()); const job = waiting.shift(); if (a.error) { console.error(a.error); process.exitCode = 1; } else job.then(a.ok); res.end(); });
});

const add = (call, params, then) => jobs.push({ call, args: params, then });
if (mode === 'record') {
  const [folder, kind, seconds = '30', section = '2'] = args, out = path.resolve(folder), name = `${kind}-${synth ? 'synth' : 'samples'}.mp3`;
  fs.mkdirSync(out, { recursive: true });
  add('record', [kind, 0, { seconds: Number(seconds), section: Number(section), samples: !synth }], (data) => {
    // The level is the one of the game with the music slider at 100%.
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-', '-af', `afade=t=out:st=${seconds - 1.5}:d=1.5`, '-c:a', 'libmp3lame', '-b:a', '192k', path.join(out, name)], { input: Buffer.from(data, 'base64'), maxBuffer: 1e9 });
    console.log(path.join(out, name));
  });
} else if (mode === 'parts') add('parts', [args[0], 0], (r) => console.log(JSON.stringify(r)));
else if (mode === 'match') add('match', [], (r) => console.log(JSON.stringify(r)));
else if (mode === 'levels') {
  // The list of themes is known only in the page: ask for it first.
  const { THEMES } = await listThemes();
  for (const [kind, n] of THEMES) if (!args.length || args.includes(kind)) for (let take = 0; take < n; take++) add('calibrate', [kind, take, !synth], (r) => console.log(`${kind} ${take + 1}: [${r.gain}, ${r.voice}]  was ${r.was} LUFS, melody ${r.balance} dB`));
} else { console.error('record | levels | match | parts <kind>'); process.exit(1); }

/** Kinds and the number of their themes, read from the source. */
async function listThemes() {
  const b = await build({ configFile: false, root: game, logLevel: 'error', build: { write: false, lib: { entry: path.join(game, 'src/audio/themes.ts'), formats: ['es'] } } });
  const code = [b].flat()[0].output[0].code, mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return { THEMES: Object.entries(mod.THEMES).map(([k, all]) => [k, all.length]) };
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-space-render-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
chrome.on('exit', () => finished());
await done;
const gone = new Promise((resolve) => (chrome.exitCode === null && chrome.signalCode === null ? chrome.once('exit', resolve) : resolve()));
chrome.kill();
await gone;
server.closeAllConnections();
server.close();
// Helper processes of Chrome may still write there for a moment; the system empties its temporary folder anyway.
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left behind */ }
