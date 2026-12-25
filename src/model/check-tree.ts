import { nameKey } from './alike.js'
import { Look, caps, change, listed, many, median, number, together, verb } from './check-kit.js'
import type { Draft } from './check-kit.js'
import {
  formOf,
  likeNames,
  notCapability,
  numbering,
  properWords,
  respell,
  restyle,
  saysNothing,
  spellings,
  styleOf,
} from './check-names.js'
import type { Style } from './check-names.js'
import type { CheckCase, CheckFix } from './check.js'
import type { Edit } from './edit.js'
import type { Node } from './types.js'

/** The longest name that a map can show in a small box without a short name. */
export const longest = 40

const tidy = (s: string) =>
  s
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
const ids = (nodes: readonly Node[]) => nodes.map((n) => n.id)
const keyOf = (nodes: readonly Node[]) => ids(nodes).join(' ')

// One of two ------------------------------------------------------------------------------------------

/** All attributes of two capabilities are the same, or all names inside them. */
function isCopy(a: Node, b: Node) {
  if (a.children.length || b.children.length) {
    const names = (n: Node) => n.children.map((c) => nameKey(c.name)).sort()
    const [x, y] = [names(a), names(b)]
    return x.length > 1 && x.join('\n') === y.join('\n')
  }
  const own = (n: Node) =>
    Object.entries(n.data).filter(
      ([k, v]) =>
        !['id', 'name', 'short', 'description', 'children'].includes(k) && v !== undefined && v !== '',
    )
  const [x, y] = [own(a), own(b)]
  return (
    x.length === y.length &&
    x.filter(([, v]) => typeof v === 'number').length > 1 &&
    x.every(([k, v]) => JSON.stringify(b.data[k]) === JSON.stringify(v))
  )
}

/** The edits that make one capability of two, with all that is inside them. */
function joinEdits(from: Node, into: Node, add: readonly string[]): Edit[] {
  const inner = from.children.flatMap((c) => {
    const twin = into.children.find((o) => nameKey(o.name) === nameKey(c.name))
    return twin ? joinEdits(c, twin, add) : []
  })
  return [...inner, { do: 'merge', id: from.id, into: into.id, ...(add.length && { add: [...add] }) }]
}

/** False when one has a sum of its own and the other has it in its parts. Then nobody knows the sum of both. */
const canJoin = (look: Look, nodes: readonly Node[]) =>
  look.sums.every(
    (m) => !(nodes.some((n) => look.own(n, m.id)) && nodes.some((n) => look.below(n, m.id))),
  ) && look.apart(nodes).length === nodes.length

function join(
  look: Look,
  nodes: readonly Node[],
  into: Node,
  label: string,
  name = into.name,
  copy = false,
) {
  if (!canJoin(look, nodes)) return []
  const rest = nodes.filter((n) => n !== into)
  const add = copy ? [] : look.sums.filter((m) => nodes.filter((n) => look.own(n, m.id)).length > 1)
  const edits = (sum: readonly string[]): Edit[] => [
    ...rest.flatMap((n) => joinEdits(n, into, sum)),
    ...(name === into.name ? [] : [{ do: 'set', id: into.id, values: { name } } satisfies Edit]),
  ]
  const fixes: CheckFix[] = []
  if (add.length) {
    const said = add.map((m) => {
      const v = nodes.map((n) => n.data[m.id]).filter((x) => typeof x === 'number')
      return m.label + ': ' + v.map(number).join(' + ') + ' = ' + number(v.reduce((a, b) => a + b, 0))
    })
    fixes.push({
      label: label + ', and add ' + listed(said, 2),
      edits: edits(add.map((m) => m.id)),
      cases: 1,
    })
  }
  fixes.push({
    label: add.length
      ? label +
        ', and keep only its own ' +
        listed(
          add.map((m) => m.label),
          2,
        )
      : label,
    edits: edits([]),
    cases: 1,
  })
  return fixes
}

/** The one with the most inside it is the best one to keep. */
const fullest = (nodes: readonly Node[]) =>
  nodes.reduce((a, b) => (b.children.length > a.children.length ? b : a))

// The same name ---------------------------------------------------------------------------------------

