# Deep Space

A browser game about free flight between planets, stars and galaxies.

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

## Common changes

- **How often discoveries occur:** `DISCOVERY_RATE` in `src/universe/system.ts`.
- **Travel times:** `src/flight/tuning.ts`.
- **Music of an object:** its entry in `THEMES`, `src/audio/themes.ts`: chords, one-bar patterns, instruments, tempo.
- **A new ship:** add a model to `src/render/ships.ts` and its name to both languages.
- **A new language:** copy `src/i18n/lang/en.ts`, translate the values. The build fails if a string is missing.
- **World generation:** changing it moves objects in existing saves. Raise `GENERATOR_VERSION` in `src/core/rng.ts`; a snapshot test guards against doing this by accident, and `tests/world-1.0.json` keeps the places of version 1.0.
- **Real objects:** the lists in `src/universe/real.ts` are part of the save format, so only append to them.
