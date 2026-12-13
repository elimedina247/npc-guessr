import type { MapId } from './geo'

export type Side = 'H' | 'A'
export type Fame = 0 | 1 | 2

export interface Npc {
  id: number
  name: string
  title: string | null
  display: number
  map: MapId
  x: number
  y: number
  zone: number
  side: Side | 'N'
  fame: Fame
  minLevel: number
  maxLevel: number
  rank: number
  flags: number
  routes?: number[][]
}

interface PoolFile {
  zones: Record<string, string>
  npcs: Npc[]
}

export const MIX: Fame[] = [0, 0, 1, 1, 2]
export const ROUNDS = MIX.length
export const sideNames: Record<Side, string> = { H: 'Horde', A: 'Alliance' }

const LAUNCH = new Date(2026, 11, 12)
const SHUFFLE_SEED = 20261212
const ORDER_SEED = 7919
const SEED_SPAN = 4294967296
const DAY_MS = 86_400_000
const sideSeeds: Record<Side, number> = { H: 0, A: 10 }

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / SEED_SPAN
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
  const byId = new Map(file.npcs.map((npc) => [npc.id, npc]))
  const perDay = [0, 1, 2].map((fame) => MIX.filter((slot) => slot === fame).length)

  const tiersFor = (side: Side) =>
    [0, 1, 2].map((fame) =>
      shuffled(
        file.npcs.filter((npc) => npc.fame === fame && (npc.side === side || npc.side === 'N')),
        SHUFFLE_SEED + sideSeeds[side] + fame,
      ),
    )
  const tiers: Record<Side, Npc[][]> = { H: tiersFor('H'), A: tiersFor('A') }

  return {
    size: file.npcs.length,
    byId: (id: number) => byId.get(id),
    zoneName: (npc: Npc) => file.zones[npc.zone],
    dailyPicks(day: number, side: Side) {
      const used = [0, 0, 0]
      const picks = MIX.map((fame) => {
        const list = tiers[side][fame]
        const index = (day - 1) * perDay[fame] + used[fame]++
        return list[((index % list.length) + list.length) % list.length]
      })
      return shuffled(picks, ORDER_SEED + sideSeeds[side] + day * 100)
    },
    randomPicks(side: Side, seen: Set<number>) {
      const taken = new Set<number>()
      const picks = MIX.map((fame) => {
        const list = tiers[side][fame]
        let fresh = list.filter((npc) => !seen.has(npc.id) && !taken.has(npc.id))
        if (fresh.length === 0) {
          for (const npc of list) seen.delete(npc.id)
          fresh = list.filter((npc) => !taken.has(npc.id))
        }
        const pick = fresh[Math.floor(Math.random() * fresh.length)]
        taken.add(pick.id)
        return pick
      })
      return shuffled(picks, Math.floor(Math.random() * SEED_SPAN))
    },
  }
}
