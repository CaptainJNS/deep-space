# Deep Space

A browser game about free flight between planets, stars and galaxies. `PLAN.en.md` (and `PLAN.md` in Russian) describe what it must do; this file describes how to run and change it.

## Play

Open `dist/index.html` with a double click. It is one offline file: no server, no downloads. Chrome, Edge, Firefox or Safari with WebGL2, a mouse and headphones.

Aim at something, press **F** to lock it and hold **Space** to warp there. **O** holds an orbit, **M** opens the map, **R** finds routes, **P** opens the menu with every other key.

## Develop

```
npm install
npm run dev      # development server
npm test         # simulation, universe and save tests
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
| `src/audio` | conductor, instruments, ship sounds |
| `src/bodies`, `src/render` | shaders for each object type, background, post-processing, presets |
| `src/ui`, `src/i18n`, `src/input` | interface, languages, keys |
| `src/worker` | background generation of terrain, star fields and galaxy textures |

The simulation (`universe`, `space`, `flight`, `autopilot`, `portals`, `save`) does not import Three.js or audio code, so it runs in the tests without a browser.

## Common changes

- **How often discoveries occur:** `DISCOVERY_RATE` in `src/universe/system.ts`.
- **Travel times:** `src/flight/tuning.ts`.
- **A new language:** copy `src/i18n/lang/en.ts`, translate the values. The build fails if a string is missing.
- **World generation:** changing it moves objects in existing saves. Raise `GENERATOR_VERSION` in `src/core/rng.ts`; a snapshot test guards against doing this by accident.
- **Real objects:** the lists in `src/universe/real.ts` are part of the save format, so only append to them.
