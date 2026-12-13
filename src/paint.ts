export interface Hollow {
  col: number
  row: number
  reach: number
}

export const SEA = 255
export const HOLLOW = 254
const SHORE = 253

const SATURATION = 0.55
const RIDGE_RADIUS = 4
const RIDGE_GAIN = 2
const SEED_DEPTH = 12
const SEA_DEPTH = 2
const NARROWS = 3
const TOLL = 8
const FRAME = 24
const HOLLOW_CORE = 1 / 3
const SMOOTH_REACH = 2
const SMOOTH_PASSES = 2

export function regionsFrom(
  art: Uint8ClampedArray,
  width: number,
  height: number,
  guess: Uint8Array,
  hollows: Hollow[],
) {
  const count = width * height

  const around = (i: number, visit: (j: number) => void) => {
    const col = i % width
    if (col > 0) visit(i - 1)
    if (col < width - 1) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i + width < count) visit(i + width)
  }

  const light = new Float32Array(count)
  const vivid = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const red = art[i * 4]
    const green = art[i * 4 + 1]
    const blue = art[i * 4 + 2]
    const most = Math.max(red, green, blue)
    light[i] = 0.299 * red + 0.587 * green + 0.114 * blue
    vivid[i] = most > 0 && (most - Math.min(red, green, blue)) / most > SATURATION ? 1 : 0
  }

  const stride = width + 1
  const sums = new Float64Array(stride * (height + 1))
  for (let row = 0; row < height; row++) {
    let run = 0
    for (let col = 0; col < width; col++) {
      run += light[row * width + col]
      sums[(row + 1) * stride + col + 1] = sums[row * stride + col + 1] + run
    }
  }
  const ridge = new Uint8Array(count)
  for (let row = 0; row < height; row++) {
    const top = Math.max(0, row - RIDGE_RADIUS)
    const bottom = Math.min(height, row + RIDGE_RADIUS + 1)
    for (let col = 0; col < width; col++) {
      const left = Math.max(0, col - RIDGE_RADIUS)
      const right = Math.min(width, col + RIDGE_RADIUS + 1)
      const total =
        sums[bottom * stride + right] - sums[top * stride + right] - sums[bottom * stride + left] + sums[top * stride + left]
      const darker = total / ((right - left) * (bottom - top)) - light[row * width + col]
      ridge[row * width + col] = Math.max(0, Math.min(255, Math.round(darker * RIDGE_GAIN)))
    }
  }

  const seen = new Uint8Array(count)
  let sea: number[] = []
  for (let start = 0; start < count; start++) {
    if (vivid[start] || seen[start]) continue
    const body = [start]
    seen[start] = 1
    for (let head = 0; head < body.length; head++) {
      around(body[head], (j) => {
        if (vivid[j] || seen[j]) return
        seen[j] = 1
        body.push(j)
      })
    }
    if (body.length > sea.length) sea = body
  }

  const kinds = new Uint8Array(count)
  for (let i = 0; i < count; i++) kinds[i] = vivid[i] ? guess[i] : SHORE
  for (const i of sea) kinds[i] = SEA

  const depth = new Uint16Array(count)
  let rim: number[] = []
  for (let i = 0; i < count; i++) {
    const col = i % width
    let edge = col === 0 || col === width - 1 || i < width || i >= count - width
    if (!edge) {
      around(i, (j) => {
        if (kinds[j] !== kinds[i]) edge = true
      })
    }
    if (edge) {
      depth[i] = 1
      rim.push(i)
    }
  }
  for (let level = 2; rim.length; level++) {
    const next: number[] = []
    for (const i of rim) {
      around(i, (j) => {
        if (depth[j]) return
        depth[j] = level
        next.push(j)
      })
    }
    rim = next
  }
  const deepest = new Uint16Array(256)
  for (let i = 0; i < count; i++) deepest[kinds[i]] = Math.max(deepest[kinds[i]], depth[i])

  const regions = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const kind = kinds[i]
    if (kind === SEA) {
      if (depth[i] > SEA_DEPTH) regions[i] = SEA
    } else if (kind && kind !== SHORE && depth[i] > Math.min(SEED_DEPTH, deepest[kind] / 2)) {
      regions[i] = kind
    }
  }
  let border: number[] = []
  for (let i = 0; i < count; i++) {
    const col = i % width
    if (col > 0 && col < width - 1 && i >= width && i < count - width) continue
    regions[i] = SEA
    border.push(i)
  }
  for (let step = 1; step < FRAME; step++) {
    const next: number[] = []
    for (const i of border) {
      around(i, (j) => {
        if (regions[j] || !vivid[j] || guess[j]) return
        regions[j] = SEA
        next.push(j)
      })
    }
    border = next
  }
  for (const hollow of hollows) {
    const core = hollow.reach * HOLLOW_CORE
    for (let row = Math.max(0, Math.floor(hollow.row - hollow.reach)); row <= Math.min(height - 1, hollow.row + hollow.reach); row++) {
      for (let col = Math.max(0, Math.floor(hollow.col - hollow.reach)); col <= Math.min(width - 1, hollow.col + hollow.reach); col++) {
        const off = Math.hypot(col - hollow.col, row - hollow.row)
        if (off > hollow.reach) continue
        const i = row * width + col
        if (off <= core) regions[i] = HOLLOW
        else if (regions[i] !== SEA) regions[i] = 0
      }
    }
  }

  const queues: number[][] = Array.from({ length: 256 }, () => [])
  for (let i = 0; i < count; i++) {
    if (!regions[i]) continue
    let open = false
    around(i, (j) => {
      if (!regions[j]) open = true
    })
    if (open) queues[0].push(i)
  }
  for (let level = 0; level < 256; level++) {
    const queue = queues[level]
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]
      around(i, (j) => {
        if (regions[j]) return
        regions[j] = regions[i]
        const toll = !vivid[j] && depth[j] <= NARROWS ? TOLL : 0
        queues[Math.min(255, Math.max(level + toll, ridge[j]))].push(j)
      })
    }
  }

  let settled = regions
  const votes = new Uint16Array(256)
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const next = settled.slice()
    for (let row = SMOOTH_REACH; row < height - SMOOTH_REACH; row++) {
      for (let col = SMOOTH_REACH; col < width - SMOOTH_REACH; col++) {
        const i = row * width + col
        const own = settled[i]
        votes.fill(0)
        let best = own
        let mixed = false
        for (let down = -SMOOTH_REACH; down <= SMOOTH_REACH; down++) {
          for (let across = -SMOOTH_REACH; across <= SMOOTH_REACH; across++) {
            const kind = settled[i + down * width + across]
            if (kind !== own) mixed = true
            votes[kind]++
            if (votes[kind] > votes[best]) best = kind
          }
        }
        if (mixed) next[i] = best
      }
    }
    settled = next
  }

  const claimed = new Uint8Array(count)
  const pieces: { kind: number; body: number[] }[] = []
  const largest = new Uint32Array(256)
  for (let start = 0; start < count; start++) {
    const kind = settled[start]
    if (claimed[start] || !kind || kind >= SHORE) continue
    const body = [start]
    claimed[start] = 1
    for (let head = 0; head < body.length; head++) {
      around(body[head], (j) => {
        if (claimed[j] || settled[j] !== kind) return
        claimed[j] = 1
        body.push(j)
      })
    }
    pieces.push({ kind, body })
    largest[kind] = Math.max(largest[kind], body.length)
  }
  for (const { kind, body } of pieces) {
    if (body.length === largest[kind]) continue
    votes.fill(0)
    let best = SEA
    for (const i of body) {
      around(i, (j) => {
        const beside = settled[j]
        if (beside === kind) return
        votes[beside]++
        if (votes[beside] > votes[best]) best = beside
      })
    }
    if (best < SHORE) for (const i of body) settled[i] = best
  }
  return settled
}
