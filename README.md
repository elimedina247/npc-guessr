# NPC Guessr

A daily game: you get the name and model of an NPC from World of Warcraft Classic (vanilla) and pin where it stands on the map of Azeroth. Five NPCs a day, scored by distance in yards.

## Run

```
npm install
npm run dev
```

`npm run build` type-checks and writes the static site to `dist/`. Add `?day=N` to the URL to play a specific day.

## Deploy

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The repository's Pages source (Settings, Pages) must be set to "GitHub Actions". The workflow passes the site's base path to the build, so it works as a project site (`/npc-guessr/`) or on a custom domain without changes.

## Data

`npm run data` rebuilds `public/npcs.json`. It downloads its sources into `data-src/` (git-ignored) the first time:

- [cmangos/classic-db](https://github.com/cmangos/classic-db) (GPL-3.0): NPC names, titles, model ids and spawn positions.
- [shagu/pfQuest](https://github.com/shagu/pfQuest) (MIT): which zone each NPC is in.

An NPC is in the pool when it has one fixed spot on a continent (all spawns within 120 yd), a unique name, and is either interactable or elite/rare.

The same command writes `public/maps.json`: the world bounds of every zone and city map (`scripts/map-bounds.json`, taken from the Classic Era client's `UiMapAssignment` table via wago.tools) plus a 100 yd grid saying which zone each spot belongs to, built from pfQuest's spawn coordinates.

## Map

The top level is the game's single world map with both continents. Zooming in over a zone opens that zone's in-game map, and zooming in over a capital city on a zone map opens the city map. Zoom out, right-click, or the arrow in the map label goes back up a level. A pin can be dropped at any level.

The map art is about 1002 px wide, which is the game's own size, so zoom stops once an image is shown at 1.5x that (`MAX_UPSCALE` in `src/board.ts`).

Model renders and map images are loaded at runtime from Wowhead's CDN. World of Warcraft and all related art belong to Blizzard Entertainment; this is an unofficial fan project.
