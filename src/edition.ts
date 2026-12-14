export type Edition = 'forever' | 'classic'

const EDITION_KEY = 'npc-guessr:edition'

function stored(): Edition {
  try {
    return localStorage.getItem(EDITION_KEY) === 'classic' ? 'classic' : 'forever'
  } catch {
    return 'forever'
  }
}

export const edition: Edition = stored()
export const editions: Edition[] = ['forever', 'classic']
export const editionNames: Record<Edition, string> = { forever: 'Forever', classic: 'Classic' }
export const gameNames: Record<Edition, string> = {
  forever: 'World of Warcraft: Forever',
  classic: 'World of Warcraft Classic',
}

const artSet = edition === 'forever' ? 'classicplus' : 'classic'

export const dataUrl = (file: string) => `${import.meta.env.BASE_URL}${edition === 'forever' ? 'forever/' : ''}${file}`
export const mapArtUrl = (id: number) => `https://wow.zamimg.com/images/wow/${artSet}/maps/enus/original/${id}.jpg`
export const portraitArtUrl = (display: number) =>
  `https://wow.zamimg.com/modelviewer/${artSet}/webthumbs/npc/${display & 255}/${display}.webp`
export const storagePrefix = edition === 'forever' ? 'npc-guessr:forever:' : 'npc-guessr:'
export const editionSeed = edition === 'forever' ? 1000 : 0

export function chooseEdition(next: Edition) {
  if (next === edition) return
  try {
    localStorage.setItem(EDITION_KEY, next)
  } catch {
    return
  }
  location.reload()
}
