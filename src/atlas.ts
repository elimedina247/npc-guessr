import type { MapId, Point } from './geo'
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

function unpack(file: GridFile): Grid {
  const cells = new Uint16Array(file.cols * file.rows)
  let at = 0
  for (let i = 0; i < file.runs.length; i += 2) {
    cells.fill(file.runs[i + 1], at, at + file.runs[i])
    at += file.runs[i]
  }
  return { xMax: file.xMax, yMax: file.yMax, cols: file.cols, rows: file.rows, cells }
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
  const charts = new Map([...grids].map(([map, grid]) => [map, chart(grid, topOf)]))
  const borders = [...charts].flatMap(([map, { lines }]) => {
    const grid = grids.get(map)!
    return lines.map((line) =>
      line.map(([col, row]): Point => ({
        map: map as MapId,
        x: grid.xMax - row * file.cell,
        y: grid.yMax - col * file.cell,
      })),
    )
  })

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

  function cellAt(point: Point) {
    const grid = grids.get(point.map)
    if (!grid) return -1
    const col = Math.floor((grid.yMax - point.y) / file.cell)
    const row = Math.floor((grid.xMax - point.x) / file.cell)
    if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) return -1
    return row * grid.cols + col
  }

  function framing(point: Point): Zone | null {
    const around = file.zones.filter((zone) => !zone.host && contains(zone, point))
    if (around.length === 0) return null
    return around.reduce((best, zone) => (offCentre(zone, point) < offCentre(best, point) ? zone : best))
  }

  function zoneAt(point: Point): Zone | null {
    const cell = cellAt(point)
    return (cell < 0 ? undefined : byId.get(grids.get(point.map)!.cells[cell])) ?? framing(point)
  }

  function regionAt(point: Point): Zone | null {
    const cell = cellAt(point)
    return (cell < 0 ? undefined : byId.get(charts.get(point.map)!.owners[cell])) ?? framing(point)
  }

  return {
    zone: (id: number) => byId.get(id) ?? null,
    hostOf: (zone: Zone) => (zone.host ? byId.get(zone.host) ?? null : null),
    contains,
    zoneAt,
    regionAt,
    borders,
    imageOf: (zone: Zone) => `https://wow.zamimg.com/images/wow/classic/maps/enus/original/${zone.id}.jpg`,
  }
}
