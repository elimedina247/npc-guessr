import { edition, mapArtUrl } from './edition'

export type MapId = 0 | 1

export interface Point {
  map: MapId
  x: number
  y: number
}

export interface Void {
  x: number
  y: number
  reach: number
}

interface Sheet {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface Continent {
  map: MapId
  id: number
  name: string
  sheet: Sheet
  voids: Void[]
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
export const WORLD_ART = mapArtUrl(-1)

export const continents: Continent[] = [
  {
    map: 1,
    id: -6,
    name: 'Kalimdor',
    sheet: { xMin: -11733.3, xMax: 12799.9, yMin: -19733.21, yMax: 17066.6 },
    voids: edition === 'classic' ? [{ x: 4817, y: -2653, reach: 1250 }] : [],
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
    id: -3,
    name: 'Eastern Kingdoms',
    sheet: { xMin: -16000, xMax: 7466.6, yMin: -19199.9, yMax: 16000 },
    voids: [
      { x: 5534, y: -5078, reach: 400 },
      { x: 5359, y: -6834, reach: 400 },
      { x: 6413, y: -4727, reach: 400 },
    ],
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

export function pointsOf(route: number[], map: MapId): Point[] {
  const points: Point[] = []
  for (let i = 0; i < route.length; i += 2) points.push({ map, x: route[i], y: route[i + 1] })
  return points
}

export function nearestSpot(home: Point, routes: number[][] | undefined, from: Point): Point {
  let best: Point = { map: home.map, x: home.x, y: home.y }
  if (!routes || from.map !== home.map) return best
  let least = Infinity
  for (const route of routes) {
    for (let i = 2; i < route.length; i += 2) {
      const ax = route[i - 2]
      const ay = route[i - 1]
      const dx = route[i] - ax
      const dy = route[i + 1] - ay
      const span = dx * dx + dy * dy
      const along = span ? Math.max(0, Math.min(1, ((from.x - ax) * dx + (from.y - ay) * dy) / span)) : 0
      const x = ax + along * dx
      const y = ay + along * dy
      const off = Math.hypot(from.x - x, from.y - y)
      if (off < least) {
        least = off
        best = { map: home.map, x, y }
      }
    }
  }
  return best
}

export function distanceBetween(a: Point, b: Point): number | null {
  return a.map === b.map ? Math.hypot(a.x - b.x, a.y - b.y) : null
}
