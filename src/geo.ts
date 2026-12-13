export type MapId = 0 | 1

export interface Point {
  map: MapId
  x: number
  y: number
}

export interface Panel {
  map: MapId
  name: string
  image: string
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  u0: number
  u1: number
  left: number
  width: number
}

export const IMAGE_WIDTH = 1002
export const IMAGE_HEIGHT = 668
const GAP = 14

const mapArt = (id: number) => `https://wow.zamimg.com/images/wow/classic/maps/enus/original/${id}.jpg`

const specs = [
  {
    map: 1 as MapId,
    name: 'Kalimdor',
    image: mapArt(-6),
    xMin: -11733.3,
    xMax: 12799.9,
    yMin: -19733.21,
    yMax: 17066.6,
    u0: 0.26,
    u1: 0.74,
  },
  {
    map: 0 as MapId,
    name: 'Eastern Kingdoms',
    image: mapArt(-3),
    xMin: -16000,
    xMax: 7466.6,
    yMin: -19199.9,
    yMax: 16000,
    u0: 0.22,
    u1: 0.68,
  },
]

export const panels: Panel[] = []
let cursor = 0
for (const spec of specs) {
  const width = (spec.u1 - spec.u0) * IMAGE_WIDTH
  panels.push({ ...spec, left: cursor, width })
  cursor += width + GAP
}

export const WORLD_WIDTH = cursor - GAP
export const WORLD_HEIGHT = IMAGE_HEIGHT

export function toBoard(point: Point) {
  const panel = panels.find((candidate) => candidate.map === point.map)!
  const u = (panel.yMax - point.y) / (panel.yMax - panel.yMin)
  const v = (panel.xMax - point.x) / (panel.xMax - panel.xMin)
  return { bx: panel.left + (u - panel.u0) * IMAGE_WIDTH, by: v * IMAGE_HEIGHT }
}

export function fromBoard(bx: number, by: number): Point | null {
  if (by < 0 || by > WORLD_HEIGHT) return null
  const panel = panels.find((candidate) => bx >= candidate.left && bx <= candidate.left + candidate.width)
  if (!panel) return null
  const u = panel.u0 + (bx - panel.left) / IMAGE_WIDTH
  const v = by / IMAGE_HEIGHT
  return {
    map: panel.map,
    x: panel.xMax - v * (panel.xMax - panel.xMin),
    y: panel.yMax - u * (panel.yMax - panel.yMin),
  }
}

export function distanceBetween(a: Point, b: Point): number | null {
  return a.map === b.map ? Math.hypot(a.x - b.x, a.y - b.y) : null
}
