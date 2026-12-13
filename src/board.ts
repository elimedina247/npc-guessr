import type { Atlas, Zone } from './atlas'
import { SEA } from './paint'
import {
  WORLD_ART,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  distanceBetween,
  fromBoard,
  pointsOf,
  toBoard,
  type Point,
} from './geo'

interface Frame {
  left: number
  top: number
  width: number
  height: number
}

const PAN_THRESHOLD = 6
const EDGE = 14
const MAX_UPSCALE = 1.5
const GLIDE_MS = 650
const FADE_MS = 400
const WHEEL_STEP = 30
const WHEEL_WINDOW_MS = 250
const LEVEL_COOLDOWN_MS = 500
const PINCH_IN = 1.25
const PINCH_OUT = 0.8
const AT_BASE = 1.02
const WORLD_NAME = 'Azeroth'
const LIT = [255, 240, 190]
const LIT_FILL = 85
const LIT_EDGE = 215
const LIT_RIM = 2

const worldFrame: Frame = { left: 0, top: 0, width: WORLD_WIDTH, height: WORLD_HEIGHT }

const spot = (bx: number, by: number) => `${bx.toFixed(2)} ${by.toFixed(2)}`

const pinArt = `<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C5.9 1 1 5.9 1 12c0 8.2 11 19 11 19s11-10.8 11-19C23 5.9 18.1 1 12 1z"/><circle cx="12" cy="12" r="4"/></svg>`

