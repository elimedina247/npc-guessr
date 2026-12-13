import './style.css'
import { loadAtlas } from './atlas'
import { createBoard } from './board'
import { ROUNDS, dayNumber, loadPool, msUntilTomorrow, portraitUrl, type Npc } from './daily'
import { distanceBetween, type Point } from './geo'
import { MAX_SCORE, scoreFor, tierEmoji, tierOf } from './scoring'
import { loadResults, saveResults, type RoundResult } from './store'

const [pool, atlas] = await Promise.all([loadPool(), loadAtlas()])
const requestedDay = Number(new URLSearchParams(location.search).get('day'))
const dayOverridden = Number.isInteger(requestedDay) && requestedDay > 0
const day = dayOverridden ? requestedDay : dayNumber()
const picks = pool.picksFor(day)

const results: RoundResult[] = []
for (const saved of loadResults(day).slice(0, ROUNDS)) {
  if (saved.npc !== picks[results.length].id) break
  results.push(saved)
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="top">
    <h1>NPC Guessr</h1>
    <span class="day">Day ${day}</span>
    <div class="pips"></div>
    <span class="total"></span>
  </header>
  <main class="layout">
    <aside class="panel"></aside>
    <section class="board"></section>
  </main>`

const panel = app.querySelector<HTMLElement>('.panel')!
const pips = app.querySelector<HTMLElement>('.pips')!
const total = app.querySelector<HTMLElement>('.total')!

let pending: Point | null = null

const board = createBoard(app.querySelector<HTMLElement>('.board')!, atlas, (point) => {
  pending = point
  const button = panel.querySelector<HTMLButtonElement>('button.primary')
  if (button) button.disabled = false
})

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
const format = (value: number) => value.toLocaleString('en-US')
const totalScore = () => results.reduce((sum, result) => sum + result.score, 0)

function describeDistance(result: RoundResult) {
  return result.distance === null ? 'Wrong continent' : `${format(Math.round(result.distance))} yd away`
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

function renderHeader() {
  pips.innerHTML = picks
    .map((_, index) => {
      const result = results[index]
      const state = result ? tierOf(result.score) : index === results.length ? 'current' : ''
      return `<span class="pip ${state}"></span>`
    })
    .join('')
  total.textContent = `${format(totalScore())} pts`
}

function showRound(index: number) {
  pending = null
  board.clear()
  board.setLocked(false)
  panel.innerHTML = `
    <p class="step">NPC ${index + 1} of ${ROUNDS}</p>
    ${card(picks[index])}
    <p class="hint">Where does this NPC stand? Zoom into a zone, drop a pin, then lock it in.</p>
    <button type="button" class="primary" disabled>Lock in guess</button>`
  panel.querySelector('button.primary')!.addEventListener('click', () => lockIn(index))
  renderHeader()
}

function lockIn(index: number) {
  if (!pending) return
  const npc = picks[index]
  const distance = distanceBetween(pending, npc)
  results.push({ npc: npc.id, guess: pending, distance, score: scoreFor(distance) })
  saveResults(day, results)
  showOutcome(index)
}

function showOutcome(index: number) {
  const npc = picks[index]
  const result = results[index]
  const last = index === ROUNDS - 1
  board.setLocked(true)
  board.reveal(result.guess, npc, npc.zone)
  panel.innerHTML = `
    <p class="step">NPC ${index + 1} of ${ROUNDS}</p>
    ${card(npc)}
    <div class="outcome ${tierOf(result.score)}">
      <p class="zone">${escapeHtml(pool.zoneName(npc))}</p>
      <p class="distance">${describeDistance(result)}</p>
      <p class="points">+${format(result.score)}</p>
    </div>
    <button type="button" class="primary">${last ? 'See results' : 'Next NPC'}</button>`
  panel
    .querySelector('button.primary')!
    .addEventListener('click', () => (last ? showSummary() : showRound(index + 1)))
  renderHeader()
}

function shareText() {
  const squares = results.map((result) => tierEmoji[tierOf(result.score)]).join('')
  return `NPC Guessr day ${day}\n${format(totalScore())} / ${format(MAX_SCORE * ROUNDS)}\n${squares}`
}

function countdown() {
  const seconds = Math.max(0, Math.floor(msUntilTomorrow() / 1000))
  const part = (value: number) => String(value).padStart(2, '0')
  return `${part(Math.floor(seconds / 3600))}:${part(Math.floor((seconds % 3600) / 60))}:${part(seconds % 60)}`
}

function showSummary() {
  board.setLocked(true)
  board.clear()
  panel.innerHTML = `
    <p class="step">Day ${day} results</p>
    <p class="final"><strong>${format(totalScore())}</strong> / ${format(MAX_SCORE * ROUNDS)}</p>
    <ol class="recap">
      ${picks
        .map((npc, index) => {
          const result = results[index]
          return `
        <li>
          <button type="button" class="row" data-index="${index}">
            <img src="${portraitUrl(npc)}" alt="" referrerpolicy="no-referrer" />
            <span class="who"><b>${escapeHtml(npc.name)}</b><small>${escapeHtml(pool.zoneName(npc))} &middot; ${describeDistance(result)}</small></span>
            <span class="pts ${tierOf(result.score)}">${format(result.score)}</span>
          </button>
        </li>`
        })
        .join('')}
    </ol>
    <button type="button" class="primary">Copy result</button>
    <p class="next">New NPCs in <span class="countdown">${countdown()}</span></p>`

  for (const row of panel.querySelectorAll<HTMLButtonElement>('.row')) {
    row.addEventListener('click', () => {
      const index = Number(row.dataset.index)
      for (const other of panel.querySelectorAll('.row')) other.classList.toggle('active', other === row)
      board.reveal(results[index].guess, picks[index], picks[index].zone)
    })
  }

  const share = panel.querySelector<HTMLButtonElement>('button.primary')!
  share.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareText())
      share.textContent = 'Copied'
    } catch {
      share.textContent = 'Copy failed'
    }
    window.setTimeout(() => (share.textContent = 'Copy result'), 1600)
  })

  const clock = panel.querySelector<HTMLElement>('.countdown')!
  const timer = window.setInterval(() => {
    if (!clock.isConnected) {
      window.clearInterval(timer)
      return
    }
    if (!dayOverridden && dayNumber() !== day) {
      location.reload()
      return
    }
    clock.textContent = countdown()
  }, 1000)
  renderHeader()
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || document.activeElement instanceof HTMLButtonElement) return
  panel.querySelector<HTMLButtonElement>('button.primary:not(:disabled)')?.click()
})

if (results.length >= ROUNDS) showSummary()
else showRound(results.length)
