import type { MapId } from './geo'

export interface Npc {
  id: number
  name: string
  title: string | null
  display: number
  map: MapId
  x: number
  y: number
  zone: number
  minLevel: number
  maxLevel: number
  rank: number
  flags: number
}

interface PoolFile {
  zones: Record<string, string>
  npcs: Npc[]
}

export const ROUNDS = 5
const LAUNCH = new Date(2026, 11, 12)
const SHUFFLE_SEED = 20261212
const DAY_MS = 86_400_000

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: T[], seed: number) {
  const out = [...items]
  const random = mulberry32(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const held = out[i]
    out[i] = out[j]
    out[j] = held
  }
  return out
}

export function dayNumber(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((today.getTime() - LAUNCH.getTime()) / DAY_MS) + 1
}

export function msUntilTomorrow(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()
}

export function portraitUrl(npc: Npc) {
  return `https://wow.zamimg.com/modelviewer/classic/webthumbs/npc/${npc.display & 255}/${npc.display}.webp`
}

export async function loadPool() {
  const response = await fetch(`${import.meta.env.BASE_URL}npcs.json`)
  const file: PoolFile = await response.json()
  const order = shuffled(file.npcs, SHUFFLE_SEED)
  return {
    size: order.length,
    picksFor(day: number) {
      const start = ((((day - 1) * ROUNDS) % order.length) + order.length) % order.length
      return Array.from({ length: ROUNDS }, (_, i) => order[(start + i) % order.length])
    },
    zoneName: (npc: Npc) => file.zones[npc.zone],
  }
}
