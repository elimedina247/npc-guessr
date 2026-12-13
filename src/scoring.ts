export const MAX_SCORE = 5000
const PERFECT_WITHIN = 40
const FALLOFF = 2000

export type Tier = 'great' | 'good' | 'fair' | 'poor' | 'miss'

export const tierEmoji: Record<Tier, string> = {
  great: '🟩',
  good: '🟨',
  fair: '🟧',
  poor: '🟥',
  miss: '⬛',
}

export function scoreFor(distance: number | null) {
  if (distance === null) return 0
  if (distance <= PERFECT_WITHIN) return MAX_SCORE
  return Math.round(MAX_SCORE * Math.exp(-(distance - PERFECT_WITHIN) / FALLOFF))
}

export function tierOf(score: number): Tier {
  if (score >= 4500) return 'great'
  if (score >= 3000) return 'good'
  if (score >= 1500) return 'fair'
  if (score > 0) return 'poor'
  return 'miss'
}
