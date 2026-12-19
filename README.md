# NPC Guessr

You get the name and model of an NPC from World of Warcraft and pin where it stands on the map of Azeroth, scored by distance in yards.

## Versions

The start screen has a switch between **Forever** (World of Warcraft: Forever, the default) and **Classic** (vanilla). The choice is kept in the browser, and changing it reloads the page. Each version has its own NPC list, maps, daily five and saved progress (`src/edition.ts`).

The Forever version only has NPCs with a model picture, which today means Classic NPCs that players have met in Forever. NPCs new in Forever are left out because no open source gives their model ids. Forever's new zones on the two continents (Mount Hyjal, Riverglades, Shen'dralas) are on the map and can be opened, but no NPC in the pool stands in them. Zephras Isle and the Darkspear Islands are separate maps and are not included.

## Modes

The start screen asks for a side, Horde or Alliance. You only get NPCs friendly to that side, plus neutral ones (friendly to both, or hostile to both).

- **Daily five**: the same five NPCs for everyone on the same side, changing at local midnight.
- **Infinite mode**: sets of five random NPCs, as many as you like. An NPC does not come back until the others in its tier have been used.

Every five is two famous NPCs, two lesser known and one obscure (`MIX` in `src/daily.ts`), played in a shuffled order and without saying which is which. The daily order is the same for everyone on a side. Progress, the chosen side and the best infinite set are kept in the browser's local storage.

The results screen has a **Copy result** button in both modes. The copied text is the score, one coloured square per NPC, the daily streak when it is two days or more, and a link to the site. The start screen and the daily results show the streak, the number of dailies played and the best daily score for the current version, counted from the saved daily results of either side. A streak stays alive until a whole day is missed.

## Run

```
npm install
npm run dev
```

`npm run build` type-checks and writes the static site to `dist/`. Add `?day=N` to the URL to play a specific day.

## Deploy

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The repository's Pages source (Settings, Pages) must be set to "GitHub Actions". The workflow passes the site's base path to the build, so it works as a project site (`/npc-guessr/`) or on a custom domain without changes.

The workflow also passes the site's public address as `SITE_URL`. When it is set, the build (`vite.config.mjs`) adds the canonical link and the link-preview image tags to the page and writes `sitemap.xml` and `robots.txt`. A build without `SITE_URL` leaves those out, so set it by hand when building anywhere else, for example `SITE_URL=https://example.com/ npm run build`. The preview image is `public/og.png` and the tab icon is `public/favicon.svg`.

## Data

`npm run data` rebuilds `public/npcs.json` and `public/maps.json` for Classic and the same two files under `public/forever/`. It downloads its sources into `data-src/` (git-ignored) the first time:

- [cmangos/classic-db](https://github.com/cmangos/classic-db) (GPL-3.0): NPC names, titles, model ids and spawn positions.
- [shagu/pfQuest](https://github.com/shagu/pfQuest) (MIT): which zone each NPC is in and which side it is friendly to.
- [Questie/QuestieDB](https://github.com/Questie/QuestieDB) (offered under GPL-3.0, see its `LICENSE.md`), Forever only: the NPCs players have met in Forever (`foreverNpcTraces.lua`), NPCs that moved or were removed (`foreverNPCFixes.lua`), and recorded positions in the new zones, used only to tell which zone a spot belongs to.
- [wago.tools](https://wago.tools) exports of the Forever client's `UiMapAssignment` and `UiMap` tables: the world bounds of every Forever zone map.

The Forever pool is the Classic pool minus NPCs nobody has met in Forever and NPCs QuestieDB marks as removed, with QuestieDB's Forever position where it has one. All other Forever positions are the Classic ones.

An NPC is in the pool when it has one fixed spot on a continent (all spawns within 120 yd), a unique name, and is either interactable or elite/rare.

NPCs that walk a route (cmangos `creature_movement` waypoints reaching more than 60 yd from the spawn, 248 of them) carry it as `routes`. A guess is measured to the nearest spot on the route, and the route is drawn once the guess is locked in.

Fame is a score from the quest tables: each distinct quest an NPC gives, ends or is the target of counts, low-level quests count more, and class, profession and repeatable quests count little. Faction leaders, world bosses, flight masters and innkeepers get a bonus. A score of 6 or more is famous, 1 or more is lesser known, the rest are obscure. The `icons` list in `scripts/build-data.mjs` forces a few names the score misses (Hogger, Mankrik) into the famous tier.

The same command writes `public/maps.json`: the world bounds of every zone and city map (`scripts/map-bounds.json`, taken from the Classic Era client's `UiMapAssignment` table via wago.tools) plus a 100 yd grid saying which zone each spot belongs to, built from pfQuest's spawn coordinates.

## Map

The top level is the game's single world map with both continents. Clicking a continent, or zooming in over it, opens that continent's in-game map, which has the zone borders painted on it. Doing the same over a zone opens the zone map, and over a capital city on a zone map opens the city map. Zoom out, right-click, or the arrow in the map label goes back up a level. On a zone or city map a click anywhere else drops the pin.

The zone under the mouse on a continent map is lit, and a click opens it. Its shape is read in the browser from the continent art itself (`src/paint.ts`): the 100 yd grid, smoothed by a majority vote (`src/regions.ts`), says roughly where each zone is, and each zone then grows outward from there until it meets the dark painted border lines or the coast. The edges are rough where the continent's name is lettered across the map. If the art cannot be read, clicks fall back to the grid and nothing is lit.

The map art is about 1002 px wide, which is the game's own size, so zoom stops once an image is shown at 1.5x that (`MAX_UPSCALE` in `src/board.ts`).

Model renders and map images are loaded at runtime from Wowhead's CDN. World of Warcraft and all related art belong to Blizzard Entertainment; this is an unofficial fan project.

## Licence

The code and the built data files are under the GNU GPL v3.0 (`LICENSE`), because the data derives from GPL sources. Credits and the pfQuest MIT notice are in `THIRD-PARTY-NOTICES.md`.