function sameNames(look: Look): Draft[] {
  const by = new Map<string, Node[]>()
  for (const n of look.nodes) {
    const key = look.keyOf(n, (x) => nameKey(x.name))
    const list = by.get(key)
    if (list) list.push(n)
    else by.set(key, [n])
  }
  const here: CheckCase[] = []
  const copies: CheckCase[] = []
  const away: CheckCase[] = []
  for (const all of by.values()) {
    if (all.length < 2) continue
    const nodes = look.apart(all)
    if (nodes.length < 2) continue
    const byParent = new Map<Node | null, Node[]>()
    for (const n of nodes) byParent.set(n.parent, [...(byParent.get(n.parent) ?? []), n])
    for (const [, same] of byParent) {
      if (same.length < 2) continue
      const into = fullest(same)
      const copy = same.every((n) => n === into || isCopy(n, into))
      here.push({
        key: keyOf(same),
        ids: ids(same),
        name: same[0].name,
        note:
          number(same.length) + ' times ' + look.place(same[0]) + (copy ? ', with the same values' : ''),
        fixes: join(look, same, into, 'Make one of the ' + same.length, into.name, copy),
      })
    }
    const apart = [...byParent.values()].map((l) => l[0])
    if (apart.length < 2) continue
    // The parents have one name too, so the case of the parents has it.
    const above = apart.map((n) => n.parent && look.keyOf(n.parent, (x) => nameKey(x.name)))
    if (above.every((p) => p !== null && p === above[0])) continue
    const copy = apart.length < 4 && apart.every((n) => n === apart[0] || isCopy(apart[0], n))
    const name = apart[0].name
    const names = renamed(look, apart)
    const rename =
      names &&
      change(
        'Put the parent behind each name: ' +
          listed(
            names.map((s) => String(s.to)),
            2,
          ),
        names,
        'name',
      )
    const one = apart.length < 4 && nodes.length === apart.length
    const keep = one
      ? apart.flatMap((n) => {
          const label = copy
            ? 'Keep only the one ' + look.place(n)
            : 'Make one capability, ' + look.place(n)
          return join(look, apart, n, label, n.name, copy).slice(0, 1)
        })
      : []
    ;(copy ? copies : away).push({
      key: keyOf(apart),
      ids: ids(apart),
      name,
      note:
        number(apart.length) +
        ' times: ' +
        listed(
          apart.map((n) => look.place(n)),
          4,
        ),
      fixes: [...keep, ...(rename ? [rename] : [])],
    })
  }
  return [
    {
      code: 'same-name-here',
      level: 'wrong',
      weight: 78,
      cases: here,
      title: (c) => many(c.length, 'name occurs', 'names occur') + ' more than one time in the same parent',
      why: 'The map shows the same box again, and each count and each sum has it again.',
      fixes: (c) => [c.length > 1 ? together('Make one capability of each', c) : null],
    },
    {
      code: 'copy',
      level: 'wrong',
      weight: 76,
      cases: copies,
      title: (c) =>
        caps(c.length) + verb(c.length, ' is', ' are') + ' there more than one time, with the same values',
      why: 'It looks like a copy in another parent. Each count and each sum has it more than one time.',
      fixes: (c) => [c.length > 1 ? together('Keep only the first one of each', c) : null],
    },
    {
      code: 'same-name',
      level: 'advice',
      weight: 95,
      cases: away,
      title: (c) => many(c.length, 'name is', 'names are') + ' in more than one parent',
      why: 'If it is one capability, the map shows it more than one time. If not, nobody sees in a list which one it is.',
      fixes: (c) => [
        c.length > 1
          ? together('Put the parent behind each of these names', c, (x) =>
              x.fixes.find((f) => f.edits.every((e) => e.do === 'set')),
            )
          : null,
      ],
    },
  ]
}

/** New names with the name of the parent, when these are all different. */
function renamed(look: Look, nodes: readonly Node[]) {
  const names = nodes.map((n) => {
    if (!n.parent) return n.name
    const twin = nodes.some(
      (o) => o !== n && o.parent && nameKey(o.parent.name) === nameKey(n.parent!.name),
    )
    const up = twin && n.parent.parent ? n.parent.parent.name + ', ' + n.parent.name : n.parent.name
    return n.name + ' (' + up + ')'
  })
  if (new Set(names.map(nameKey)).size < names.length) return null
  return nodes.flatMap((n, i) =>
    names[i] === n.name ? [] : [{ id: n.id, name: n.name, from: n.name, to: names[i] }],
  )
}

