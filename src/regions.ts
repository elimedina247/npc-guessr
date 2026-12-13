export interface Grid {
  xMax: number
  yMax: number
  cols: number
  rows: number
  cells: Uint16Array
}

const REACH = 2
const VOTE_PASSES = 3
const FILL_SHARE = 0.6
const SHORE = 2
const EASE_PASSES = 2

function voted(cells: Uint8Array, cols: number, rows: number, kinds: number) {
  const next = new Uint8Array(cells.length)
  const counts = new Uint8Array(kinds + 1)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts.fill(0)
      let seen = 0
      let charted = 0
      let best = 0
      for (let r = Math.max(0, row - REACH); r <= Math.min(rows - 1, row + REACH); r++) {
        for (let c = Math.max(0, col - REACH); c <= Math.min(cols - 1, col + REACH); c++) {
          seen++
          const kind = cells[r * cols + c]
          if (!kind) continue
          charted++
          counts[kind]++
          if (!best || counts[kind] > counts[best]) best = kind
        }
      }
      const own = cells[row * cols + col]
      if (own) next[row * cols + col] = counts[own] === counts[best] ? own : best
      else if (charted >= FILL_SHARE * seen) next[row * cols + col] = best
    }
  }
  return next
}

function inland(cells: Uint8Array, cols: number, rows: number) {
  let core = Uint8Array.from(cells, (kind) => (kind ? 1 : 0))
  for (let pass = 0; pass < SHORE; pass++) {
    const next = new Uint8Array(core.length)
    for (let row = 1; row < rows - 1; row++) {
      for (let col = 1; col < cols - 1; col++) {
        const i = row * cols + col
        next[i] =
          core[i] &
          core[i - 1] &
          core[i + 1] &
          core[i - cols] &
          core[i + cols] &
          core[i - cols - 1] &
          core[i - cols + 1] &
          core[i + cols - 1] &
          core[i + cols + 1]
      }
    }
    core = next
  }
  return core
}

function eased(points: number[][]) {
  const last = points.length - 1
  const closed = last > 2 && points[0][0] === points[last][0] && points[0][1] === points[last][1]
  let line = closed ? points.slice(0, last) : points
  const count = line.length
  for (let pass = 0; pass < EASE_PASSES; pass++) {
    line = line.map((point, i) => {
      if (!closed && (i === 0 || i === count - 1)) return point
      const before = line[(i + count - 1) % count]
      const after = line[(i + 1) % count]
      return [(before[0] + 2 * point[0] + after[0]) / 4, (before[1] + 2 * point[1] + after[1]) / 4]
    })
  }
  return closed ? [...line, line[0]] : line
}

function traced(cells: Uint8Array, core: Uint8Array, cols: number, rows: number) {
  const stride = cols + 1
  const span = stride * (rows + 1)
  const links = new Map<number, number[]>()
  const link = (a: number, b: number) => {
    links.set(a, [...(links.get(a) ?? []), b])
    links.set(b, [...(links.get(b) ?? []), a])
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col
      if (!core[i]) continue
      if (col + 1 < cols && core[i + 1] && cells[i + 1] !== cells[i]) {
        link(row * stride + col + 1, (row + 1) * stride + col + 1)
      }
      if (row + 1 < rows && core[i + cols] && cells[i + cols] !== cells[i]) {
        link((row + 1) * stride + col, (row + 1) * stride + col + 1)
      }
    }
  }
  const used = new Set<number>()
  const edge = (a: number, b: number) => Math.min(a, b) * span + Math.max(a, b)
  const lines: number[][] = []
  const walk = (from: number, to: number) => {
    const line = [from, to]
    used.add(edge(from, to))
    let before = from
    let at = to
    for (;;) {
      const onward = links.get(at)!
      if (onward.length !== 2) break
      const next = onward[0] === before ? onward[1] : onward[0]
      if (used.has(edge(at, next))) break
      used.add(edge(at, next))
      line.push(next)
      before = at
      at = next
    }
    lines.push(line)
  }
  for (const [node, onward] of links) {
    if (onward.length === 2) continue
    for (const next of onward) if (!used.has(edge(node, next))) walk(node, next)
  }
  for (const [node, onward] of links) {
    for (const next of onward) if (!used.has(edge(node, next))) walk(node, next)
  }
  return lines.map((line) => eased(line.map((node) => [node % stride, Math.floor(node / stride)])))
}

export function chart(grid: Grid, topOf: (id: number) => number) {
  const { cols, rows } = grid
  const ids = [0]
  const kindOf = new Map<number, number>()
  let cells = new Uint8Array(grid.cells.length)
  grid.cells.forEach((raw, i) => {
    const top = raw ? topOf(raw) : 0
    if (!top) return
    let kind = kindOf.get(top)
    if (!kind) {
      kind = ids.length
      ids.push(top)
      kindOf.set(top, kind)
    }
    cells[i] = kind
  })
  for (let pass = 0; pass < VOTE_PASSES; pass++) cells = voted(cells, cols, rows, ids.length - 1)
  return {
    owners: Uint16Array.from(cells, (kind) => ids[kind]),
    lines: traced(cells, inland(cells, cols, rows), cols, rows),
  }
}
