import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const sources = {
  cmangos: {
    path: 'data-src/cmangos/ClassicDB_1_12_1_z2815.sql.gz',
    url: 'https://raw.githubusercontent.com/cmangos/classic-db/master/Full_DB/ClassicDB_1_12_1_z2815.sql.gz',
  },
  units: {
    path: 'data-src/pfquest/units.lua',
    url: 'https://raw.githubusercontent.com/shagu/pfQuest/master/db/units.lua',
  },
  zones: {
    path: 'data-src/pfquest/zones-enUS.lua',
    url: 'https://raw.githubusercontent.com/shagu/pfQuest/master/db/enUS/zones.lua',
  },
  foreverTraces: {
    path: 'data-src/questie-forever/foreverNpcTraces.lua',
    url: 'https://raw.githubusercontent.com/Questie/QuestieDB/HEAD/src/corrections/Forever/traces/foreverNpcTraces.lua',
  },
  foreverFixes: {
    path: 'data-src/questie-forever/foreverNPCFixes.lua',
    url: 'https://raw.githubusercontent.com/Questie/QuestieDB/HEAD/src/corrections/Forever/foreverNPCFixes.lua',
  },
  foreverAssignments: {
    path: 'data-src/wago-forever/UiMapAssignment.csv',
    url: 'https://wago.tools/db2/UiMapAssignment/csv?product=wowf',
  },
  foreverMaps: {
    path: 'data-src/wago-forever/UiMap.csv',
    url: 'https://wago.tools/db2/UiMap/csv?product=wowf',
  },
}

const foreverNewZones = [616, 16591, 16651]

const playable = {
  0: { xMin: -16000, xMax: 6933.3, yMin: -7466.7, yMax: 8000 },
  1: { xMin: -12800, xMax: 12266.7, yMin: -9600, yMax: 6933.3 },
}

const gridCell = 100
const gridReach = 6
const maxClusterRadius = 120
const waypointMovement = 2
const linearMovement = 4
const routeTolerance = 4
const minRouteReach = 60
const invisibleExtraFlag = 0x80
const spiritHealerFlag = 0x20
const flightMasterFlag = 0x8
const innkeeperFlag = 0x80
const worldBossRank = 3
const repeatableQuestFlag = 1
const famousFrom = 6
const knownFrom = 1
const capitals = new Set([1519, 1537, 1637, 1638, 1657, 1497])
const icons = new Set([
  'Hogger',
  'Mankrik',
  'Hemet Nesingwary',
  'Nat Pagle',
  'Rexxar',
  'Marin Noggenfogger',
  'Linken',
  'Kaltunk',
  'Chief Hawkwind',
  'Innkeeper Farley',
  'Anduin Wrynn',
  'Lady Katrana Prestor',
  'Farmer Saldean',
  'Remy "Two Times"',
  "Mor'Ladim",
  'King Bangalash',
  'Eitrigg',
  'Highlord Demitrian',
  'Innkeeper Allison',
  'Innkeeper Gryshka',
  'Innkeeper Boorand Plainswind',
  'Gryth Thurden',
  'Vesprystus',
  'Tal',
  'Michael Garrett',
])
const skippedCreatureTypes = new Set([8, 10, 11, 12])
const skippedNames = /trigger|bunny|dummy|unused|\bdnd\b|\btest\b|credit|spawner|visual|invisible|stalker|placeholder|[[\]()<>_]/i

async function ensure(source) {
  const file = join(root, source.path)
  if (existsSync(file)) return file
  mkdirSync(dirname(file), { recursive: true })
  const response = await fetch(source.url)
  if (!response.ok) throw new Error(`${source.url}: ${response.status}`)
  writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  return file
}

function columnsOf(sql, table) {
  const start = sql.indexOf(`CREATE TABLE \`${table}\` (`)
  if (start === -1) throw new Error(`no table ${table}`)
  const end = sql.indexOf('\n)', start)
  return [...sql.slice(start, end).matchAll(/^\s+`(\w+)`/gm)].map((match) => match[1])
}

const escapes = { n: '\n', r: '\r', t: '\t', 0: '\0', Z: '\x1a' }