const reasons = {
  form: 'The same words in another form',
  word: 'Other words for the same work',
  letter: 'One letter is different, so one of them can be a typing error',
}

/** The groups of names that are almost the same, and the capabilities with these names. */
const likeOf = (look: Look) =>
  look.atlas.memo('check like', () => {
    const count = new Map<string, number>()
    const by = new Map<string, Node[]>()
    for (const n of look.nodes) {
      count.set(n.name, (count.get(n.name) ?? 0) + 1)
      const key = look.keyOf(n, (x) => nameKey(x.name))
      by.set(key, [...(by.get(key) ?? []), n])
    }
    return likeNames(count).map((g) => ({
      ...g,
      nodes: look.apart(g.names.flatMap((name) => by.get(nameKey(name)) ?? [])),
    }))
  })

function almostSame(look: Look): Draft {
  const cases = likeOf(look).flatMap(({ names, why, nodes }): CheckCase[] => {
    const left = new Set(nodes.map((n) => nameKey(n.name)))
    const own = names.filter((name) => left.has(nameKey(name)))
    if (own.length < 2) return []
    const [best] = own
    const together = nodes.every((n) => n.parent === nodes[0].parent)
    const keep = together ? [nodes.find((n) => n.name === best) ?? nodes[0]] : nodes
    const joins =
      nodes.length < 4
        ? keep.flatMap((n) =>
            join(look, nodes, n, 'Make one capability: ' + best + ', ' + look.place(n), best).slice(0, 1),
          )
        : []
    const steps = nodes
      .filter((n) => n.name !== best && nameKey(n.name) !== nameKey(best))
      .map((n) => ({ id: n.id, name: n.name, from: n.name, to: best }))
    // Two boxes with one name in one parent are worse than what is there now.
    const rename = together ? [] : [change('Write ' + best + ' in each place', steps, 'name')]
    return [
      {
        key: keyOf(nodes),
        ids: ids(nodes),
        name: listed(own),
        note:
          reasons[why] +
          '. ' +
          (together ? 'All are ' + look.place(nodes[0]) : listed(nodes.map((n) => look.place(n)))),
        fixes: [...joins, ...rename],
      },
    ]
  })
  return {
    code: 'almost-same-name',
    level: 'advice',
    weight: 90,
    cases,
    title: (c) =>
      many(c.length, 'capability has', 'capabilities have') + ' two names that are almost the same',
    why: 'These are probably the same capability from two departments. Then the map shows it two times, and its cost and its owner are in two places.',
    fixes: (c) => [
      c.length > 1
        ? together('Write the most usual name in each place', c, (x) =>
            x.fixes.find((f) => f.edits.every((e) => e.do === 'set')),
          )
        : null,
    ],
  }
}

function spelled(look: Look): Draft {
  const taken = new Set(
    likeOf(look)
      .filter((g) => g.why === 'letter')
      .flatMap((g) => g.nodes),
  )
  const found = new Map(spellings(look.nodes.map((n) => n.name)).map((s) => [s.wrong, s.right]))
  const cases = !found.size
    ? []
    : look.nodes.flatMap((n): CheckCase[] => {
        const wrong = look
          .keyOf(n, (x) => nameKey(x.name))
          .split(' ')
          .find((w) => found.has(w))
        if (!wrong || taken.has(n)) return []
        const to = respell(n.name, wrong, found.get(wrong)!)
        return [
          {
            key: n.id + ' ' + n.name,
            ids: [n.id],
            note: 'Other names have the word ' + found.get(wrong),
            fixes: [change('Write ' + to, [{ id: n.id, name: n.name, from: n.name, to }], 'name')],
          },
        ]
      })
  return {
    code: 'spelling',
    level: 'advice',
    weight: 70,
    cases,
    title: (c) => many(c.length, 'name has', 'names have') + ' a word that looks like a typing error',
    why: 'A search for the correct word does not find it, and a person sees the error on the map first.',
    fixes: (c) => [c.length > 1 ? together('Correct all ' + c.length, c) : null],
  }
}

// The form of the names ---------------------------------------------------------------------------------

