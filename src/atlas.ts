import { WORLD_HEIGHT, WORLD_WIDTH, continents, type MapId, type Point } from './geo'
import { regionsFrom } from './paint'
import { chart, type Grid } from './regions'

export interface Zone {
  id: number
  name: string
  map: MapId
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  host?: number
}

export interface Shape {
  land: Zone
  regions: Uint8Array
  kind: number | null
}

interface Sheet {
  land: Zone
  kinds: number[]
  guess: Uint8Array
  regions: Uint8Array | null
}

interface GridFile {
  xMax: number
  yMax: number
  cols: number
  rows: number
  runs: number[]
}

interface AtlasFile {
  cell: number
  zones: Zone[]
  grids: Record<string, GridFile>
}

export type Atlas = Awaited<ReturnType<typeof loadAtlas>>

const imageOf = (zone: Zone) => `https://wow.zamimg.com/images/wow/classic/maps/enus/original/${zone.id}.jpg`

function unpack(file: GridFile): Grid {
  const cells = new Uint16Array(file.cols * file.rows)
  let at = 0
  for (let i = 0; i < file.runs.length; i += 2) {
    cells.fill(file.runs[i + 1], at, at + file.runs[i])
    at += file.runs[i]
  }
  return { xMax: file.xMax, yMax: file.yMax, cols: file.cols, rows: file.rows, cells }
}

function pixelOf(land: Zone, point: Point) {
  const col = Math.floor(((land.yMax - point.y) / (land.yMax - land.yMin)) * WORLD_WIDTH)
  const row = Math.floor(((land.xMax - point.x) / (land.xMax - land.xMin)) * WORLD_HEIGHT)
  return col < 0 || col >= WORLD_WIDTH || row < 0 || row >= WORLD_HEIGHT ? -1 : row * WORLD_WIDTH + col
}

export async function loadAtlas() {
  const response = await fetch(`${import.meta.env.BASE_URL}maps.json`)
  const file: AtlasFile = await response.json()
  const byId = new Map(file.zones.map((zone) => [zone.id, zone]))
  const grids = new Map(Object.entries(file.grids).map(([map, grid]) => [Number(map), unpack(grid)]))
  const topOf = (id: number) => {
    const zone = byId.get(id)
    return zone ? zone.host ?? zone.id : 0
  }
  const owners = new Map([...grids].map(([map, grid]) => [map, chart(grid, topOf)]))

  const contains = (zone: Zone, point: Point) =>
    zone.map === point.map &&
    point.x >= zone.xMin &&
    point.x <= zone.xMax &&
    point.y >= zone.yMin &&
    point.y <= zone.yMax

  function offCentre(zone: Zone, point: Point) {
    const across = Math.abs((point.y - zone.yMin) / (zone.yMax - zone.yMin) - 0.5)
    const down = Math.abs((point.x - zone.xMin) / (zone.xMax - zone.xMin) - 0.5)
    return Math.max(across, down)
  }

  function cellAt(map: MapId, x: number, y: number) {
    const grid = grids.get(map)
    if (!grid) return -1
    const col = Math.floor((grid.yMax - y) / file.cell)
    const row = Math.floor((grid.xMax - x) / file.cell)
    if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) return -1
    return row * grid.cols + col
  }

  function framing(point: Point): Zone | null {
    const around = file.zones.filter((zone) => !zone.host && contains(zone, point))
    if (around.length === 0) return null
    return around.reduce((best, zone) => (offCentre(zone, point) < offCentre(best, point) ? zone : best))
  }

  function sheetFor(map: MapId): Sheet {
    const { id, name, sheet } = continents.find((continent) => continent.map === map)!
    const land: Zone = { id, name, map, ...sheet }
    const charted = owners.get(map)!
    const kinds = [0]
    const kindOf = new Map<number, number>()
    const guess = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT)
    for (let row = 0; row < WORLD_HEIGHT; row++) {
      const x = land.xMax - ((row + 0.5) / WORLD_HEIGHT) * (land.xMax - land.xMin)
      for (let col = 0; col < WORLD_WIDTH; col++) {
        const y = land.yMax - ((col + 0.5) / WORLD_WIDTH) * (land.yMax - land.yMin)
        const cell = cellAt(map, x, y)
        const owner = cell < 0 ? 0 : charted[cell]
        if (!owner) continue
        let kind = kindOf.get(owner)
        if (!kind) {
          kind = kinds.length
          kinds.push(owner)
          kindOf.set(owner, kind)
        }
        guess[row * WORLD_WIDTH + col] = kind
      }
    }
    return { land, kinds, guess, regions: null }
  }

  const sheets = new Map(continents.map(({ map }) => [map, sheetFor(map)]))

  async function study(sheet: Sheet) {
    const { land } = sheet
    const perYard = WORLD_WIDTH / (land.yMax - land.yMin)
    const hollows = continents
      .find((continent) => continent.map === land.map)!
      .voids.map((spot) => ({
        col: (land.yMax - spot.y) * perYard,
        row: ((land.xMax - spot.x) / (land.xMax - land.xMin)) * WORLD_HEIGHT,
        reach: spot.reach * perYard,
      }))
    const picture = await fetch(imageOf(land), { referrerPolicy: 'no-referrer' })
    const bitmap = await createImageBitmap(await picture.blob())
    const canvas = document.createElement('canvas')
    canvas.width = WORLD_WIDTH
    canvas.height = WORLD_HEIGHT
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    pen.drawImage(bitmap, 0, 0, WORLD_WIDTH, WORLD_HEIGHT)
    const art = pen.getImageData(0, 0, WORLD_WIDTH, WORLD_HEIGHT).data
    sheet.regions = regionsFrom(art, WORLD_WIDTH, WORLD_HEIGHT, sheet.guess, hollows)
  }

  for (const sheet of sheets.values()) study(sheet).catch(() => undefined)

  function zoneAt(point: Point): Zone | null {
    const cell = cellAt(point.map, point.x, point.y)
    return (cell < 0 ? undefined : byId.get(grids.get(point.map)!.cells[cell])) ?? framing(point)
  }

  function regionAt(point: Point): Zone | null {
    const sheet = sheets.get(point.map)!
    const spot = pixelOf(sheet.land, point)
    if (sheet.regions && spot >= 0) return byId.get(sheet.kinds[sheet.regions[spot]]) ?? null
    const cell = cellAt(point.map, point.x, point.y)
    return (cell < 0 ? undefined : byId.get(owners.get(point.map)![cell])) ?? framing(point)
  }

  function shapeOf(zone: Zone): Shape | null {
    const sheet = sheets.get(zone.map)!
    if (!sheet.regions) return null
    if (zone === sheet.land) return { land: zone, regions: sheet.regions, kind: null }
    const kind = sheet.kinds.indexOf(zone.id)
    return kind > 0 ? { land: sheet.land, regions: sheet.regions, kind } : null
  }

  const landOf = (map: MapId) => sheets.get(map)!.land
  const hostOf = (zone: Zone) => (zone.host ? byId.get(zone.host) ?? null : null)

  return {
    zone: (id: number) => byId.get(id) ?? null,
    hostOf,
    landOf,
    isLand: (zone: Zone) => landOf(zone.map) === zone,
    parentOf: (zone: Zone) => hostOf(zone) ?? (landOf(zone.map) === zone ? null : landOf(zone.map)),
    contains,
    zoneAt,
    regionAt,
    shapeOf,
    imageOf,
  }
}