function readStatement(sql, start, emit) {
  let i = start
  for (;;) {
    if (sql[i] !== '(') throw new Error(`expected ( at ${i}`)
    i++
    const row = []
    for (;;) {
      if (sql[i] === "'") {
        let text = ''
        i++
        for (;;) {
          const ch = sql[i]
          if (ch === '\\') {
            const next = sql[i + 1]
            text += escapes[next] ?? next
            i += 2
          } else if (ch === "'") {
            if (sql[i + 1] === "'") {
              text += "'"
              i += 2
            } else {
              i++
              break
            }
          } else {
            text += ch
            i++
          }
        }
        row.push(text)
      } else {
        let j = i
        while (sql[j] !== ',' && sql[j] !== ')') j++
        const raw = sql.slice(i, j)
        row.push(raw === 'NULL' ? null : Number(raw))
        i = j
      }
      if (sql[i] === ',') {
        i++
        continue
      }
      i++
      break
    }
    emit(row)
    if (sql[i] === ',') {
      i++
      continue
    }
    return i
  }
}

function rowsOf(sql, table) {
  const columns = columnsOf(sql, table)
  const marker = `INSERT INTO \`${table}\` VALUES `
  const rows = []
  let at = sql.indexOf(marker)
  while (at !== -1) {
    const end = readStatement(sql, at + marker.length, (values) => {
      const row = {}
      for (let c = 0; c < columns.length; c++) row[columns[c]] = values[c]
      rows.push(row)
    })
    at = sql.indexOf(marker, end)
  }
  return rows
}

function readPfQuestUnits(unitsLua) {
  const zoneOf = new Map()
  const sideOf = new Map()
  const sightings = []
  let id = 0
  let counts = new Map()
  const flush = () => {
    if (!id || counts.size === 0) return
    const city = [...counts.keys()].find((zone) => capitals.has(zone))
    zoneOf.set(id, city ?? [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0])
  }
  for (const line of unitsLua.split(/\r?\n/)) {
    const unit = /^  \[(\d+)\] = \{/.exec(line)
    if (unit) {
      flush()
      id = Number(unit[1])
      counts = new Map()
      continue
    }
    const coord = /^\s+\[\d+\] = \{ (-?[\d.]+), (-?[\d.]+), (\d+), \d+ \}/.exec(line)
    if (coord) {
      const zone = Number(coord[3])
      counts.set(zone, (counts.get(zone) ?? 0) + 1)
      sightings.push({ zone, across: Number(coord[1]), down: Number(coord[2]) })
      continue
    }
    const faction = /^\s+\["fac"\] = "([AH]+)"/.exec(line)
    if (faction && id) sideOf.set(id, faction[1] === 'A' || faction[1] === 'H' ? faction[1] : 'N')
  }
  flush()
  return { zoneOf, sideOf, sightings }
}

function gridFor(map, labelled) {
  const bounds = playable[map]
  const cols = Math.ceil((bounds.yMax - bounds.yMin) / gridCell)
  const rows = Math.ceil((bounds.xMax - bounds.xMin) / gridCell)
  const buckets = new Map()
  for (const point of labelled) {
    if (point.map !== map) continue
    const col = Math.floor((bounds.yMax - point.y) / gridCell)
    const row = Math.floor((bounds.xMax - point.x) / gridCell)
    if (col < 0 || col >= cols || row < 0 || row >= rows) continue
    const key = row * cols + col
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(point)
  }
  const runs = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = bounds.xMax - (row + 0.5) * gridCell
      const y = bounds.yMax - (col + 0.5) * gridCell
      let best = Infinity
      let zone = 0
      for (let ring = 0; ring <= gridReach && best > (ring - 0.5) * gridCell; ring++) {
        for (let r = row - ring; r <= row + ring; r++) {
          if (r < 0 || r >= rows) continue
          const step = r === row - ring || r === row + ring ? 1 : 2 * ring
          for (let c = col - ring; c <= col + ring; c += step) {
            if (c < 0 || c >= cols) continue
            for (const point of buckets.get(r * cols + c) ?? []) {
              const distance = Math.hypot(point.x - x, point.y - y)
              if (distance < best) {
                best = distance
                zone = point.zone
              }
            }
          }
        }
      }
      const value = best <= gridReach * gridCell ? zone : 0
      if (runs.length && runs[runs.length - 1] === value) runs[runs.length - 2]++
      else runs.push(1, value)
    }
  }
  return { xMax: bounds.xMax, yMax: bounds.yMax, cols, rows, runs }
}