function renameAll(
  look: Look,
  code: 'spaces' | 'number-in-name',
  weight: number,
  to: (name: string) => string | null,
  words: Pick<Draft, 'title' | 'why'> & { all: string; note: (name: string) => string },
  least = 1,
): Draft {
  const { all, note, ...rest } = words
  const cases = look.nodes.flatMap((n): CheckCase[] => {
    const from = String(n.data.name ?? n.name)
    const next = to(from)
    if (next === null || next === from || !next) return []
    return [
      {
        key: n.id + ' ' + from,
        ids: [n.id],
        note: note(from),
        fixes: [change('Write ' + next, [{ id: n.id, name: n.name, from, to: next }], 'name')],
      },
    ]
  })
  return {
    code,
    level: 'advice',
    weight,
    cases: cases.length < least ? [] : cases,
    ...rest,
    fixes: (c) => [c.length > 1 ? together(all, c) : null],
  }
}

function nameForms(look: Look): Draft[] {
  return [
    renameAll(look, 'spaces', 32, tidy, {
      title: (c) => many(c.length, 'name has', 'names have') + ' spaces that nobody sees',
      why: 'A comparison of the names with another file does not find them.',
      all: 'Remove all these spaces',
      note: (name) =>
        /[\r\n]/.test(name)
          ? 'A new line in the name'
          : /^\s|\s$/.test(name)
            ? 'A space before or after the name'
            : 'More than one space between two words',
    }),
    renameAll(
      look,
      'number-in-name',
      38,
      (name) => (numbering.test(name) ? tidy(name.replace(numbering, '')) : null),
      {
        title: (c) => many(c.length, 'name starts', 'names start') + ' with a number',
        why: 'The number is wrong after the next move, and it takes the place of the name in a small box. The capabilities have ids of their own.',
        all: 'Remove all these numbers',
        note: (name) => 'The name is ' + name.trim(),
      },
      2,
    ),
    capitals(look),
  ]
}

function capitals(look: Look): Draft {
  const styles = new Map<Node, Style>()
  for (const n of look.nodes) {
    const s = styleOf(n.name)
    if (s) styles.set(n, s)
  }
  const count = (nodes: Iterable<Node>) => {
    const by = new Map<Style, number>()
    let total = 0
    for (const n of nodes) {
      const s = styles.get(n)
      if (!s) continue
      by.set(s, (by.get(s) ?? 0) + 1)
      total++
    }
    return { by, total }
  }
  /** The style of most names. Too few names, or two styles that are equally usual, give no answer. */
  const usual = ({ by, total }: ReturnType<typeof count>, least: number): Style | null => {
    const [first] = [...by].sort((a, b) => b[1] - a[1])
    return first && total >= 5 && first[1] / total >= least ? first[0] : null
  }
  const all = count(look.nodes)
  // Many maps have their top level in capitals, or with a capital in each word. That is a choice.
  const byLevel = new Map<number, Style | null>()
  for (let d = 1; d <= look.atlas.levels.length; d++)
    byLevel.set(d, usual(count(look.nodes.filter((n) => n.depth === d)), 0.7))
  const rest = usual(all, 0.5)
  const proper = properWords(look.nodes.filter((n) => styles.get(n) !== 'title').map((n) => n.name))
  const cases = look.nodes.flatMap((n): CheckCase[] => {
    const style = styles.get(n)
    const wanted = byLevel.get(n.depth) ?? rest
    if (!style || !wanted || style === wanted || wanted === 'lower' || wanted === 'upper') return []
    const to = restyle(n.name, wanted, proper)
    if (to === n.name) return []
    return [
      {
        key: n.id + ' ' + n.name,
        ids: [n.id],
        note: {
          upper: 'All letters are capitals',
          title: 'A capital in each word',
          sentence: 'A capital in the first word only',
          lower: 'No capital',
        }[style],
        fixes: [change('Write ' + to, [{ id: n.id, name: n.name, from: n.name, to }], 'name')],
      },
    ]
  })
  return {
    code: 'capitals',
    level: 'advice',
    weight: 35,
    cases,
    title: (c) =>
      many(c.length, 'name uses', 'names use') + ' capital letters in another way than the others',
    why: 'On a map, a name in other letters looks more important than the names beside it.',
    fixes: (c) => [c.length > 1 ? together('Write all ' + number(c.length) + ' like the others', c) : null],
  }
}