export function createBoard(host: HTMLElement, atlas: Atlas, onPick: (point: Point) => void) {
  host.innerHTML = `
    <div class="world" style="width:${WORLD_WIDTH}px;height:${WORLD_HEIGHT}px">
      <img class="world-art" src="${WORLD_ART}" alt="${WORLD_NAME}" draggable="false" referrerpolicy="no-referrer"
        style="width:${WORLD_WIDTH}px;height:${WORLD_HEIGHT}px" />
      <div class="shade"></div>
      <canvas class="lit" width="${WORLD_WIDTH}" height="${WORLD_HEIGHT}"></canvas>
      <svg class="trace" viewBox="0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}" width="${WORLD_WIDTH}" height="${WORLD_HEIGHT}"><path class="route casing" /><path class="route" /><line /></svg>
      <div class="pin guess" hidden>${pinArt}</div>
      <div class="pin answer" hidden>${pinArt}</div>
    </div>
    <div class="place">
      <button type="button" class="out" aria-label="Zoom out" hidden>&larr;</button>
      <span></span>
    </div>
    <div class="zoom">
      <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
      <button type="button" data-zoom="out" aria-label="Zoom out">&minus;</button>
    </div>`

  const world = host.querySelector<HTMLElement>('.world')!
  const shade = host.querySelector<HTMLElement>('.shade')!
  const lit = host.querySelector<HTMLCanvasElement>('.lit')!
  const pen = lit.getContext('2d')!
  const glow = pen.createImageData(WORLD_WIDTH, WORLD_HEIGHT)
  const guessPin = host.querySelector<HTMLElement>('.pin.guess')!
  const answerPin = host.querySelector<HTMLElement>('.pin.answer')!
  const trace = host.querySelector<SVGSVGElement>('.trace')!
  const line = trace.querySelector('line')!
  const routeLines = trace.querySelectorAll('.route')
  const placeName = host.querySelector<HTMLElement>('.place span')!
  const outButton = host.querySelector<HTMLButtonElement>('.place .out')!

  let scale = 1
  let tx = 0
  let ty = 0
  let minScale = 1
  let fitted = false
  let locked = false
  let level: Zone | null = null
  let frame = worldFrame
  let art: HTMLImageElement | null = null
  let litZone: Zone | null = null
  let guess: Point | null = null
  let travel = 0
  let pinched = false
  let pinchRatio = 1
  let pinchSpent = false
  let wheelSum = 0
  let wheelAt = 0
  let cooldownUntil = 0
  const pointers = new Map<number, { x: number; y: number }>()
  const warmed = new Set<number>()

  const size = () => host.getBoundingClientRect()
  const artDensity = () => (level ? WORLD_WIDTH / frame.width : 1)
  const maxScale = () => Math.max(minScale, artDensity() * MAX_UPSCALE)
  const atBase = () => scale <= minScale * AT_BASE

  function frameOf(zone: Zone | null): Frame {
    if (!zone) return worldFrame
    const corner = toBoard({ map: zone.map, x: zone.xMax, y: zone.yMax })
    const opposite = toBoard({ map: zone.map, x: zone.xMin, y: zone.yMin })
    return { left: corner.bx, top: corner.by, width: opposite.bx - corner.bx, height: opposite.by - corner.by }
  }

  function apply() {
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
    world.style.setProperty('--inv', String(1 / scale))
  }

  function settle() {
    const { width, height } = size()
    const w = frame.width * scale
    const h = frame.height * scale
    const originX = -frame.left * scale
    const originY = -frame.top * scale
    tx = w <= width ? originX + (width - w) / 2 : Math.min(originX, Math.max(originX + width - w, tx))
    ty = h <= height ? originY + (height - h) / 2 : Math.min(originY, Math.max(originY + height - h, ty))
    apply()
  }

  function measure() {
    const { width, height } = size()
    minScale = Math.min(Math.max(1, width - 2 * EDGE) / frame.width, Math.max(1, height - 2 * EDGE) / frame.height)
  }

  function fit() {
    measure()
    scale = minScale
    settle()
  }

  function zoomAt(cx: number, cy: number, factor: number) {
    const next = Math.min(maxScale(), Math.max(minScale, scale * factor))
    const ratio = next / scale
    tx = cx - (cx - tx) * ratio
    ty = cy - (cy - ty) * ratio
    scale = next
    settle()
  }

  function glide(action: () => void) {
    world.classList.add('gliding')
    action()
    window.setTimeout(() => world.classList.remove('gliding'), GLIDE_MS)
  }

  function pointAt(clientX: number, clientY: number) {
    const shown = world.getBoundingClientRect()
    const shownScale = shown.width / WORLD_WIDTH
    const point = fromBoard((clientX - shown.left) / shownScale, (clientY - shown.top) / shownScale)
    return point && (!level || point.map === level.map) ? point : null
  }

  function childAt(point: Point | null): Zone | null {
    if (!point) return null
    if (!level) return atlas.landOf(point.map)
    if (atlas.isLand(level)) return atlas.regionAt(point)
    const zone = atlas.zoneAt(point)
    return zone && zone.host === level.id ? zone : null
  }

  function warm(zone: Zone) {
    if (warmed.has(zone.id)) return
    warmed.add(zone.id)
    const image = new Image()
    image.referrerPolicy = 'no-referrer'
    image.src = atlas.imageOf(zone)
  }

  function light(zone: Zone | null) {
    const shape = zone && atlas.shapeOf(zone)
    const next = shape ? zone : null
    if (next === litZone) return
    litZone = next
    lit.classList.toggle('shown', shape !== null)
    if (!shape) return
    const { regions, kind } = shape
    const within = (i: number) => (kind === null ? regions[i] !== SEA : regions[i] === kind)
    const pixels = glow.data
    for (let i = 0; i < regions.length; i++) {
      const at = i * 4
      if (!within(i)) {
        pixels[at + 3] = 0
        continue
      }
      const col = i % WORLD_WIDTH
      const row = (i - col) / WORLD_WIDTH
      let inside = col >= LIT_RIM && col < WORLD_WIDTH - LIT_RIM && row >= LIT_RIM && row < WORLD_HEIGHT - LIT_RIM
      for (let step = 1; inside && step <= LIT_RIM; step++) {
        const down = step * WORLD_WIDTH
        inside = within(i - step) && within(i + step) && within(i - down) && within(i + down)
      }
      pixels[at] = LIT[0]
      pixels[at + 1] = LIT[1]
      pixels[at + 2] = LIT[2]
      pixels[at + 3] = inside ? LIT_FILL : LIT_EDGE
    }
    pen.putImageData(glow, 0, 0)
    const rect = frameOf(shape.land)
    lit.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`
  }

  function describe(hovered: Zone | null) {
    placeName.textContent = (hovered ?? level)?.name ?? WORLD_NAME
    outButton.hidden = !level
    host.classList.toggle('opens', hovered !== null)
    light(hovered)
  }

  function showArt(zone: Zone | null) {
    const previous = art
    art = null
    shade.classList.toggle('shown', zone !== null)
    if (!zone) {
      if (previous) {
        previous.classList.remove('shown')
        window.setTimeout(() => previous.remove(), FADE_MS)
      }
      return
    }
    const rect = frameOf(zone)
    const image = document.createElement('img')
    image.className = 'zone-art'
    image.alt = zone.name
    image.draggable = false
    image.referrerPolicy = 'no-referrer'
    image.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`
    const retire = () => previous?.remove()
    image.addEventListener('load', () => {
      image.getBoundingClientRect()
      image.classList.add('shown')
      image.addEventListener('transitionend', retire, { once: true })
      window.setTimeout(retire, FADE_MS * 4)
    })
    image.addEventListener('error', retire)
    image.src = atlas.imageOf(zone)
    world.insertBefore(image, lit)
    art = image
    warmed.add(zone.id)
  }

  function setLevel(zone: Zone | null) {
    if (zone === level) return
    level = zone
    frame = frameOf(zone)
    showArt(zone)
    describe(null)
  }

  function enter(zone: Zone | null) {
    cooldownUntil = performance.now() + LEVEL_COOLDOWN_MS
    wheelSum = 0
    setLevel(zone)
    glide(fit)
  }

  const leave = () => enter(level ? atlas.parentOf(level) : null)

  function wheelCommits(delta: number, now: number) {
    if (now - wheelAt > WHEEL_WINDOW_MS || Math.sign(delta) !== Math.sign(wheelSum)) wheelSum = 0
    wheelSum += delta
    wheelAt = now
    return Math.abs(wheelSum) >= WHEEL_STEP
  }

  function place(pin: HTMLElement, point: Point) {
    const { bx, by } = toBoard(point)
    pin.style.left = `${bx}px`
    pin.style.top = `${by}px`
    pin.hidden = false
  }

  function frameAround(points: Point[]) {
    const spots = points.map(toBoard)
    const { width, height } = size()
    const left = Math.min(...spots.map((spot) => spot.bx))
    const right = Math.max(...spots.map((spot) => spot.bx))
    const top = Math.min(...spots.map((spot) => spot.by))
    const bottom = Math.max(...spots.map((spot) => spot.by))
    const margin = Math.min(width, height) * 0.25
    const wanted = Math.min(
      (width - 2 * margin) / Math.max(right - left, 1),
      (height - 2 * margin) / Math.max(bottom - top, 1),
    )
    measure()
    scale = Math.min(maxScale(), Math.max(minScale, wanted))
    tx = width / 2 - ((left + right) / 2) * scale
    ty = height / 2 - ((top + bottom) / 2) * scale
    settle()
  }

  function pickAt(clientX: number, clientY: number) {
    if (locked) return
    const point = pointAt(clientX, clientY)
    if (!point) return
    guess = point
    place(guessPin, point)
    onPick(point)
  }

  host.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target as Element).closest('.zoom, .place')) return
    host.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.size === 1) {
      travel = 0
      pinched = false
      pinchRatio = 1
      pinchSpent = false
    } else {
      pinched = true
    }
  })

  host.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId)
    if (!previous) {
      if (event.pointerType === 'mouse') {
        const hovered = childAt(pointAt(event.clientX, event.clientY))
        if (hovered) warm(hovered)
        describe(hovered)
      }
      return
    }
    const rect = size()
    if (pointers.size === 1) {
      const dx = event.clientX - previous.x
      const dy = event.clientY - previous.y
      travel += Math.abs(dx) + Math.abs(dy)
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (travel > PAN_THRESHOLD) {
        world.classList.remove('gliding')
        tx += dx
        ty += dy
        settle()
      }
      return
    }
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)![1]
    const before = Math.hypot(previous.x - other.x, previous.y - other.y)
    const after = Math.hypot(event.clientX - other.x, event.clientY - other.y)
    const factor = before > 0 ? after / before : 1
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinchSpent) return
    pinchRatio *= factor
    const midX = (event.clientX + other.x) / 2
    const midY = (event.clientY + other.y) / 2
    const child = pinchRatio >= PINCH_IN ? childAt(pointAt(midX, midY)) : null
    if (child || (pinchRatio <= PINCH_OUT && level && atBase())) {
      pinchSpent = true
      if (child) enter(child)
      else leave()
      return
    }
    tx += (event.clientX - previous.x) / 2
    ty += (event.clientY - previous.y) / 2
    world.classList.remove('gliding')
    zoomAt(midX - rect.left, midY - rect.top, factor)
  })

  const release = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return
    pointers.delete(event.pointerId)
    if (event.type !== 'pointerup' || pointers.size > 0 || pinched || travel > PAN_THRESHOLD) return
    if (performance.now() < cooldownUntil) return
    const child = childAt(pointAt(event.clientX, event.clientY))
    if (child) enter(child)
    else pickAt(event.clientX, event.clientY)
  }
  host.addEventListener('pointerup', release)
  host.addEventListener('pointercancel', release)
  host.addEventListener('pointerleave', () => describe(null))

  host.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      const now = performance.now()
      if (now < cooldownUntil) return
      const rect = size()
      const child = event.deltaY < 0 ? childAt(pointAt(event.clientX, event.clientY)) : null
      const leaving = event.deltaY > 0 && level !== null && atBase()
      if (child || leaving) {
        if (!wheelCommits(event.deltaY, now)) return
        if (child) enter(child)
        else leave()
        return
      }
      world.classList.remove('gliding')
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * 0.0015))
    },
    { passive: false },
  )

  host.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    if (level) leave()
  })

  outButton.addEventListener('click', leave)

  host.querySelector('.zoom')!.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!button) return
    const rect = size()
    if (button.dataset.zoom === 'in') {
      const child = childAt(guess ?? pointAt(rect.left + rect.width / 2, rect.top + rect.height / 2))
      if (child) enter(child)
      else glide(() => zoomAt(rect.width / 2, rect.height / 2, 1.6))
    } else if (!atBase()) {
      glide(fit)
    } else if (level) {
      leave()
    }
  })

  new ResizeObserver(() => {
    const wasFit = !fitted || atBase()
    measure()
    scale = wasFit ? minScale : Math.max(scale, minScale)
    fitted = true
    settle()
  }).observe(host)

  describe(null)

  return {
    setLocked(value: boolean) {
      locked = value
      host.classList.toggle('locked', value)
    },
    clear() {
      guess = null
      guessPin.hidden = true
      answerPin.hidden = true
      line.classList.remove('shown')
      for (const path of routeLines) path.classList.remove('shown')
      setLevel(null)
      glide(fit)
    },
    reveal(guessed: Point, answer: Point, zoneId: number, routes: number[][] = []) {
      guess = guessed
      place(guessPin, guessed)
      place(answerPin, answer)
      const from = toBoard(guessed)
      const to = toBoard(answer)
      line.setAttribute('x1', String(from.bx))
      line.setAttribute('y1', String(from.by))
      line.setAttribute('x2', String(to.bx))
      line.setAttribute('y2', String(to.by))
      line.classList.toggle('shown', distanceBetween(guessed, answer) !== null)
      const walked = routes.map((route) => pointsOf(route, answer.map))
      const drawn = walked
        .map((points) => `M${points.map((point) => toBoard(point)).map(({ bx, by }) => spot(bx, by)).join('L')}`)
        .join('')
      for (const path of routeLines) {
        path.setAttribute('d', drawn)
        path.classList.toggle('shown', routes.length > 0)
      }
      const shown = [guessed, answer, ...walked.flat()]
      const home = atlas.zone(zoneId)
      const candidates = [home, home && atlas.hostOf(home), atlas.regionAt(answer)]
      const holding = (points: Point[]) =>
        candidates.find((zone) => zone && points.every((point) => atlas.contains(zone, point)))
      const shared = holding(shown) ?? holding([guessed, answer])
      setLevel(shared ?? (guessed.map === answer.map ? atlas.landOf(answer.map) : null))
      glide(() => (shared ? fit() : frameAround(shown)))
    },
  }
}