function readZoneNames(zonesLua) {
  const names = new Map()
  for (const match of zonesLua.matchAll(/^\s+\[(\d+)\] = "(.*)",\s*$/gm)) {
    names.set(Number(match[1]), match[2].replace(/\\(.)/g, '$1'))
  }
  return names
}

const sql = gunzipSync(readFileSync(await ensure(sources.cmangos))).toString('utf8')
const { zoneOf, sideOf, sightings } = readPfQuestUnits(readFileSync(await ensure(sources.units), 'utf8'))
const mapBounds = JSON.parse(readFileSync(join(root, 'scripts/map-bounds.json'), 'utf8'))
const boundsOf = new Map(mapBounds.map((zone) => [zone.id, zone]))
const zoneNames = readZoneNames(readFileSync(await ensure(sources.zones), 'utf8'))

const templates = rowsOf(sql, 'creature_template')
const spawns = rowsOf(sql, 'creature')
const eventGuids = new Set(rowsOf(sql, 'game_event_creature').map((row) => row.guid))

function stepsBy(rows, key) {
  const store = new Map()
  for (const row of rows) {
    if (!store.has(row[key])) store.set(row[key], [])
    store.get(row[key]).push(row)
  }
  for (const steps of store.values()) steps.sort((a, b) => a.Point - b.Point)
  return store
}

const guidSteps = stepsBy(rowsOf(sql, 'creature_movement'), 'Id')
const entrySteps = stepsBy(
  rowsOf(sql, 'creature_movement_template').filter((row) => !row.PathId),
  'Entry',
)

function offSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const along = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0
  return Math.hypot(px - ax - along * dx, py - ay - along * dy)
}

function thinned(line) {
  if (line.length < 3) return line
  const first = line[0]
  const last = line[line.length - 1]
  let worst = 0
  let at = 0
  for (let i = 1; i < line.length - 1; i++) {
    const off = offSegment(line[i], first, last)
    if (off > worst) {
      worst = off
      at = i
    }
  }
  if (worst <= routeTolerance) return [first, last]
  return [...thinned(line.slice(0, at + 1)).slice(0, -1), ...thinned(line.slice(at))]
}

function routeOf(spawn) {
  if (spawn.MovementType !== waypointMovement && spawn.MovementType !== linearMovement) return null
  const steps = guidSteps.get(spawn.guid) ?? entrySteps.get(spawn.id)
  if (!steps || steps.length < 2) return null
  const line = steps.map((step) => [step.PositionX, step.PositionY])
  if (spawn.MovementType === waypointMovement) line.push(line[0])
  return thinned(line)
}

function reachOf(quest) {
  if (quest.RequiredClasses || quest.RequiredSkill || quest.SpecialFlags & repeatableQuestFlag) return 0.25
  const level = quest.QuestLevel > 0 ? quest.QuestLevel : quest.MinLevel
  return level <= 15 ? 2 : level <= 30 ? 1.5 : 1
}

const quests = rowsOf(sql, 'quest_template')
const questOf = new Map(quests.map((quest) => [quest.entry, quest]))
const questsOf = new Map()
const note = (store, id, quest) => {
  if (!store.has(id)) store.set(id, new Map())
  const reach = store.get(id)
  reach.set(quest.Title, Math.max(reach.get(quest.Title) ?? 0, reachOf(quest)))
}
for (const table of ['creature_questrelation', 'creature_involvedrelation']) {
  for (const row of rowsOf(sql, table)) {
    const quest = questOf.get(row.quest)
    if (quest) note(questsOf, row.id, quest)
  }
}
const huntsOf = new Map()
for (const quest of quests) {
  for (const slot of [1, 2, 3, 4]) {
    const target = quest[`ReqCreatureOrGOId${slot}`]
    if (target > 0) note(huntsOf, target, quest)
  }
}
const sumOf = (reach) => (reach ? [...reach.values()].reduce((sum, value) => sum + value, 0) : 0)