function longNames(look: Look): Draft {
  return {
    code: 'long-name',
    level: 'advice',
    weight: 30,
    cases: look.nodes
      .filter((n) => n.name.length > longest && (n.short === n.name || n.short.length > longest))
      .map((n) => {
        // The words in brackets explain the name, so a name without them is a good short name.
        const short = tidy(n.name.replace(/\s*[([][^)\]]*[)\]]/g, ''))
        const good = short.length >= 4 && short.length <= longest
        return {
          key: n.id + ' ' + n.name,
          ids: [n.id],
          note: number(n.name.length) + ' letters',
          fixes: good
            ? [
                change(
                  'Make ' + short + ' its short name',
                  [{ id: n.id, name: n.name, to: short }],
                  'short',
                ),
              ]
            : [],
        }
      }),
    title: (c) => many(c.length, 'name is', 'names are') + ' longer than ' + longest + ' letters',
    why: 'The map cuts most names of this length, so nobody can read the end. Give them a short name, and the views use this when there is little space.',
    fixes: (c) => [
      c.length > 1 && c.some((x) => x.fixes.length)
        ? together('Use the name without the words in brackets as the short name', c)
        : null,
    ],
  }
}

// Names that are not a capability ----------------------------------------------------------------------

function otherThings(look: Look): Draft[] {
  const empty: CheckCase[] = []
  const found: { kind: 'listed' | 'system' | 'unit' | 'project' | 'step'; item: CheckCase }[] = []
  const systems = new Map<string, string>()
  for (const s of look.atlas.sets.values())
    if (s.role === 'systems') for (const i of s.items) if (i.name) systems.set(nameKey(i.name), s.label)
  const said = {
    listed: '',
    system: 'It looks like a system',
    unit: 'It looks like a part of the organisation',
    project: 'It looks like a project',
    step: 'It starts with a verb, like a step in a process',
  }
  let first = 0
  for (const n of look.nodes) {
    const open = saysNothing(n.name)
    if (open) {
      empty.push({
        key: n.id + ' ' + n.name,
        ids: [n.id],
        note: open === 'open' ? 'There is no real name yet' : 'Nobody can see what is in it',
        fixes: [],
      })
      continue
    }
    const inList = systems.get(look.keyOf(n, (x) => nameKey(x.name)))
    const kind = inList ? 'listed' : notCapability(n.name)
    if (!kind) continue
    if (kind === 'step') first++
    found.push({
      kind,
      item: {
        key: n.id + ' ' + n.name,
        ids: [n.id],
        note: inList ? 'It is also in the list ' + inList : said[kind],
        fixes: kind === 'system' || kind === 'listed' ? asSystem(look, n) : [],
      },
    })
  }
  // Some maps write each name with a verb. That is a style, and not a list of steps.
  const style = first > Math.max(3, look.nodes.length * 0.1)
  const cases = found.filter((f) => f.kind !== 'step' || !style)
  const kinds = new Map(cases.map((f) => [f.item, f.kind]))
  const words = {
    listed: 'a system',
    system: 'a system',
    unit: 'a department',
    project: 'a project',
    step: 'a step in a process',
  }
  return [
    {
      code: 'empty-name',
      level: 'missing',
      weight: 45,
      cases: empty,
      title: (c) => many(c.length, 'name tells', 'names tell') + ' nothing',
      why: 'A map with such a name asks the reader a question. Give it a real name, or remove it before the meeting.',
    },
    {
      code: 'not-a-capability',
      level: 'advice',
      weight: 80,
      cases: cases.map((f) => f.item),
      title: (c) => {
        const own = new Set(c.map((x) => kinds.get(x)!))
        if (own.size === 1 && own.has('listed'))
          return many(c.length, 'capability has', 'capabilities have') + ' the same name as a system'
        const all = [...new Set([...own].map((k) => words[k]))]
        const what = all.length < 2 ? all[0] : all.slice(0, -1).join(', ') + ' or ' + all.at(-1)
        return many(c.length, 'name looks', 'names look') + ' like ' + what + ', and not like a capability'
      },
      why: 'A capability tells what the organisation can do, and not with which system, project or team. A map with these is old after the next change.',
    },
  ]
}

