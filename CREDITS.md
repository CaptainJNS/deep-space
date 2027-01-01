# Credits

## Recordings of the orchestra

The files in `src/audio/samples/` are trimmed, looped and compressed copies of recordings from two libraries.
Both are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Library | Used for | Source, commit |
|---|---|---|
| VSCO 2 Community Edition, Versilian Studios | violin, viola and cello sections, solo violin, solo contrabass, French horn, tenor trombone, tuba, trumpet, timpani, suspended cymbal | [sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE) `52ceb82` |
| VCSL, Versilian Community Sample Library | pipe organ, grand piano (Kawai), concert harp, tubular bells, bass drum, gong | [sgossner/VCSL](https://github.com/sgossner/VCSL) `7f9e4b5` |

Analog synthesizers, electric piano, drones, glass, choir, the hum of the ship and all effects are synthesized.

The exact source files and their checksums are in `scripts/samples.json` and `scripts/samples.lock.json`.
`python3 scripts/fetch-samples.py` downloads them and `python3 scripts/build-samples.py` makes the game's files (needs ffmpeg).