function renownOf(template) {
  let renown = sumOf(questsOf.get(template.Entry)) + 2 * sumOf(huntsOf.get(template.Entry))
  if (template.RacialLeader) renown += 20
  if (template.Rank === worldBossRank) renown += 10
  if (template.NpcFlags & flightMasterFlag) renown += 2
  if (template.NpcFlags & innkeeperFlag) renown += 2
  return icons.has(template.Name) ? Math.max(renown, famousFrom) : renown
}

function fameOf(template) {
  const renown = renownOf(template)
  return renown >= famousFrom ? 0 : renown >= knownFrom ? 1 : 2
}

const nameCount = new Map()
for (const template of templates) nameCount.set(template.Name, (nameCount.get(template.Name) ?? 0) + 1)

const spawnsOf = new Map()
for (const spawn of spawns) {
  if (!spawn.id || eventGuids.has(spawn.guid)) continue
  if (!spawnsOf.has(spawn.id)) spawnsOf.set(spawn.id, [])
  spawnsOf.get(spawn.id).push(spawn)
}

const dropped = {}
const drop = (reason) => {
  dropped[reason] = (dropped[reason] ?? 0) + 1
}

const npcs = []
for (const template of templates) {
  const points = spawnsOf.get(template.Entry)
  if (!points) {
    drop('no spawn')
    continue
  }
  const map = points[0].map
  if (map !== 0 && map !== 1) {
    drop('not on a continent')
    continue
  }
  if (points.some((point) => point.map !== map)) {
    drop('several maps')
    continue
  }
  if (!template.ModelId1) {
    drop('no model')
    continue
  }
  if (template.ExtraFlags & invisibleExtraFlag || skippedCreatureTypes.has(template.CreatureType)) {
    drop('invisible or filler type')
    continue
  }
  if (skippedNames.test(template.Name) || nameCount.get(template.Name) > 1) {
    drop('name')
    continue
  }
  if (template.NpcFlags & spiritHealerFlag) {
    drop('spirit healer')
    continue
  }
  if (!template.NpcFlags && !template.Rank) {
    drop('ordinary mob')
    continue
  }
  const x = points.reduce((sum, point) => sum + point.position_x, 0) / points.length
  const y = points.reduce((sum, point) => sum + point.position_y, 0) / points.length
  const radius = Math.max(...points.map((point) => Math.hypot(point.position_x - x, point.position_y - y)))
  if (radius > maxClusterRadius) {
    drop('spread out')
    continue
  }
  const bounds = playable[map]
  if (x < bounds.xMin || x > bounds.xMax || y < bounds.yMin || y > bounds.yMax) {
    drop('off the map')
    continue
  }
  const zone = zoneOf.get(template.Entry)
  if (!zone || !zoneNames.has(zone)) {
    drop('no zone')
    continue
  }
  const routes = points
    .map(routeOf)
    .filter((route) => route && route.some(([px, py]) => Math.hypot(px - x, py - y) > minRouteReach))
  npcs.push({
    id: template.Entry,
    name: template.Name,
    title: template.SubName || null,
    display: template.ModelId1,
    map,
    x: Math.round(x),
    y: Math.round(y),
    zone,
    side: sideOf.get(template.Entry) ?? 'N',
    fame: fameOf(template),
    minLevel: template.MinLevel,
    maxLevel: template.MaxLevel,
    rank: template.Rank,
    flags: template.NpcFlags,
    ...(routes.length ? { routes: routes.map((route) => route.flat().map(Math.round)) } : {}),
  })
}

npcs.sort((a, b) => a.id - b.id)
const zones = {}
for (const npc of npcs) zones[npc.zone] = zoneNames.get(npc.zone)

