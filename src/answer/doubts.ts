import type { Atlas } from '../model/atlas.js'
import type { ItemSet } from '../model/types.js'
import type { Support, View } from '../views/view.js'
import { listed, many, number, percent } from './say.js'

/** The items of a set that have capabilities, and how many capabilities are in more than one of them. */
export function sharing(set: ItemSet) {
  const items = set.items.filter((i) => i.nodes.length)
  const times = new Map<unknown, number>()
  for (const item of items) for (const node of item.nodes) times.set(node, (times.get(node) ?? 0) + 1)
  return { items: items.length, shared: [...times.values()].filter((n) => n > 1).length }
}

// A view can have all its data and still tell the wrong story, or none. These views need two items or more.
const compares = ['periodic', 'patchwork', 'spectrum', 'transit', 'loom', 'receipt']
// And these look for capabilities that are in two items.
const shares = ['periodic', 'spectrum', 'transit']
const times = ['shockwave', 'outage']

/** What a person must know before they trust a view that is ready. */
export function doubts(atlas: Atlas, view: View, { encoding }: Pick<Support, 'encoding'>): string[] {
  const out: string[] = []
  for (const c of view.channels) {
    const used = encoding[c.key]
    if (used === undefined || (c.optional && view.channels.length > 1)) continue
    const best = c.roles?.[0]
    if (c.kind === 'measure') {
      const m = atlas.measures.get(String(used))!
      if (best && m.role !== best) out.push(`it shows ${m.label}, and its question is about ${best}`)
      if (m.coverage < 0.8) out.push(`${m.label} is known for ${percent(m.coverage)} only`)
      if (m.type === 'number' || m.type === 'date') {
        const values = new Set(atlas.leaves.map((l) => atlas.number(m, l)).filter((v) => v !== undefined))
        if (values.size === 1) out.push(`${m.label} is the same for all`)
      }
    }
    if (c.kind === 'measures') {
      const all = [used].flat().map((k) => atlas.measures.get(k)!)
      // A view that needs one quality has one role for it. Others take several numbers for one capability.
      if (all.some((m) => !m.role || !c.roles?.includes(m.role)))
        out.push(`it compares ${listed(all.map((m) => m.label))}, which are not parts of one quality`)
    }
    if (c.kind === 'set') {
      const set = atlas.sets.get(String(used))!
      const { items, shared } = sharing(set)
      if (best && set.role !== best) out.push(`it shows ${set.label}, and its question is about ${best}`)
      if (items < 2 && compares.includes(view.id)) out.push(`${set.label} has one item only`)
      else if (!shared && shares.includes(view.id)) out.push(`no capability is in two of ${set.label}`)
    }
    if (c.kind === 'links' && times.includes(view.id)) {
      const untimed = atlas.written.filter((l) => l.delay === undefined).length
      if (untimed)
        out.push(
          `${number(untimed)} of ${many(atlas.written.length, 'link')} have no delay, so the hours are a guess`,
        )
    }
  }
  return out
}
