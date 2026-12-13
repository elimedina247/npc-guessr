import type { Point } from './geo'

export interface RoundResult {
  npc: number
  guess: Point
  distance: number | null
  score: number
}

const keyFor = (day: number) => `npc-guessr:day:${day}`

export function loadResults(day: number): RoundResult[] {
  try {
    const raw = localStorage.getItem(keyFor(day))
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveResults(day: number, results: RoundResult[]) {
  try {
    localStorage.setItem(keyFor(day), JSON.stringify(results))
  } catch {
    return
  }
}
