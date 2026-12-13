export type MapId = 0 | 1

export interface Point {
  map: MapId
  x: number
  y: number
}

interface Continent {
  map: MapId
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  left: number
  top: number
  right: number
  bottom: number
}

export const WORLD_WIDTH = 1002
export const WORLD_HEIGHT = 668
export const WORLD_ART = 'https://wow.zamimg.com/images/wow/classic/maps/enus/original/-1.jpg'

const continents: Continent[] = [
  {
    map: 1,
    xMin: -12800,
    xMax: 12266.7,
    yMin: -9600,
    yMax: 6933.3,
    left: 0.0399,
    top: 0.0855,
    right: 0.4083,
    bottom: 0.9234,
  },
  {
    map: 0,
    xMin: -16000,
    xMax: 6933.3,
    yMin: -7466.7,
    yMax: 8000,
    left: 0.5505,
    top: 0.0994,
    right: 0.8966,
    bottom: 0.8691,
  },
]

export function toBoard(point: Point) {
  const land = continents.find((candidate) => candidate.map === point.map)!
  const across = (land.yMax - point.y) / (land.yMax - land.yMin)
  const down = (land.xMax - point.x) / (land.xMax - land.xMin)
  return {
    bx: (land.left + across * (land.right - land.left)) * WORLD_WIDTH,
    by: (land.top + down * (land.bottom - land.top)) * WORLD_HEIGHT,
  }
}

export function fromBoard(bx: number, by: number): Point | null {
  const u = bx / WORLD_WIDTH
  const v = by / WORLD_HEIGHT
  const land = continents.find(
    (candidate) => u >= candidate.left && u <= candidate.right && v >= candidate.top && v <= candidate.bottom,
  )
  if (!land) return null
  const across = (u - land.left) / (land.right - land.left)
  const down = (v - land.top) / (land.bottom - land.top)
  return {
    map: land.map,
    x: land.xMax - down * (land.xMax - land.xMin),
    y: land.yMax - across * (land.yMax - land.yMin),
  }
}

export function distanceBetween(a: Point, b: Point): number | null {
  return a.map === b.map ? Math.hypot(a.x - b.x, a.y - b.y) : null
}
