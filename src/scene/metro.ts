import { range } from './geometry.js'

export interface Stop {
  /** The station, as an index in the list of names. */
  key: string
  column: number
  row: number
  /** The lines that stop here, with the place of each line in the station. */
  lines: { line: number; port: number }[]
}
export interface Metro {
  columns: number
  /** The row of each line. */
  rows: number[]
  stops: Stop[]
  /** The stops of each line, in order. */
  routes: number[][]
}

/** The longest path to each stop, or undefined when the order has a loop. */
function layers(count: number, edges: readonly [number, number][]) {
  const out: number[][] = range(count).map(() => [])
  const waiting = new Array<number>(count).fill(0)
  for (const [a, b] of edges) {
    out[a].push(b)
    waiting[b]++
  }
  const level = new Array<number>(count).fill(0)
  const queue = range(count).filter((i) => !waiting[i])
  let done = 0
  for (let q = 0; q < queue.length; q++) {
    const a = queue[q]
    done++
    for (const b of out[a]) {
      level[b] = Math.max(level[b], level[a] + 1)
      if (!--waiting[b]) queue.push(b)
    }
  }
  return done === count ? level : undefined
}

const permutations = (n: number): number[][] =>
  n < 2
    ? [range(n)]
    : permutations(n - 1).flatMap((p) => range(n).map((i) => [...p.slice(0, i), n - 1, ...p.slice(i)]))

/**
 * Place lines with shared stations on a grid. Each line has its own row and always
 * goes to the right. A shared station is in the row of one of its lines, so a line
 * never goes through a station where it does not stop.
 */
export function metro(lines: readonly (readonly string[])[], most: number): Metro {
  const keys: string[] = []
  const users: Set<number>[] = []
  const shared = new Map<string, number>()
  const edges: [number, number][] = []
  const routes = lines.map(() => [] as number[])
  lines.forEach((names, li) => {
    for (const name of names) {
      const last = routes[li][routes[li].length - 1]
      const known = shared.get(name)
      if (known !== undefined && !users[known].has(li)) {
        const test = last === undefined ? edges : [...edges, [last, known] as [number, number]]
        const level = layers(keys.length, test)
        if (level && Math.max(...level) < most) {
          if (last !== undefined) edges.push([last, known])
          users[known].add(li)
          routes[li].push(known)
          continue
        }
      }
      // A new station, or a second place for a station that would make a loop.
      const id = keys.length
      keys.push(name)
      users.push(new Set([li]))
      if (known === undefined) shared.set(name, id)
      if (last !== undefined) edges.push([last, id])
      routes[li].push(id)
    }
  })
  const left = layers(keys.length, edges) ?? keys.map(() => 0)
  const columns = Math.max(0, ...left) + 1
  const right = (
    layers(
      keys.length,
      edges.map(([a, b]): [number, number] => [b, a]),
    ) ?? keys.map(() => 0)
  ).map((v) => columns - 1 - v)
  // Shared stations stay as far left as possible. The others share the space between them.
  const column = [...left]
  for (const route of routes) {
    let i = 0
    while (i < route.length) {
      if (users[route[i]].size > 1) {
        i++
        continue
      }
      let j = i
      while (j < route.length && users[route[j]].size === 1) j++
      const before = i ? column[route[i - 1]] : Math.max(-1, left[route[i]] - 1)
      const after = j < route.length ? column[route[j]] : Math.min(columns, right[route[j - 1]] + 1)
      const count = j - i
      for (let k = 0; k < count; k++) {
        const c = Math.round(before + ((k + 1) * (after - before)) / (count + 1))
        column[route[i + k]] = Math.max(before + 1 + k, Math.min(after - (count - k), c))
      }
      i = j
    }
  }
  // Put lines with the same stations near each other.
  const hubs = users.filter((u) => u.size > 1).map((u) => [...u])
  const cost = (row: readonly number[]) =>
    hubs.reduce((a, u) => {
      const r = u.map((l) => row[l])
      return a + (Math.max(...r) - Math.min(...r)) ** 1.5
    }, 0)
  let rows = range(lines.length)
  let best = cost(rows)
  const attempt = (row: number[]) => {
    const v = cost(row)
    if (v < best - 1e-9) {
      best = v
      rows = row
    }
  }
  if (lines.length <= 7) for (const p of permutations(lines.length)) attempt(p)
  else
    for (let turn = 0; turn < 12; turn++)
      for (let i = 0; i < rows.length; i++)
        for (let j = i + 1; j < rows.length; j++) {
          const next = [...rows]
          ;[next[i], next[j]] = [next[j], next[i]]
          attempt(next)
        }
  const middle = (lines.length - 1) / 2
  const stops = keys.map((key, i): Stop => {
    const own = [...users[i]].sort((a, b) => rows[a] - rows[b])
    const far = (r: number) =>
      own.reduce((a, l) => a + Math.abs(rows[l] - r), 0) + Math.abs(r - middle) * 0.01
    const row = own.map((l) => rows[l]).reduce((a, b) => (far(b) < far(a) ? b : a))
    const base = own.findIndex((l) => rows[l] === row)
    return { key, column: column[i], row, lines: own.map((line, k) => ({ line, port: k - base })) }
  })
  return { columns, rows, stops, routes }
}
