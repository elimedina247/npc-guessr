import type { Side } from './daily'
import { storagePrefix } from './edition'
import type { Point } from './geo'

export interface RoundResult {
  npc: number
  guess: Point
  distance: number | null
  score: number
}

export interface InfiniteState {
  picks: number[]
  results: RoundResult[]
  seen: number[]
  best: number
}

const SIDE_KEY = 'npc-guessr:side'
const dailyKey = (day: number, side: Side) => `${storagePrefix}day:${day}:${side}`
const infiniteKey = (side: Side) => `${storagePrefix}infinite:${side}`

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

export const loadSide = (): Side => (read<string>(SIDE_KEY, 'H') === 'A' ? 'A' : 'H')
export const saveSide = (side: Side) => write(SIDE_KEY, side)

export const loadDaily = (day: number, side: Side) => read<RoundResult[]>(dailyKey(day, side), [])
export const saveDaily = (day: number, side: Side, results: RoundResult[]) => write(dailyKey(day, side), results)

export function loadInfinite(side: Side): InfiniteState {
  const saved = read<Partial<InfiniteState>>(infiniteKey(side), {})
  return {
    picks: Array.isArray(saved.picks) ? saved.picks : [],
    results: Array.isArray(saved.results) ? saved.results : [],
    seen: Array.isArray(saved.seen) ? saved.seen : [],
    best: typeof saved.best === 'number' ? saved.best : 0,
  }
}

export const saveInfinite = (side: Side, state: InfiniteState) => write(infiniteKey(side), state)
