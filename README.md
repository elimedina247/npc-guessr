# NPC Guessr

You get the name and model of an NPC from World of Warcraft Classic (vanilla) and pin where it stands on the map of Azeroth, scored by distance in yards.

## Modes

The start screen asks for a side, Horde or Alliance. You only get NPCs friendly to that side, plus neutral ones (friendly to both, or hostile to both).

- **Daily five**: the same five NPCs for everyone on the same side, changing at local midnight.
- **Infinite mode**: sets of five random NPCs, as many as you like. An NPC does not come back until the others in its tier have been used.

Every five is two famous NPCs, two lesser known and one obscure (`MIX` in `src/daily.ts`). Progress, the chosen side and the best infinite set are kept in the browser's local storage.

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
- [shagu/pfQuest](https://github.com/shagu/pfQuest) (MIT): which zone each NPC is in and which side it is friendly to.
- [wago.tools](https://wago.tools) exports of the Classic Era client's `Faction` and `FactionTemplate` tables: faction names.

An NPC is in the pool when it has one fixed spot on a continent (all spawns within 120 yd), a unique name, and is either interactable or elite/rare.

NPCs that walk a route (cmangos `creature_movement` waypoints reaching more than 60 yd from the spawn, 248 of them) carry it as `routes`. A guess is measured to the nearest spot on the route, and the route is drawn once the guess is locked in.

The card shows the NPC's faction as a clue (2,711 of the 3,303 have one). A faction the player can earn reputation with is shown by its in-game name (Darkspear Trolls, Argent Dawn). Other groups are shown only when they are in the `groupNames` list in `scripts/build-data.mjs`, which also tidies the client's internal names ("Troll, Frostmane" becomes "Frostmane Trolls"). Catch-all factions such as Friendly, Monster or Beast are left out.

Fame is a score from the quest tables: each distinct quest an NPC gives, ends or is the target of counts, low-level quests count more, and class, profession and repeatable quests count little. Faction leaders, world bosses, flight masters and innkeepers get a bonus. A score of 6 or more is famous, 1 or more is lesser known, the rest are obscure. The `icons` list in `scripts/build-data.mjs` forces a few names the score misses (Hogger, Mankrik) into the famous tier.

The same command writes `public/maps.json`: the world bounds of every zone and city map (`scripts/map-bounds.json`, taken from the Classic Era client's `UiMapAssignment` table via wago.tools) plus a 100 yd grid saying which zone each spot belongs to, built from pfQuest's spawn coordinates.

## Map

The top level is the game's single world map with both continents. Clicking a zone, or zooming in over it, opens that zone's in-game map, and doing the same over a capital city on a zone map opens the city map. Zoom out, right-click, or the arrow in the map label goes back up a level. A click anywhere else drops the pin.

Zone borders on the world map are traced in the browser from the same 100 yd grid (`src/regions.ts`), after a majority vote smooths it, so a click lands in the zone the lines show. Borders are drawn only between two zones, not along coasts.

The map art is about 1002 px wide, which is the game's own size, so zoom stops once an image is shown at 1.5x that (`MAX_UPSCALE` in `src/board.ts`).

Model renders and map images are loaded at runtime from Wowhead's CDN. World of Warcraft and all related art belong to Blizzard Entertainment; this is an unofficial fan project.
