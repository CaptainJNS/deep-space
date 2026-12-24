# Deep Space

A browser game about free flight between planets, stars and galaxies.

*Made with Claude Opus 5.6*

## Play

**[🕹PLAY NOW🕹](https://captainjns.github.io/deep-space/)**

Open `dist/index.html` with a double click. It is one offline file: no server, no downloads. Chrome, Edge, Firefox or Safari with WebGL2, a mouse and headphones.

The mouse looks around the ship; hold **W** to fly where you look, **S** to brake.

Aim at something, press **F** or the left mouse button to lock it (the right button releases it) and hold **Space** to warp there. **O** holds an orbit, **M** opens the map, **R** finds routes, **C** is the photo mode, **H** clears the screen, **P** opens the menu with every other key and the choice of ship.

## Develop

```
npm install
npm run dev      # development server
npm test         # simulation, universe, save and music tests
npm run build    # type check, translation check, then dist/index.html
```

## Where things are

| Folder | What it holds |
|---|---|
| `src/universe` | seed, generation, real objects, catalog, terrain height function, collision shapes |
| `src/space` | nested coordinates (universe → galaxy → system → object) |
| `src/flight` | simulation, flight states, approach policy, tuning constants |
| `src/autopilot`, `src/portals`, `src/navigation` | route following, wormholes, map and route search |
| `src/save` | binary format, save code, autosave |
| `src/audio` | `themes.ts` (one theme per kind of object), conductor, motifs, instruments, ship sounds |
| `src/bodies`, `src/render` | shaders for each object type, ships (`ships.ts`), camera, background, post-processing, presets |
| `src/ui`, `src/i18n`, `src/input` | interface, languages, keys |
| `src/worker` | background generation of terrain, star fields and galaxy textures |

The simulation (`universe`, `space`, `flight`, `autopilot`, `portals`, `save`) does not import Three.js or audio code, so it runs in the tests without a browser.

## Debug mode

Exists only in local builds; the published game does not contain its code at all.

1. Copy `.env.example` to `.env.local` and remove the `#` before `VITE_DEBUG=1`. The file is ignored by git.
2. Run `npm run dev`, or `npm run build:local` and open `dist-local/index.html`.
3. Press **B** in flight.

The first jump puts the progress aside and stops saving. "Return to my progress" brings everything back; closing the tab does the same. The game is also available in the console as `deepSpace`.

`npm run build` never includes any of this, even with `.env.local` present: `scripts/check-public.mjs` fails the build if it finds a trace. The code is in `src/debug`; everything that refers to it is behind the `__DEBUG__` constant from `vite.config.ts`.

## Common changes

- **How often discoveries occur:** `DISCOVERY_RATE` in `src/universe/system.ts`.
- **Travel times:** `src/flight/tuning.ts`.
- **Music of an object:** its themes in `SCORE`, `src/audio/themes.ts`: melody, chords, one-bar patterns, instruments, tempo. The tests check that the melody fits the chords and stays below C6. Afterwards even out the loudness: the comment at `GAIN` tells how.
- **A new ship:** add a model to `src/render/ships.ts` and its name to both languages.
- **A new language:** copy `src/i18n/lang/en.ts`, translate the values. The build fails if a string is missing.
- **World generation:** changing it moves objects in existing saves. Raise `GENERATOR_VERSION` in `src/core/rng.ts`; a snapshot test guards against doing this by accident, and `tests/world-1.0.json` keeps the places of version 1.0.
- **Real objects:** the lists in `src/universe/real.ts` are part of the save format, so only append to them.
