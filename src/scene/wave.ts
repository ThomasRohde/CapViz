import type { Link, Node } from '../model/types.js'

/** The time at which each capability feels that `start` stops. A link without a delay is one step. */
export function wave(links: readonly Link[], start: Node, timed: boolean) {
  const out = new Map<Node, { to: Node; time: number }[]>()
  for (const l of links) {
    const list = out.get(l.from) ?? []
    list.push({ to: l.to, time: timed ? (l.delay ?? 24) : 1 })
    out.set(l.from, list)
  }
  const time = new Map<Node, number>([[start, 0]])
  const from = new Map<Node, Node>()
  const open = new Set([start])
  while (open.size) {
    let now: Node | undefined
    for (const x of open) if (!now || time.get(x)! < time.get(now)!) now = x
    open.delete(now!)
    for (const { to, time: t } of out.get(now!) ?? []) {
      const v = time.get(now!)! + t
      if (v < (time.get(to) ?? Infinity)) {
        time.set(to, v)
        from.set(to, now!)
        open.add(to)
      }
    }
  }
  return { time, from }
}

export const hours = (h: number) =>
  h < 1
    ? Math.round(h * 60) + ' min'
    : h < 24
      ? Math.round(h) + ' h'
      : h < 24 * 14
        ? Math.round(h / 24) + ' d'
        : Math.round(h / 168) + ' w'