/** Move a system out of the map, into the list of the systems of its parent. */
function asSystem(look: Look, n: Node): CheckFix[] {
  if (n.children.length || !n.parent) return []
  const [set] = [...look.atlas.sets.values()].filter((s) => s.role === 'systems')
  const parent = n.parent
  const names = (look.input.sets?.[set?.id]?.items ?? [])
    .filter((i) => i.capabilities?.some((c) => (typeof c === 'string' ? c : c?.capability) === parent.id))
    .map((i) => i.name)
  return [
    {
      label: 'Make ' + n.name + ' a system of ' + parent.name + ', and take it out of the map',
      cases: 1,
      edits: [
        { do: 'remove', id: n.id },
        { do: 'list', set: set?.id ?? 'systems', id: parent.id, names: [...names, n.name] },
      ],
    },
  ]
}

// The form of the tree ---------------------------------------------------------------------------------

function sameAsParent(look: Look): Draft {
  const forms = new Map<Node, string>()
  const words = new Map<string, string>()
  const form = (n: Node) => {
    let f = forms.get(n)
    if (f === undefined) forms.set(n, (f = formOf(n.name, words).key))
    return f
  }
  const cases = look.nodes.flatMap((n): CheckCase[] => {
    const key = form(n)
    let above = n.parent
    while (above && form(above) !== key) above = above.parent
    if (!above || !key) return []
    const fixes: CheckFix[] = []
    const free = look.sums.every((m) => !look.own(n, m.id))
    if (above === n.parent && (above.children.length === 1 || (n.children.length && free)))
      fixes.push({
        label:
          'Make one of the two' +
          (n.children.length ? ', with the ' + many(n.children.length, 'part') + ' inside it' : ''),
        edits: joinEdits(n, above, []),
        cases: 1,
      })
    const to = n.name + ' (' + (above === n.parent ? 'general' : n.parent!.name) + ')'
    fixes.push(change('Name it ' + to, [{ id: n.id, name: n.name, from: n.name, to }], 'name'))
    return [
      {
        key: n.id + ' ' + n.name,
        ids: [n.id],
        note: 'It is inside ' + above.name + (above === n.parent ? '' : ', at level ' + above.depth),
        fixes,
      },
    ]
  })
  return {
    code: 'same-as-parent',
    level: 'advice',
    weight: 75,
    cases,
    title: (c) =>
      many(c.length, 'capability has', 'capabilities have') +
      ' the name of a capability above ' +
      verb(c.length, 'it', 'them'),
    why: 'The map shows one name in two boxes, one in the other. The lower one tells nothing new.',
    fixes: (c) => [c.length > 1 ? together('Repair all ' + number(c.length), [...c].reverse()) : null],
  }
}

function onlyChildren(look: Look): Draft {
  const cases = look.nodes.flatMap((n): CheckCase[] => {
    if (n.children.length !== 1) return []
    const [c] = n.children
    if (formOf(c.name).key === formOf(n.name).key) return []
    const at = (n.parent ? n.parent.children : look.atlas.domains).indexOf(n)
    const root = look.atlas.root?.id
    return [
      {
        key: n.id + ' ' + c.id,
        ids: [n.id],
        note: 'It has only ' + c.name + ' inside',
        fixes: [
          { label: 'Keep ' + n.name + ', and take out ' + c.name, edits: joinEdits(c, n, []), cases: 1 },
          {
            label: 'Keep ' + c.name + ', and take out ' + n.name,
            edits: [
              { do: 'move', id: c.id, parent: n.parent?.id ?? root ?? null, at },
              { do: 'merge', id: n.id, into: c.id },
            ],
            cases: 1,
          },
        ],
      },
    ]
  })
  return {
    code: 'only-child',
    level: 'advice',
    weight: 65,
    cases,
    title: (c) => many(c.length, 'capability has', 'capabilities have') + ' only one part inside',
    why: 'A level with one part is one more box for the same thing. Join the two, or add the parts that are not there yet.',
    // The deepest one goes first, because the one above it takes its place.
    fixes: (c) => [
      c.length > 1
        ? together('Keep the upper name in each, and take out the one part', [...c].reverse())
        : null,
    ],
  }
}

