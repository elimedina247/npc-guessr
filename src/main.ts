import './style.css'
import { loadAtlas } from './atlas'
import { createBoard } from './board'
import {
  ROUNDS,
  dayNumber,
  loadPool,
  msUntilTomorrow,
  portraitUrl,
  sideNames,
  type Npc,
  type Side,
} from './daily'
import { chooseEdition, edition, editionNames, editions, gameNames } from './edition'
import { distanceBetween, nearestSpot, type Point } from './geo'
import { MAX_SCORE, scoreFor, tierEmoji, tierOf } from './scoring'
import { loadDaily, loadInfinite, loadSide, saveDaily, saveInfinite, saveSide, type RoundResult } from './store'

interface Game {
  mode: 'daily' | 'infinite'
  side: Side
  day: number
  picks: Npc[]
  results: RoundResult[]
}

const [pool, atlas] = await Promise.all([loadPool(), loadAtlas()])
const requestedDay = Number(new URLSearchParams(location.search).get('day'))
const dayOverridden = Number.isInteger(requestedDay) && requestedDay > 0
const today = () => (dayOverridden ? requestedDay : dayNumber())

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="top">
    <div class="brand">
      <h1><button type="button" class="home">NPC Guessr</button></h1>
      <span class="day"></span>
    </div>
    <div class="pips"></div>
    <span class="total"></span>
  </header>
  <main class="layout">
    <aside class="panel"></aside>
    <section class="board"></section>
  </main>
  <footer class="legal">Unofficial fan project, not affiliated with or endorsed by Blizzard Entertainment. World of Warcraft and its art are trademarks and property of Blizzard Entertainment.</footer>`

const panel = app.querySelector<HTMLElement>('.panel')!
const pips = app.querySelector<HTMLElement>('.pips')!
const total = app.querySelector<HTMLElement>('.total')!
const dayLabel = app.querySelector<HTMLElement>('.day')!

let side = loadSide()
let game: Game | null = null
let pending: Point | null = null

const board = createBoard(app.querySelector<HTMLElement>('.board')!, atlas, (point) => {
  pending = point
  const button = panel.querySelector<HTMLButtonElement>('button.primary')
  if (button) button.disabled = false
})

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
const format = (value: number) => value.toLocaleString('en-US')
const totalOf = (results: RoundResult[]) => results.reduce((sum, result) => sum + result.score, 0)
const maxTotal = format(MAX_SCORE * ROUNDS)
const siteUrl = new URL(import.meta.env.BASE_URL, location.href).href

function matching(saved: RoundResult[], picks: Npc[]) {
  const kept: RoundResult[] = []
  for (const result of saved.slice(0, ROUNDS)) {
    if (result.npc !== picks[kept.length].id) break
    kept.push(result)
  }
  return kept
}

function dailyGame(forSide: Side): Game {
  const day = today()
  const picks = pool.dailyPicks(day, forSide)
  return { mode: 'daily', side: forSide, day, picks, results: matching(loadDaily(day, forSide), picks) }
}

function dailyStats() {
  const now = today()
  const sides: Side[] = ['H', 'A']
  const totals = new Map<number, number>()
  for (let day = 1; day <= now; day++) {
    for (const option of sides) {
      const results = matching(loadDaily(day, option), pool.dailyPicks(day, option))
      if (results.length >= ROUNDS) totals.set(day, Math.max(totals.get(day) ?? 0, totalOf(results)))
    }
  }
  let streak = 0
  for (let day = totals.has(now) ? now : now - 1; totals.has(day); day--) streak++
  return { streak, played: totals.size, best: Math.max(0, ...totals.values()) }
}

function statsRow() {
  const stats = dailyStats()
  if (stats.played === 0) return ''
  const cell = (value: string, label: string) => `<div><dd>${value}</dd><dt>${label}</dt></div>`
  return `
    <dl class="stats">
      ${cell(String(stats.streak), 'Day streak')}
      ${cell(String(stats.played), stats.played === 1 ? 'Daily played' : 'Dailies played')}
      ${cell(format(stats.best), 'Best daily')}
    </dl>`
}

function unfinishedSet(forSide: Side): Game | null {
  const state = loadInfinite(forSide)
  const picks = state.picks.map((id) => pool.byId(id)).filter((npc): npc is Npc => npc !== undefined)
  if (picks.length !== ROUNDS) return null
  const results = matching(state.results, picks)
  return results.length < ROUNDS ? { mode: 'infinite', side: forSide, day: 0, picks, results } : null
}

function newSet(forSide: Side): Game {
  const state = loadInfinite(forSide)
  const seen = new Set(state.seen)
  const picks = pool.randomPicks(forSide, seen)
  for (const npc of picks) seen.add(npc.id)
  saveInfinite(forSide, { picks: picks.map((npc) => npc.id), results: [], seen: [...seen], best: state.best })
  return { mode: 'infinite', side: forSide, day: 0, picks, results: [] }
}

function saveGame(current: Game) {
  if (current.mode === 'daily') {
    saveDaily(current.day, current.side, current.results)
    return
  }
  const state = loadInfinite(current.side)
  const finished = current.results.length >= ROUNDS
  const best = finished ? Math.max(state.best, totalOf(current.results)) : state.best
  saveInfinite(current.side, { ...state, results: current.results, best })
}

function describeDistance(result: RoundResult, npc: Npc) {
  if (result.distance === null) return 'Wrong continent'
  return `${format(Math.round(result.distance))} yd ${npc.routes ? 'from its route' : 'away'}`
}

function reveal(npc: Npc, result: RoundResult) {
  board.reveal(result.guess, nearestSpot(npc, npc.routes, result.guess), npc.zone, npc.routes)
}

function stepRow(label: string) {
  return `<p class="step"><span>${label}</span><button type="button" class="menu">Menu</button></p>`
}

function card(npc: Npc) {
  return `
    <div class="card">
      <div class="portrait"><img src="${portraitUrl(npc)}" alt="" referrerpolicy="no-referrer" /></div>
      <div class="who">
        <h2>${escapeHtml(npc.name)}</h2>
        ${npc.title ? `<p class="title">&lt;${escapeHtml(npc.title)}&gt;</p>` : ''}
      </div>
    </div>`
}

function roundLabel(index: number) {
  return stepRow(`NPC ${index + 1} of ${ROUNDS}`)
}

function renderHeader() {
  if (!game) {
    dayLabel.textContent = `${editionNames[edition]} · Day ${today()}`
    pips.innerHTML = ''
    total.textContent = ''
    return
  }
  const { picks, results } = game
  dayLabel.textContent = `${editionNames[edition]} · ${game.mode === 'daily' ? `Day ${game.day}` : 'Infinite'} · ${sideNames[game.side]}`
  pips.innerHTML = picks
    .map((_, index) => {
      const result = results[index]
      const state = result ? tierOf(result.score) : index === results.length ? 'current' : ''
      return `<span class="pip ${state}"></span>`
    })
    .join('')
  total.textContent = `${format(totalOf(results))} pts`
}

function play(next: Game) {
  game = next
  if (next.results.length >= ROUNDS) showSummary(next)
  else showRound(next, next.results.length)
}

function showMenu() {
  game = null
  pending = null
  board.clear()
  board.setLocked(true)
  const daily = dailyGame(side)
  const unfinished = unfinishedSet(side)
  const best = loadInfinite(side).best
  const played = daily.results.length
  const dailyNote =
    played >= ROUNDS
      ? `Day ${daily.day} · ${format(totalOf(daily.results))} pts`
      : played > 0
        ? `Day ${daily.day} · ${played} of ${ROUNDS} played`
        : `Day ${daily.day} · the same five for everyone on your side`
  const infiniteNote = unfinished
    ? `Set in progress · ${unfinished.results.length} of ${ROUNDS} played`
    : best > 0
      ? `Best set ${format(best)} pts`
      : 'Five random NPCs, as many sets as you like'
  const options: Side[] = ['H', 'A']
  panel.innerHTML = `
    <p class="step"><span>Game version</span></p>
    <div class="sides" role="group" aria-label="Game version">
      ${editions
        .map(
          (option) =>
            `<button type="button" class="side edition" data-edition="${option}" aria-pressed="${option === edition}">${editionNames[option]}</button>`,
        )
        .join('')}
    </div>
    <p class="hint">NPCs and maps from ${gameNames[edition]}. Each version keeps its own daily five and progress.</p>
    <p class="step"><span>Choose your side</span></p>
    <div class="sides" role="group" aria-label="Side">
      ${options
        .map(
          (option) =>
            `<button type="button" class="side side-${option}" data-side="${option}" aria-pressed="${option === side}">${sideNames[option]}</button>`,
        )
        .join('')}
    </div>
    <p class="hint">You get NPCs friendly to your side, and neutral ones always. Each five has two famous NPCs, two lesser known and one obscure, in a mixed order.</p>
    <button type="button" class="primary mode" data-mode="daily"><span>Daily five</span><small>${dailyNote}</small></button>
    <button type="button" class="secondary mode" data-mode="infinite"><span>Infinite mode</span><small>${infiniteNote}</small></button>
    ${statsRow()}`

  for (const button of panel.querySelectorAll<HTMLButtonElement>('.edition')) {
    button.addEventListener('click', () => chooseEdition(button.dataset.edition === 'classic' ? 'classic' : 'forever'))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-side]')) {
    button.addEventListener('click', () => {
      side = button.dataset.side === 'A' ? 'A' : 'H'
      saveSide(side)
      showMenu()
    })
  }
  panel.querySelector('[data-mode="daily"]')!.addEventListener('click', () => play(dailyGame(side)))
  panel
    .querySelector('[data-mode="infinite"]')!
    .addEventListener('click', () => play(unfinishedSet(side) ?? newSet(side)))
  renderHeader()
}

function showRound(current: Game, index: number) {
  pending = null
  board.clear()
  board.setLocked(false)
  panel.innerHTML = `
    ${roundLabel(index)}
    ${card(current.picks[index])}
    <p class="hint">Where does this NPC stand? Open a continent, then a zone, drop a pin and lock it in.</p>
    <button type="button" class="primary" disabled>Lock in guess</button>`
  panel.querySelector('button.primary')!.addEventListener('click', () => lockIn(current, index))
  renderHeader()
}

function lockIn(current: Game, index: number) {
  if (!pending) return
  const npc = current.picks[index]
  const distance = distanceBetween(pending, nearestSpot(npc, npc.routes, pending))
  current.results.push({ npc: npc.id, guess: pending, distance, score: scoreFor(distance) })
  saveGame(current)
  showOutcome(current, index)
}

function showOutcome(current: Game, index: number) {
  const npc = current.picks[index]
  const result = current.results[index]
  const last = index === ROUNDS - 1
  board.setLocked(true)
  reveal(npc, result)
  panel.innerHTML = `
    ${roundLabel(index)}
    ${card(npc)}
    <div class="outcome ${tierOf(result.score)}">
      <p class="zone">${escapeHtml(pool.zoneName(npc))}</p>
      <p class="distance">${describeDistance(result, npc)}</p>
      <p class="points">+${format(result.score)}</p>
    </div>
    <button type="button" class="primary">${last ? 'See results' : 'Next NPC'}</button>`
  panel
    .querySelector('button.primary')!
    .addEventListener('click', () => (last ? showSummary(current) : showRound(current, index + 1)))
  renderHeader()
}

function shareText(current: Game) {
  const squares = current.results.map((result) => tierEmoji[tierOf(result.score)]).join('')
  const what = current.mode === 'daily' ? `day ${current.day}` : 'infinite'
  const lines = [
    `NPC Guessr ${editionNames[edition]} ${what} · ${sideNames[current.side]}`,
    `${format(totalOf(current.results))} / ${maxTotal}`,
    squares,
  ]
  const streak = current.mode === 'daily' ? dailyStats().streak : 0
  if (streak > 1) lines.push(`🔥 ${streak} day streak`)
  lines.push(siteUrl)
  return lines.join('\n')
}

function wireCopy(button: HTMLButtonElement, current: Game) {
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareText(current))
      button.textContent = 'Copied'
    } catch {
      button.textContent = 'Copy failed'
    }
    window.setTimeout(() => (button.textContent = 'Copy result'), 1600)
  })
}

function countdown() {
  const seconds = Math.max(0, Math.floor(msUntilTomorrow() / 1000))
  const part = (value: number) => String(value).padStart(2, '0')
  return `${part(Math.floor(seconds / 3600))}:${part(Math.floor((seconds % 3600) / 60))}:${part(seconds % 60)}`
}

function showSummary(current: Game) {
  const daily = current.mode === 'daily'
  const { picks, results } = current
  board.setLocked(true)
  board.clear()
  panel.innerHTML = `
    ${stepRow(daily ? `Day ${current.day} results` : 'Infinite set results')}
    <p class="final"><strong>${format(totalOf(results))}</strong> / ${maxTotal}</p>
    <ol class="recap">
      ${picks
        .map((npc, index) => {
          const result = results[index]
          return `
        <li>
          <button type="button" class="row" data-index="${index}">
            <img src="${portraitUrl(npc)}" alt="" referrerpolicy="no-referrer" />
            <span class="who"><b>${escapeHtml(npc.name)}</b><small>${escapeHtml(pool.zoneName(npc))} &middot; ${describeDistance(result, npc)}</small></span>
            <span class="pts ${tierOf(result.score)}">${format(result.score)}</span>
          </button>
        </li>`
        })
        .join('')}
    </ol>
    ${
      daily
        ? `<button type="button" class="primary copy">Copy result</button>
    ${statsRow()}
    <p class="next">New NPCs in <span class="countdown">${countdown()}</span></p>
    <button type="button" class="secondary again">Play infinite mode</button>`
        : `<button type="button" class="primary again">Play again</button>
    <button type="button" class="secondary copy">Copy result</button>
    <p class="next">Best set ${format(loadInfinite(current.side).best)} pts</p>`
    }`

  for (const row of panel.querySelectorAll<HTMLButtonElement>('.row')) {
    row.addEventListener('click', () => {
      const index = Number(row.dataset.index)
      for (const other of panel.querySelectorAll('.row')) other.classList.toggle('active', other === row)
      reveal(picks[index], results[index])
    })
  }

  wireCopy(panel.querySelector<HTMLButtonElement>('button.copy')!, current)
  panel
    .querySelector('button.again')!
    .addEventListener('click', () => play(unfinishedSet(current.side) ?? newSet(current.side)))
  if (!daily) {
    renderHeader()
    return
  }

  const clock = panel.querySelector<HTMLElement>('.countdown')!
  const timer = window.setInterval(() => {
    if (!clock.isConnected) {
      window.clearInterval(timer)
      return
    }
    if (!dayOverridden && dayNumber() !== current.day) {
      location.reload()
      return
    }
    clock.textContent = countdown()
  }, 1000)
  renderHeader()
}

panel.addEventListener('click', (event) => {
  if ((event.target as Element).closest('.menu')) showMenu()
})
app.querySelector('.home')!.addEventListener('click', showMenu)

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || document.activeElement instanceof HTMLButtonElement) return
  panel.querySelector<HTMLButtonElement>('button.primary:not(:disabled)')?.click()
})

showMenu()
