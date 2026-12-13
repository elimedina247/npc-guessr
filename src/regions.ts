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
  return Uint16Array.from(cells, (kind) => ids[kind])
}