const out = join(root, 'public/npcs.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ zones, npcs }))

const labelled = []
for (const sighting of sightings) {
  const zone = boundsOf.get(sighting.zone)
  if (!zone) continue
  labelled.push({
    map: zone.map,
    zone: zone.id,
    x: zone.xMax - (sighting.down / 100) * (zone.xMax - zone.xMin),
    y: zone.yMax - (sighting.across / 100) * (zone.yMax - zone.yMin),
  })
}
const grids = { 0: gridFor(0, labelled), 1: gridFor(1, labelled) }
writeFileSync(join(root, 'public/maps.json'), JSON.stringify({ cell: gridCell, zones: mapBounds, grids }))
console.log(`labelled points ${labelled.length}, grid runs ${grids[0].runs.length / 2} + ${grids[1].runs.length / 2}`)

function readCsv(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.length)
  const cells = (line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((match) => match[1].replace(/^"|"$/g, '').replace(/""/g, '"'))
  const header = cells(lines[0])
  return lines.slice(1).map((line) => {
    const values = cells(line)
    return Object.fromEntries(header.map((name, index) => [name, values[index]]))
  })
}

const luaEntries = (lua) => {
  const parts = lua.split(/\n        \[(\d+)\] = \{/)
  const entries = new Map()
  for (let i = 1; i < parts.length - 1; i += 2) entries.set(Number(parts[i]), parts[i + 1])
  return entries
}

const spawnGroups = (body) =>
  [...body.matchAll(/\[(?:zoneIDs\.(\w+)|(\d+))\]\s*=\s*\{((?:\s*\{[^{}]*\},?)*)\s*\}/g)].map((match) => ({
    key: match[1] ?? Number(match[2]),
    spots: [...match[3].matchAll(/\{\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/g)].map((spot) => [Number(spot[1]), Number(spot[2])]),
  }))

const spawnsLine = (entry) => /\[npcKeys\.spawns\] = (.*)$/m.exec(entry)?.[1] ?? null

const uiMapNames = new Map(readCsv(readFileSync(await ensure(sources.foreverMaps), 'utf8')).map((row) => [row.ID, row.Name_lang]))
const foreverAreas = new Map()
for (const row of readCsv(readFileSync(await ensure(sources.foreverAssignments), 'utf8'))) {
  const area = Number(row.AreaID)
  const whole = Number(row.UiMin_0) === 0 && Number(row.UiMin_1) === 0 && Number(row.UiMax_0) === 1 && Number(row.UiMax_1) === 1
  if (!area || !whole || foreverAreas.has(area)) continue
  foreverAreas.set(area, {
    id: area,
    name: uiMapNames.get(row.UiMapID),
    map: Number(row.MapID),
    xMin: Number(Number(row.Region_0).toFixed(2)),
    xMax: Number(Number(row.Region_3).toFixed(2)),
    yMin: Number(Number(row.Region_1).toFixed(2)),
    yMax: Number(Number(row.Region_4).toFixed(2)),
  })
}

const foreverBounds = mapBounds.map((zone) => {
  const now = foreverAreas.get(zone.id)
  return now && now.map === zone.map ? { ...zone, xMin: now.xMin, xMax: now.xMax, yMin: now.yMin, yMax: now.yMax } : zone
})
for (const id of foreverNewZones) {
  const zone = foreverAreas.get(id)
  if (!zone || (zone.map !== 0 && zone.map !== 1)) throw new Error(`no Forever bounds for zone ${id}`)
  foreverBounds.push(zone)
}
const foreverBoundsOf = new Map(foreverBounds.map((zone) => [zone.id, zone]))
const zoneKey = (name) => name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')
const foreverZoneByKey = new Map(foreverBounds.map((zone) => [zoneKey(zone.name), zone]))
const spotIn = (zone, [across, down]) => ({
  map: zone.map,
  zone: zone.id,
  x: zone.xMax - (down / 100) * (zone.xMax - zone.xMin),
  y: zone.yMax - (across / 100) * (zone.yMax - zone.yMin),
})

const traces = luaEntries(readFileSync(await ensure(sources.foreverTraces), 'utf8'))
const fixes = luaEntries(readFileSync(await ensure(sources.foreverFixes), 'utf8'))

const foreverDropped = {}
const foreverDrop = (reason) => {
  foreverDropped[reason] = (foreverDropped[reason] ?? 0) + 1
}
const moved = []
const foreverNpcs = []
for (const npc of npcs) {
  if (!traces.has(npc.id)) {
    foreverDrop('not met in Forever')
    continue
  }
  const line = fixes.has(npc.id) ? spawnsLine(fixes.get(npc.id)) : null
  if (line === null) {
    foreverNpcs.push(npc)
    continue
  }
  const groups = spawnGroups(line).filter((group) => group.spots.length)
  if (groups.length === 0) {
    foreverDrop('removed in Forever')
    continue
  }
  const zone = groups.length === 1 ? (typeof groups[0].key === 'number' ? foreverBoundsOf.get(groups[0].key) : foreverZoneByKey.get(groups[0].key)) : null
  if (!zone) {
    foreverDrop('moved off the maps')
    continue
  }
  const points = groups[0].spots.map((spot) => spotIn(zone, spot))
  const x = points.reduce((sum, point) => sum + point.x, 0) / points.length
  const y = points.reduce((sum, point) => sum + point.y, 0) / points.length
  if (Math.max(...points.map((point) => Math.hypot(point.x - x, point.y - y))) > maxClusterRadius) {
    foreverDrop('spread out')
    continue
  }
  const { routes, ...rest } = npc
  const shift = zone.map === npc.map ? Math.round(Math.hypot(x - npc.x, y - npc.y)) : Infinity
  moved.push(`${npc.name} ${shift} yd`)
  foreverNpcs.push({ ...rest, map: zone.map, x: Math.round(x), y: Math.round(y), zone: zone.id })
}

const foreverZones = {}
for (const npc of foreverNpcs) foreverZones[npc.zone] = foreverBoundsOf.get(npc.zone)?.name ?? zoneNames.get(npc.zone)
mkdirSync(join(root, 'public/forever'), { recursive: true })
writeFileSync(join(root, 'public/forever/npcs.json'), JSON.stringify({ zones: foreverZones, npcs: foreverNpcs }))

const foreverLabelled = [...labelled]
for (const entry of traces.values()) {
  const line = spawnsLine(entry)
  if (!line) continue
  for (const group of spawnGroups(line)) {
    if (!foreverNewZones.includes(group.key)) continue
    const zone = foreverBoundsOf.get(group.key)
    for (const spot of group.spots) foreverLabelled.push(spotIn(zone, spot))
  }
}
const foreverGrids = { 0: gridFor(0, foreverLabelled), 1: gridFor(1, foreverLabelled) }
writeFileSync(join(root, 'public/forever/maps.json'), JSON.stringify({ cell: gridCell, zones: foreverBounds, grids: foreverGrids }))
console.log(`forever: kept ${foreverNpcs.length} of ${npcs.length}, labelled points ${foreverLabelled.length}`)
console.log('forever dropped', foreverDropped)
console.log('forever moved', moved.join(', '))
console.log('forever zone bounds changed', foreverBounds.filter((zone, index) => index < mapBounds.length && zone !== mapBounds[index]).map((zone) => zone.name).join(', '))

console.log(`templates ${templates.length}, spawns ${spawns.length}, kept ${npcs.length}`)
console.log('dropped', dropped)
const mix = {}
for (const npc of npcs) mix[`${npc.side}${npc.fame}`] = (mix[`${npc.side}${npc.fame}`] ?? 0) + 1
console.log('side and fame', mix)
const routed = npcs.filter((npc) => npc.routes)
const lengthOf = (route) => {
  let length = 0
  for (let i = 2; i < route.length; i += 2) length += Math.hypot(route[i] - route[i - 2], route[i + 1] - route[i - 1])
  return Math.round(length)
}
console.log(
  `routes: ${routed.length} npcs, ${routed.filter((npc) => npc.routes.length > 1).length} with several, ` +
    `${routed.reduce((sum, npc) => sum + npc.routes.reduce((all, route) => all + route.length / 2, 0), 0)} points`,
)
console.log(
  'longest routes',
  routed
    .map((npc) => [npc.name, Math.max(...npc.routes.map(lengthOf))])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, length]) => `${name} ${length} yd`)
    .join(', '),
)
console.log('icons not in pool', [...icons].filter((name) => !npcs.some((npc) => npc.name === name)))
const perZone = {}
for (const npc of npcs) perZone[zones[npc.zone]] = (perZone[zones[npc.zone]] ?? 0) + 1
console.log('per zone', Object.entries(perZone).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(', '))