function sizes(look: Look): Draft[] {
  const { domains, levels } = look.atlas
  const cases: CheckCase[] = []
  const add = (n: Node, note: string) =>
    cases.push({ key: n.id + ' ' + n.children.length, ids: [n.id], note, fixes: [] })
  for (let d = 1; d < levels.length; d++) {
    const parents = look.nodes.filter((n) => n.depth === d && n.children.length)
    if (parents.length < 4) continue
    const usual = median(parents.map((n) => n.children.length))
    for (const n of parents)
      if (n.children.length > 12 && n.children.length >= 3 * usual)
        add(
          n,
          number(n.children.length) +
            ' parts directly inside. The others at this level have about ' +
            number(usual),
        )
  }
  const full = domains.filter((n) => n.children.length)
  if (full.length >= 4) {
    const usual = median(full.map((n) => n.leaves.length))
    for (const n of full) {
      if (cases.some((c) => c.ids[0] === n.id)) continue
      const size = n.leaves.length
      const large = size >= 30 && size >= 4 * usual
      const tiny = usual >= 10 && (size <= usual / 10 || size <= 2)
      if (large || tiny) add(n, caps(size) + ' at its lowest level. The others have about ' + number(usual))
    }
  }
  const flat = levels.length === 1 && domains.length > 20
  return [
    {
      code: 'uneven-size',
      level: 'advice',
      weight: 55,
      cases,
      title: (c) =>
        many(c.length, 'capability is', 'capabilities are') + ' much larger or smaller than the others',
      why: 'On a map, a large group takes the space of the others, and a small one looks like it is not important. Divide the large one, or put the small one into another.',
    },
    {
      code: 'no-levels',
      level: 'advice',
      weight: 85,
      cases: flat
        ? [
            {
              key: 'list',
              ids: [],
              note: 'Make some domains at the top, and move the capabilities into them',
              fixes: [],
            },
          ]
        : [],
      title: () => 'The ' + caps(domains.length) + ' are a list, with no level above them',
      why: 'A map shows them as equal boxes in one large group, so nobody finds a capability without a search.',
    },
  ]
}

function depths(look: Look): Draft {
  const { domains } = look.atlas
  const deepest = new Map<Node, number>()
  for (const n of [...look.nodes].reverse())
    deepest.set(n, Math.max(n.depth, ...n.children.map((c) => deepest.get(c)!)))
  const usual = median(domains.map((d) => deepest.get(d)!))
  const cases: CheckCase[] = []
  const add = (n: Node, note: string) =>
    cases.push({ key: n.id + ' ' + deepest.get(n), ids: [n.id], note, fixes: [] })
  if (domains.length >= 3)
    for (const d of domains) {
      const own = deepest.get(d)!
      const others = domains.filter((o) => o !== d && o.children.length).length
      if (own === 1 && others >= 0.75 * (domains.length - 1))
        add(d, 'It has nothing inside. The others go to level ' + usual)
      else if (own <= usual - 2) add(d, 'It stops at level ' + own + '. The others go to level ' + usual)
      else if (own >= usual + 2) {
        const low = d.leaves.filter((l) => l.depth === own).length
        add(d, 'It goes to level ' + own + ' (' + caps(low) + '). The others go to level ' + usual)
      }
    }
  const second = look.nodes.filter((n) => n.depth === 2)
  const flat = second.filter((n) => !n.children.length)
  if (second.length >= 10 && flat.length && flat.length <= second.length / 10)
    for (const n of flat)
      add(n, 'It has nothing inside. ' + number(second.length - flat.length) + ' others at level 2 have')
  return {
    code: 'uneven-depth',
    level: 'advice',
    weight: 72,
    cases,
    title: (c) =>
      many(c.length, 'branch goes', 'branches go') + ' much deeper or less deep than the others',
    why: 'At one level of the map, some parts have detail and others have none. A count of capabilities is then not a fair comparison.',
  }
}

export const treeChecks = (look: Look): Draft[] => [
  ...sameNames(look),
  almostSame(look),
  spelled(look),
  ...nameForms(look),
  longNames(look),
  ...otherThings(look),
  sameAsParent(look),
  onlyChildren(look),
  ...sizes(look),
  depths(look),
]
