import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { levelName, shareOf } from '../model/count.js'
import { sum } from '../scene/geometry.js'
import { circle, g, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { decimal, list, lower } from './view.js'
import type { Context, Data, Param } from './view.js'
import { splitOf } from './work.js'

// Marks on a map: what people know about a capability, such as its pain points, risks and projects. Each kind has
// its own shape and colour. With one kind and few things, each thing has a number, and the legend has its name.

/** The shapes in a square of 10 by 10, and the word for one thing when the label does not give it. */
const signs: Readonly<Record<string, { shape: string; color: string; one: string }>> = {
  issues: {
    shape: 'M6.4 0L1.4 5.7H4.4L3.4 10L8.8 3.9H5.6L6.4 0Z',
    color: '#C2410C',
    one: 'pain point',
  },
  risks: {
    shape: 'M5 .5L9.9 9.5H.1ZM4.4 3.7V6.6H5.6V3.7ZM4.4 7.3V8.5H5.6V7.3Z',
    color: '#A11235',
    one: 'risk',
  },
  programmes: {
    shape: 'M1.2 0H2.5V.8H9.4L7.5 3.5L9.4 6.2H2.5V10H1.2Z',
    color: '#1D5FA8',
    one: 'project',
  },
  policies: {
    shape: 'M5 0L9.2 1.5V4.8C9.2 7.5 7.4 9.2 5 10C2.6 9.2 .8 7.5 .8 4.8V1.5Z',
    color: '#5B4A8A',
    one: 'policy',
  },
  goals: {
    shape: 'M5 .2L6.4 3.4L9.9 3.8L7.3 6.1L8 9.6L5 7.8L2 9.6L2.7 6.1L.1 3.8L3.6 3.4Z',
    color: '#0B6E4F',
    one: 'goal',
  },
}
const plain = { shape: 'M5 .6A4.4 4.4 0 1 1 4.99 .6Z', color: '#42525A', one: 'item' }

/** People add these to a model to see them on the map. Nothing else shows them, so they are there from the start. */
const asked = ['issues', 'risks', 'policies']
/** With more things than this, a legend with all names takes too much of the picture. */
const mostNames = 12
/** The size of a row that needs more room, as a part of the usual one. */
const smallest = 0.8
const paper = '#FFFFFF'
const ink = '#102B35'

const NONE = 'none'
const ALL = 'all'

const usable = (atlas: Atlas) => [...atlas.sets.values()].filter((s) => s.items.some((i) => i.nodes.length))
const isSign = (s: ItemSet) => s.role !== undefined && s.role in signs
/** The sets that a choice of marks stands for: one, all with a sign of their own, or none. */
export const markedSets = (atlas: Atlas, choice: unknown): ItemSet[] =>
  usable(atlas).filter((s) => (choice === ALL ? isSign(s) : s.id === choice))

const isTrouble = (s: ItemSet) => s.role === 'issues' || s.role === 'risks'
const workIn = (atlas: Atlas) => usable(atlas).find((s) => s.role === 'programmes')
/** The marked sets, and the projects: a map with risks also tells which of them no project works on. */
export function setsBehind(atlas: Atlas, choice: unknown): ItemSet[] {
  const sets = markedSets(atlas, choice)
  const work = sets.some(isTrouble) ? workIn(atlas) : undefined
  return work && !sets.includes(work) ? [...sets, work] : sets
}

/** The choice of what the marks stand for. A model without a list has no choice. */
export function markParam({ atlas }: Pick<Data, 'atlas'>): Param[] {
  const sets = usable(atlas)
  if (!sets.length) return []
  const own = sets.filter(isSign)
  const first = own.find((s) => asked.includes(s.role!))
  return [
    {
      key: 'marks',
      label: 'Marks',
      type: 'choice',
      options: [
        { value: NONE, label: 'None' },
        ...(own.length > 1
          ? [
              {
                value: ALL,
                label:
                  'All: ' +
                  list(
                    own.map((s) => lower(s.label)),
                    own.length,
                  ),
              },
            ]
          : []),
        ...sets.map((s) => ({ value: s.id, label: s.label })),
      ],
      default: !first ? NONE : own.length > 1 ? ALL : first.id,
    },
  ]
}

/**
 * The choice of marks for a part of a model, with the signs of the complete one. A part can lose a list, and with one
 * list `All` is no choice any more.
 */
export function marksOfPart(part: Atlas, whole: Atlas, given: unknown): string {
  const [param] = markParam({ atlas: whole })
  if (param?.type !== 'choice') return NONE
  const choice = param.options.some((o) => o.value === given) ? given : param.default
  const sets = markedSets(part, choice)
  return !sets.length ? NONE : sets.length > 1 ? ALL : sets[0].id
}

/** One set on the map. */
interface Kind {
  set: ItemSet
  shape: string
  color: string
  one: string
  many: string
  /** The things with a sign: those on a capability, without the projects that have ended. */
  items: readonly Item[]
  /** The number of projects that have ended. */
  over: number
  /** The number of each thing, when the legend has the names. */
  numbers?: ReadonlyMap<Item, number>
}

/** The word for one of a set, from its label: "risk", "change programme". */
function words(set: ItemSet): { one: string; many: string } {
  const label = lower(set.label.trim())
  if (/[^aeiou]ies$/.test(label)) return { one: label.slice(0, -3) + 'y', many: label }
  if (/(ss|sh|ch|x)es$/.test(label)) return { one: label.slice(0, -2), many: label }
  if (/[a-z][^su]s$/i.test(label)) return { one: label.slice(0, -1), many: label }
  const one = signs[set.role ?? '']?.one ?? plain.one
  return { one, many: one.replace(/y$/, 'ie') + 's' }
}

/** What stands in one box. Without a kind, it tells how many more marks there are. */
interface Piece {
  kind?: Kind
  /** A number of the legend, or the count of a kind with more than one thing here. */
  text: string
  width: number
}

export class Marks {
  readonly kinds: readonly Kind[]
  private readonly own = new Map<Node, Map<Kind, Item[]>>()
  /** True when a row has no room for all its marks. */
  private short = false

  constructor(private readonly c: Context) {
    const sets = markedSets(c.atlas, c.param('marks'))
    this.kinds = sets.map((set) => {
      const { shape, color } = signs[set.role ?? ''] ?? plain
      // A project that has ended works on nothing now, so it has no sign.
      const { live, over } =
        set.role === 'programmes'
          ? splitOf(c.atlas, set)
          : { live: set.items.filter((i) => i.nodes.length), over: [] }
      const named = sets.length === 1 && live.length > 0 && live.length <= mostNames
      return {
        set,
        shape,
        color,
        ...words(set),
        items: live,
        over: over.length,
        ...(named ? { numbers: new Map(live.map((item, i) => [item, i + 1])) } : {}),
      }
    })
    for (const kind of this.kinds)
      for (const item of kind.items)
        for (const node of item.nodes) {
          const all = this.own.get(node) ?? new Map<Kind, Item[]>()
          this.own.set(node, all.set(kind, [...(all.get(kind) ?? []), item]))
        }
  }

  get any(): boolean {
    return this.kinds.length > 0
  }
  has(node: Node): boolean {
    return this.own.has(node)
  }
  /** The things of one kind in a visible capability. */
  private of(node: Node, kind: Kind): readonly Item[] {
    return this.own.get(node)?.get(kind) ?? []
  }

  // Drawing ---------------------------------------------------------------------------------------

  /** The parts of the row in one box. `size` is the height of the letters. */
  private pieces(node: Node, size: number, room: number): Piece[] {
    const { text } = this.c
    const wide = (s: string) => (s ? text.width(s, size, 700) : 0)
    const [first] = this.kinds
    if (first?.numbers) {
      const all = this.of(node, first).map((i) => first.numbers!.get(i)!)
      const pill = (s: string) => ({
        kind: first,
        text: s,
        width: Math.max(size * 1.35, wide(s) + size * 0.8),
      })
      const pills = all.sort((a, b) => a - b).map((v) => pill(String(v)))
      if (widthOf(pills, size) <= room) return pills
      // The last pill tells how many more there are.
      for (let n = pills.length - 1; n > 0; n--) {
        const some = [...pills.slice(0, n), pill('+' + (pills.length - n))]
        if (widthOf(some, size) <= room) return some
      }
      return [pill('+' + pills.length)]
    }
    const icons = this.kinds
      .map((kind) => ({ kind, count: this.of(node, kind).length }))
      .filter((q) => q.count)
      .map(({ kind, count }) => {
        const s = count > 1 ? String(count) : ''
        return { kind, text: s, width: size * 0.95 + (s ? size * 0.14 + wide(s) : 0) }
      })
    // A sign without a number means one, so no number goes away. The row gets a little smaller, and then the last
    // signs become one number for all of them.
    const fits = (all: readonly Piece[]) => (widthOf(all, size) + size * 0.7) * smallest <= room
    const more = (from: number) => {
      const text =
        '+' +
        sum(
          this.kinds
            .map((k) => this.of(node, k).length)
            .filter((n) => n)
            .slice(from),
        )
      return { text, width: wide(text) }
    }
    for (let n = icons.length; n > 0; n--) {
      const some = n < icons.length ? [...icons.slice(0, n), more(n)] : icons
      if (fits(some)) return some
    }
    return icons.length ? [more(0)] : []
  }

  /** The width of the row of a capability, with its own ground. */
  width(node: Node, size: number, room = Infinity): number {
    const all = this.pieces(node, size, room)
    if (!all.length) return 0
    return widthOf(all, size) + (all[0].kind?.numbers ? 0 : size * 0.7)
  }

  /** The row of one capability. `x` is its middle, or its right end, and `y` is the middle of the letters. */
  row(node: Node, x: number, y: number, size: number, room = Infinity, end = false): Mark | undefined {
    const all = this.pieces(node, size, room)
    if (!all.length) return undefined
    const full = this.width(node, size, room)
    const small = Math.min(1, room / full)
    const left = end ? x - full * small : x - (full * small) / 2
    const high = size * 1.32
    const numbered = !!all[0].kind?.numbers
    this.short ||= all.some((p) => p.text.startsWith('+'))
    let at = numbered ? 0 : size * 0.35
    const out: Mark[] = numbered
      ? []
      : [
          rect(0, -high / 2, full, high, {
            rx: high / 2,
            fill: paper,
            stroke: ink,
            'stroke-width': size * 0.06,
          }),
        ]
    for (const { kind, text, width } of all) {
      if (!kind) out.push(this.c.label(at, size * 0.35, text, size, { 'font-weight': 700, fill: ink }))
      else if (numbered)
        out.push(
          rect(at, -high / 2, width, high, {
            rx: size * 0.38,
            fill: kind.color,
            stroke: paper,
            'stroke-width': size * 0.12,
          }),
          this.c.label(at + width / 2, size * 0.35, text, size, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: paper,
          }),
        )
      else {
        out.push(sign(kind, at, -size * 0.475, size * 0.95))
        if (text)
          out.push(
            this.c.label(at + size * 1.09, size * 0.35, text, size, { 'font-weight': 700, fill: ink }),
          )
      }
      at += width + gap(numbered) * size
    }
    const move = `translate(${round(left)} ${round(y)})` + (small < 1 ? ` scale(${round(small)})` : '')
    return g({ transform: move }, ...out)
  }

  /** What each sign or number stands for, and all names for the tooltip. */
  explain() {
    const { c } = this
    for (const kind of this.kinds) {
      const { set, numbers, items } = kind
      const icon = [
        circle(11, 12, 10, { fill: paper, stroke: ink, 'stroke-width': 0.8 }),
        sign(kind, 5.2, 6.2, 11.6),
      ]
      c.legends.push({
        type: 'art',
        label: numbers ? set.label + ':' : `${set.label} (${decimal(items.length)})`,
        width: 22,
        height: 24,
        marks: icon,
      })
      for (const [item, n] of numbers ?? [])
        c.legends.push({
          type: 'art',
          label: item.name,
          width: 20,
          height: 24,
          marks: [
            rect(0, 4, 20, 16, { rx: 4.5, fill: kind.color }),
            c.label(10, 16.4, String(n), 12.5, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: paper,
            }),
          ],
        })
    }
    if (this.short)
      c.legends.push({
        type: 'art',
        label: 'More marks, without room here',
        width: 20,
        height: 24,
        marks: [c.label(10, 16.4, '+2', 12.5, { 'text-anchor': 'middle', 'font-weight': 700 })],
      })
    for (const node of c.atlas.nodes) {
      const leaves = node.children.length ? node.leaves : [node]
      for (const kind of this.kinds) {
        const names = [...new Set(leaves.flatMap((l) => this.of(l, kind)))].map((i) => i.name)
        if (names.length) c.note(node, kind.set.label, list(names, 4))
      }
    }
  }

  // Words -----------------------------------------------------------------------------------------

  /** What the marks say: how many capabilities have one, which has the most, and where a problem has no project. */
  tell() {
    const { c, kinds } = this
    if (!kinds.length) return
    const { leaves } = c.atlas
    const marked = leaves.filter((l) => this.has(l))
    const [first] = kinds
    const single = kinds.length === 1
    const serves = single && first.set.role === 'goals'
    const what = single ? first.one : 'mark'
    const start =
      marked.length === leaves.length
        ? `Each capability ${[levelName(c.atlas), serves ? 'serves' : 'has'].filter(Boolean).join(' ')} ${an(what)}.`
        : `${shareOf(c.atlas, marked.length)} ${verb(marked.length, serves)} ${an(what)}.`
    c.find(start + this.top(marked, serves), marked)
    if (single) this.widest(first)
    for (const { over, items, one, many } of kinds)
      if (over)
        c.find(
          items.length
            ? `${decimal(over)} ${over === 1 ? one + ' has' : many + ' have'} ended, and ${over === 1 ? 'has' : 'have'} no sign here.`
            : `${over === 1 ? 'The only ' + one + ' has' : 'All ' + decimal(over) + ' ' + many + ' have'} ended.`,
        )
    this.unsolved()
    this.unused()
  }

  private total = (node: Node) => sum([...(this.own.get(node)?.values() ?? [])].map((v) => v.length))

  /** The capability with the most marks. Nothing when four or more share the first place. */
  private top(marked: readonly Node[], serves: boolean): string {
    const most = Math.max(...marked.map(this.total))
    const tops = marked.filter((l) => this.total(l) === most)
    if (most < 2 || tops.length > 3) return ''
    const names = list(tops.map((l) => l.short))
    const [first] = this.kinds
    const one = tops.length === 1
    if (this.kinds.length === 1) {
      const all = first.items.length
      const share = most < all ? `${decimal(most)} of the` : most === 2 ? 'both' : 'all'
      const count = [share, all > 2 && decimal(all), first.many].filter(Boolean).join(' ')
      return one
        ? ` ${names} ${serves ? 'serves' : 'has'} ${count}, more than any other.`
        : ` ${names} ${serves ? 'serve' : 'have'} the most, with ${count} each.`
    }
    if (!one) return ` ${names} have the most, with ${decimal(most)} each.`
    const parts = this.kinds
      .map((k) => ({ k, n: this.of(tops[0], k).length }))
      .filter((q) => q.n)
      .map(({ k, n }) => `${decimal(n)} ${n === 1 ? k.one : k.many}`)
    return ` ${names} has the most: ${list(parts, parts.length)}.`
  }

  /** The one thing that is on the most capabilities. */
  private widest(kind: Kind) {
    const { atlas } = this.c
    const sorted = [...kind.items].sort((a, b) => b.nodes.length - a.nodes.length)
    const [most] = sorted
    const same = sorted.filter((i) => i.nodes.length === most.nodes.length)
    if (sorted.length < 2 || most.nodes.length < 2 || same.length > 3 || same.length === sorted.length)
      return
    const where = levelName(atlas)
    const count = `${decimal(most.nodes.length)} capabilities${where ? ' ' + where : ''}`
    this.c.find(
      same.length === 1
        ? `${most.name} is on ${count}, more than any other ${kind.one}.`
        : `${list(same.map((i) => i.name))} are each on ${count}, more than any other ${kind.one}.`,
      same.flatMap((i) => i.nodes),
    )
  }

  /**
   * Capabilities with a pain point or a risk that no project works on. It counts at the lowest level, because a
   * group can have a risk in one part and a project in another.
   */
  private unsolved() {
    const { c } = this
    const troubles = this.kinds.filter((k) => isTrouble(k.set))
    const work = workIn(c.atlas)
    if (!troubles.length || !work) return
    const { full } = c.atlas
    const lowest = (set: ItemSet) =>
      new Set((full.sets.get(set.id)?.items ?? []).flatMap((i) => i.nodes.map((n) => n.id)))
    // A project that has ended works on nothing now.
    const { live, over } = splitOf(full, full.sets.get(work.id))
    const busy = new Set(live.flatMap((i) => i.nodes.map((n) => n.id)))
    const open = new Set(troubles.flatMap((k) => [...lowest(k.set)]).filter((id) => !busy.has(id)))
    const inside = (l: Node) =>
      open.has(l.id) ? 1 : (full.find(l.id)?.leaves ?? []).filter((x) => open.has(x.id)).length
    const found = c.atlas.leaves.filter((l) => inside(l))
    const trouble = list(troubles.map((k) => an(k.one))).replace(' and ', ' or ')
    const project = (over.length ? 'active ' : '') + words(work).one
    if (!found.length) return c.find(`Each capability with ${trouble} also has ${an(project)}.`)
    const sorted = [...found].sort((a, b) => this.weight(b, troubles) - this.weight(a, troubles))
    const deep = found.some((l) => !open.has(l.id))
    c.find(
      (deep
        ? `In ${shareOf(c.atlas, found.length)}, a part with ${trouble} has no ${project}`
        : `${shareOf(c.atlas, found.length)} ${verb(found.length)} ${trouble}, but no ${project}`) +
        ': ' +
        list(sorted.map((l) => l.short)) +
        '.',
      found,
    )
  }
  private weight = (node: Node, kinds: readonly Kind[]) => sum(kinds.map((k) => this.of(node, k).length))

  /** Things that no capability has. In an opened part, they can be in another part. */
  private unused() {
    const { atlas } = this.c
    if (atlas.options.focus !== undefined) return
    for (const { set, one, many } of this.kinds) {
      const free = set.items.filter((i) => !i.nodes.length)
      if (free.length)
        this.c.find(
          `${decimal(free.length)} ${free.length === 1 ? one + ' is' : many + ' are'} on no capability: ${list(free.map((i) => i.name))}.`,
        )
    }
  }
}

const verb = (count: number, serves = false) =>
  serves ? (count === 1 ? 'serves' : 'serve') : count === 1 ? 'has' : 'have'
const an = (word: string) => (/^[aeio]/.test(word) ? 'an ' : 'a ') + word
const gap = (numbered: boolean) => (numbered ? 0.22 : 0.36)
const widthOf = (all: readonly Piece[], size: number) =>
  sum(all.map((p) => p.width)) + (all.length - 1) * gap(!!all[0]?.kind?.numbers) * size
const round = (v: number) => String(Math.round(v * 1000) / 1000)
const sign = (kind: Kind, x: number, y: number, size: number) =>
  path(kind.shape, {
    transform: `translate(${round(x)} ${round(y)}) scale(${round(size / 10)})`,
    fill: kind.color,
    'fill-rule': 'evenodd',
  })
