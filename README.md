# Deep Space

A browser game about free flight between planets, stars and galaxies, with a second mode about work, trade and fights among the first colonies.

*Made with Claude Opus 5.6*

## Play

**[🕹PLAY NOW🕹](https://captainjns.github.io/deep-space/)**

Open `dist/index.html` with a double click. It is one offline file: no server, no downloads. Chrome, Edge, Firefox or Safari with WebGL2, a mouse and headphones.

The mouse looks around the ship; hold **W** to fly where you look, **S** to brake.

Aim at something, press **F** or the left mouse button to lock it (the right button releases it) and hold **Space** to warp there. **O** holds an orbit, **M** opens the map, **T** adds what you aim at to the route, **R** finds routes, **C** is the photo mode, **H** clears the screen, **P** opens the menu with every other key and the choice of ship.

The line at the top of the screen says where the ship is going. **G** hands the way over to the autopilot; at a station it stops in front of the airlock.

Now and then something happens around the ship: visitors, a giant comet, a collision, the explosion of a star. In Exploration the ship is never harmed. Explosions and collisions can be switched off in the menu, "Events".

Fly low along rings or an accretion disk to glide faster. Pictures from the photo mode are collected in the atlas (**J**, "Atlas") and stay in your browser. The menu, "Saves", copies a link to the place you are at. Some things are not on any map: listen to the music.

### Two modes

The start screen offers two modes with separate progress:

- **Exploration**: the free flight described above. No money, no damage, no enemies.
- **Colonization**: people are settling the Universe, and you work for them. Take quests at stations, earn credits, buy and improve four ships, trade, fight, and found colonies of your own. Fuel, shield and hull matter here, but nobody dies: rescuers tow the ship to a station and leave a bill. The steps of a quest and its clock are on the left. Surveys are done from orbit: the scanned part of the surface is marked on the planet, and at the end comes the verdict.

Extra keys in Colonization:

| Key | What it does |
|---|---|
| **N** | dock at a station, or call the rescuers |
| **X** | pick up, dock or hand over cargo nearby; otherwise the ability of the ship: antenna (Explorer), wormhole (Streamlined), next weapon (Fighter) |
| **1**–**4** | weapon, or band of the antenna |
| **Tab** | next enemy |

On a weak computer choose the preset "Minimum" in the menu.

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
| `src/universe` | seed, generation, real objects, catalog, terrain height function, collision shapes; megastructures (`mega.ts`, solids in `solids.ts`), consequences of events (`fate.ts`), planets without a star (`rogues.ts`), variants for the atlas (`variants.ts`) |
| `src/space` | nested coordinates (universe → galaxy → system → object) |
| `src/flight` | simulation, flight states, approach policy, gliding (`skim.ts`), tuning constants |
| `src/events` | when events happen, shields, visitors, the call of undiscovered structures (`signal.ts`) |
| `src/autopilot`, `src/portals`, `src/navigation` | route following, wormholes, map and route search |
| `src/career` | Colonization: colonies, quests, ships, trade, unions, fights, cargo; every number to tune is in `balance.ts` |
| `src/save` | binary format, save code, autosave, links to places (`link.ts`), pictures of the atlas (`album.ts`) |
| `src/audio` | `themes.ts` (themes of objects, ruins and events), conductor, motifs, instruments, ship sounds; `sampler.ts` and `samples/` play the recordings of the orchestra (see [CREDITS.md](CREDITS.md)) |
| `src/bodies`, `src/render` | shaders for each object type, ships (`ships.ts`), camera, background, post-processing, presets, shader queue (`shaders.ts`), work in portions (`portions.ts`), video memory budget (`vram.ts`), even frame rate (`pace.ts`) |
| `src/ui`, `src/i18n`, `src/input` | interface, languages, keys |
| `src/worker` | background generation of terrain, star fields, galaxy textures and the triangles of megastructures |

The simulation (`universe`, `space`, `flight`, `events`, `career`, `autopilot`, `portals`, `save`) does not import Three.js or audio code, so it runs in the tests without a browser.

## Debug mode

Exists only in local builds; the published game does not contain its code at all.

1. Copy `.env.example` to `.env.local` and remove the `#` before `VITE_DEBUG=1`. The file is ignored by git.
2. Run `npm run dev`, or `npm run build:local` and open `dist-local/index.html`.
3. Press **B** in flight.

The panel lists the nearest megastructures with their design and state, wormholes and planets without a star, and starts any event in the present system. The first jump or event puts the progress aside and stops saving. "Return to my progress" brings everything back; closing the tab does the same. The game is also available in the console as `deepSpace`.

`npm run build` never includes any of this, even with `.env.local` present: `scripts/check-public.mjs` fails the build if it finds a trace. The code is in `src/debug`; everything that refers to it is behind the `__DEBUG__` constant from `vite.config.ts`.

## Common changes

- **How often discoveries occur:** `DISCOVERY_RATE` in `src/universe/system.ts`.
- **How often events occur and in which shares:** `GAP`, `FIRST` (the first event of a new journey) and `SHARES` in `src/events/director.ts`; how long each of them lasts: the constants at the top of `src/universe/fate.ts`.
- **A new design of a megastructure:** its generator in `src/universe/mega.ts`. The picture and the approach boundary are both made from the same solids, so they always match.
- **Travel times:** `src/flight/tuning.ts`.
- **How close the ship may come:** `HULL` in `src/universe/system.ts`, `SKIN` in `src/universe/mega.ts` for structures. Leave `clearance` alone: the orbits are laid out by it.
- **Music of an object:** its themes in `SCORE`, `src/audio/themes.ts`: melody, chords, one-bar patterns, instruments, tempo. The tests check that the melody fits the chords and stays below C6. Afterwards even out the loudness: the comment at `GAIN` tells how. How loud a type is in the game: `WEIGHT` in `src/audio/situation.ts`.
- **A new shader:** list it in `src/render/kinds.ts`, so that it is prepared in the background; until it is ready the object is a plain ball from `src/bodies/simple.ts`.
- **A new ship:** add a model to `src/render/ships.ts` and its name to both languages.
- **A new language:** copy `src/i18n/lang/en.ts`, translate the values. The build fails if a string is missing.
- **Save format:** new data goes into a new tagged section in `src/save/codec.ts`. Codes that start with `DS1-` (before events) must keep loading.
- **World generation:** changing it moves objects in existing saves. Raise `GENERATOR_VERSION` in `src/core/rng.ts`; a snapshot test guards against doing this by accident, and `tests/world-1.0.json` keeps the places of version 1.0.
- **Real objects:** the lists in `src/universe/real.ts` are part of the save format, so only append to them.
