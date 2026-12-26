import { nameKey } from './alike.js'
import {
  Look,
  caps,
  change,
  listed,
  many,
  median,
  number,
  step,
  target,
  together,
  verb,
  writes,
} from './check-kit.js'
import type { Draft } from './check-kit.js'
import {
  likeNames,
  notCapability,
  numbering,
  properWords,
  put,
  respell,
  restyle,
  saysNothing,
  spellings,
  styleOf,
} from './check-names.js'
import type { Likeness, Style } from './check-names.js'
import type { CheckCase, CheckFix } from './check.js'
import type { Edit } from './edit.js'
import type { Node } from './types.js'

/** A name with more letters does not fit in a small box, so it needs a short name. */
const longest = 45

const ids = (nodes: readonly Node[]) => nodes.map((n) => n.id)
const keyOf = (nodes: readonly Node[]) => ids(nodes).join(' ')
/** One capability with its own remark. The key has its name, so a new name is a new case. */
const about = (n: Node, note: string, ...fixes: CheckFix[]): CheckCase => ({
  key: n.id + ' ' + n.name,
  ids: [n.id],
  note,
  fixes,
})
const rename = (n: Node, to: string, label = 'Write ' + to) => change(label, [step(n, n.name, to)], 'name')

// One of two ------------------------------------------------------------------------------------------

/** All attributes of two capabilities are the same, or all names inside them. */
function isCopy(a: Node, b: Node) {
  if (a.children.length || b.children.length) {
    const names = (n: Node) => n.children.map((c) => nameKey(c.name)).sort()
    const x = names(a)
    return x.length > 1 && x.join('\n') === names(b).join('\n')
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
function joinEdits(from: Node, into: Node, add: readonly string[] = []): Edit[] {
  const inner = from.children.flatMap((c) => {
    // `from` can be a part of `into`, and it is no twin of its own parts.
    const twin = into.children.find((o) => o !== from && nameKey(o.name) === nameKey(c.name))
    return twin ? joinEdits(c, twin, add) : []
  })
  return [...inner, { do: 'merge', id: from.id, into: into.id, ...(add.length && { add: [...add] }) }]
}

/** Make one capability of some. Without `copy`, a person can also add their costs. */
function join(
  look: Look,
  nodes: readonly Node[],
  into: Node,
  label: string,
  name = into.name,
  copy = false,
) {
  // One has a sum of its own, and the other has it in its parts. Then nobody knows the sum of both.
  const mixed = look.sums.some(
    (m) => nodes.some((n) => look.own(n, m.id)) && nodes.some((n) => look.below(n, m.id)),
  )
  if (mixed || look.apart(nodes).length < nodes.length) return []
  const fix = (label: string, add: readonly string[]): CheckFix => ({
    label,
    edits: [
      ...nodes.filter((n) => n !== into).flatMap((n) => joinEdits(n, into, add)),
      ...(name === into.name ? [] : [{ do: 'set', id: into.id, values: { name } } satisfies Edit]),
    ],
    cases: 1,
  })
  const add = copy ? [] : look.sums.filter((m) => nodes.filter((n) => look.own(n, m.id)).length > 1)
  if (!add.length) return [fix(label, [])]
  const said = add.map((m) => {
    const v = nodes.map((n) => n.data[m.id]).filter((x) => typeof x === 'number')
    return m.label + ': ' + v.map(number).join(' + ') + ' = ' + number(v.reduce((a, b) => a + b, 0))
  })
  const labels = add.map((m) => m.label)
  return [
    fix(
      label + ', and add ' + listed(said, 2),
      add.map((m) => m.id),
    ),
    fix(label + ', and keep only its own ' + listed(labels, 2), []),
  ]
}

// The same name ---------------------------------------------------------------------------------------

function sameNames(look: Look): Draft[] {
  const by = new Map<string, Node[]>()
  for (const n of look.nodes) put(by, look.key(n), n)
  const here: CheckCase[] = []
  const copies: CheckCase[] = []
  const away: CheckCase[] = []
  for (const all of by.values()) {
    const nodes = all.length < 2 ? [] : look.apart(all)
    const byParent = new Map<Node | null, Node[]>()
    for (const n of nodes) put(byParent, n.parent, n)
    for (const same of byParent.values()) {
      if (same.length < 2) continue
      // The one with the most inside it is the best one to keep.
      const into = same.reduce((a, b) => (b.children.length > a.children.length ? b : a))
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
    const above = apart.map((n) => n.parent && look.key(n.parent))
    if (above[0] !== null && above.every((p) => p === above[0])) continue
    const few = apart.length < 4 && nodes.length === apart.length
    const copy = few && apart.every((n) => n === apart[0] || isCopy(apart[0], n))
    const steps = withParent(apart)
    ;(copy ? copies : away).push({
      key: keyOf(apart),
      ids: ids(apart),
      name: apart[0].name,
      note:
        number(apart.length) +
        ' times: ' +
        listed(
          apart.map((n) => look.place(n)),
          4,
        ),
      fixes: [
        ...(few
          ? apart.flatMap((n) =>
              join(
                look,
                apart,
                n,
                (copy ? 'Keep only the one ' : 'Make one capability, ') + look.place(n),
                n.name,
                copy,
              ).slice(0, 1),
            )
          : []),
        ...(steps
          ? [
              change(
                'Put the parent behind each name: ' +
                  listed(
                    steps.map((s) => s.to),
                    2,
                  ),
                steps,
                'name',
              ),
            ]
          : []),
      ],
    })
  }
  return [
    {
      code: 'same-name-here',
      level: 'wrong',
      weight: 78,
      cases: here,
      title: (n) => many(n, 'name occurs', 'names occur') + ' more than one time in the same parent',
      why: 'The map shows the same box again, and each count and each sum has it again.',
      fixes: (c) => [together('Make one capability of each', c)],
    },
    {
      code: 'copy',
      level: 'wrong',
      weight: 76,
      cases: copies,
      title: (n) =>
        many(n, 'capability is', 'capabilities are') + ' there more than one time, with the same values',
      why: 'It looks like a copy in another parent. Each count and each sum has it more than one time.',
      fixes: (c) => [together('Keep only the first one of each', c)],
    },
    {
      code: 'same-name',
      level: 'advice',
      weight: 95,
      cases: away,
      title: (n) => many(n, 'name is', 'names are') + ' in more than one parent',
      why: 'If it is one capability, the map shows it more than one time. If not, nobody sees in a list which one it is.',
      fixes: (c) => [together('Put the parent behind each of these names', c, writes)],
    },
  ]
}

/** New names with the name of the parent, when these are all different. */
function withParent(nodes: readonly Node[]) {
  const names = nodes.map((n) => {
    if (!n.parent) return n.name
    const twin = nodes.some(
      (o) => o !== n && o.parent && nameKey(o.parent.name) === nameKey(n.parent!.name),
    )
    const up = twin && n.parent.parent ? n.parent.parent.name + ', ' + n.parent.name : n.parent.name
    return n.name + ' (' + up + ')'
  })
  if (new Set(names.map(nameKey)).size < names.length) return null
  return nodes.flatMap((n, i) => (names[i] === n.name ? [] : [{ ...step(n, n.name), to: names[i] }]))
}

const reasons: Record<Likeness['why'], string> = {
  form: 'The same words in another form',
  word: 'Other words for the same work',
  letter: 'One letter is different, so one of them can be a typing error',
}

function almostSame(look: Look): Draft[] {
  const count = new Map<string, number>()
  const by = new Map<string, Node[]>()
  for (const n of look.nodes) {
    count.set(n.name, (count.get(n.name) ?? 0) + 1)
    put(by, look.key(n), n)
  }
  const taken = new Set<Node>()
  const cases = likeNames(count, look.forms).flatMap(({ names, why }): CheckCase[] => {
    const nodes = look.apart(names.flatMap((name) => by.get(nameKey(name)) ?? []))
    if (why === 'letter') nodes.forEach((n) => taken.add(n))
    const left = new Set(nodes.map((n) => look.key(n)))
    const own = names.filter((name) => left.has(nameKey(name)))
    if (own.length < 2) return []
    const [best] = own
    const beside = nodes.every((n) => n.parent === nodes[0].parent)
    const keep = beside ? [nodes.find((n) => n.name === best) ?? nodes[0]] : nodes
    const steps = nodes.filter((n) => look.key(n) !== nameKey(best)).map((n) => step(n, n.name, best))
    return [
      {
        key: keyOf(nodes),
        ids: ids(nodes),
        name: listed(own),
        note:
          reasons[why] +
          '. ' +
          (beside ? 'All are ' + look.place(nodes[0]) : listed(nodes.map((n) => look.place(n)))),
        fixes: [
          ...(nodes.length < 4
            ? keep.flatMap((n) =>
                join(look, nodes, n, 'Make one capability: ' + best + ', ' + look.place(n), best).slice(
                  0,
                  1,
                ),
              )
            : []),
          // Two boxes with one name in one parent are worse than what is there now.
          ...(beside ? [] : [change('Write ' + best + ' in each place', steps, 'name')]),
        ],
      },
    ]
  })
  const right = new Map(spellings([...count.keys()]).map((s) => [s.wrong, s.right]))
  const errors = look.nodes.flatMap((n): CheckCase[] => {
    const wrong = right.size
      ? look
          .key(n)
          .split(' ')
          .find((w) => right.has(w))
      : undefined
    if (!wrong || taken.has(n)) return []
    const word = right.get(wrong)!
    return [about(n, 'Other names have the word ' + word, rename(n, respell(n.name, wrong, word)))]
  })
  return [
    {
      code: 'almost-same-name',
      level: 'advice',
      weight: 90,
      cases,
      title: (n) => many(n, 'capability has', 'capabilities have') + ' two names that are almost the same',
      why: 'These are probably the same capability from two departments. Then the map shows it two times, and its cost and its owner are in two places.',
      fixes: (c) => [together('Write the most usual name in each place', c, writes)],
    },
    {
      code: 'spelling',
      level: 'advice',
      weight: 70,
      cases: errors,
      title: (n) => many(n, 'name has', 'names have') + ' a word that looks like a typing error',
      why: 'A search for the correct word does not find it, and a person sees the error on the map first.',
      fixes: (c) => [together('Correct all ' + number(c.length), c)],
    },
  ]
}

// The form of the names ---------------------------------------------------------------------------------

const tidy = (s: string) =>
  s
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

function nameForms(look: Look): Draft[] {
  const spaces: CheckCase[] = []
  const numbers: CheckCase[] = []
  const long: CheckCase[] = []
  for (const n of look.nodes) {
    const from = String(n.data.name ?? n.name)
    const to = tidy(from)
    if (to && to !== from) {
      const note = /[\r\n]/.test(from)
        ? 'A new line in the name'
        : /^\s|\s$/.test(from)
          ? 'A space before or after the name'
          : 'More than one space between two words'
      spaces.push({ ...about(n, note), fixes: [change('Write ' + to, [step(n, from, to)], 'name')] })
    }
    const bare = to.replace(numbering, '')
    if (bare !== to) numbers.push(about(n, 'The name is ' + to, rename(n, bare)))
    if (n.name.length > longest && (n.short === n.name || n.short.length > longest)) {
      // The words in brackets explain the name, so a name without them is a good short name.
      const short = tidy(n.name.replace(/\s*[([][^)\]]*[)\]]/g, ''))
      const twin = n.parent?.children.some((o) => o !== n && look.key(o) === nameKey(short))
      const good = short.length >= 4 && short.length <= longest && !twin
      long.push(
        about(
          n,
          number(n.name.length) + ' letters',
          ...(good
            ? [change('Make ' + short + ' its short name', [step(n, undefined, short)], 'short')]
            : []),
        ),
      )
    }
  }
  return [
    {
      code: 'number-in-name',
      level: 'advice',
      weight: 38,
      // One number can be a part of the name.
      cases: numbers.length < 2 ? [] : numbers,
      title: (n) => many(n, 'name starts', 'names start') + ' with a number',
      why: 'The number is wrong after the next move, and it takes the place of the name in a small box. The capabilities have ids of their own.',
      fixes: (c) => [together('Remove these ' + number(c.length) + ' numbers', c)],
    },
    capitals(look),
    {
      code: 'spaces',
      level: 'advice',
      weight: 32,
      cases: spaces,
      title: (n) => many(n, 'name has', 'names have') + ' spaces that nobody sees',
      why: 'A comparison of the names with another file does not find them.',
      fixes: (c) => [together('Remove these spaces in all ' + number(c.length), c)],
    },
    {
      code: 'long-name',
      level: 'advice',
      weight: 30,
      cases: long,
      title: (n) => many(n, 'name is', 'names are') + ' longer than ' + longest + ' letters',
      why: 'A small box on the map has no space for the full name. With a short name, a person can read it there too.',
      fixes: (c) => [together('Use the name without the words in brackets as the short name', c)],
    },
  ]
}

const styles: Record<Style, string> = {
  upper: 'All letters are capitals',
  title: 'A capital in each word',
  sentence: 'A capital in the first word only',
  lower: 'No capital',
}

/** Names with capital letters in another way than most names of the same level. */
function capitals(look: Look): Draft {
  const own = new Map<Node, Style>()
  for (const n of look.nodes) {
    const s = styleOf(n.name)
    if (s) own.set(n, s)
  }
  /** The style of most names. Too few names, or two styles that are equally usual, give no answer. */
  const usual = (nodes: readonly Node[], least: number): Style | null => {
    const by = new Map<Style, number>()
    let total = 0
    for (const n of nodes) {
      const s = own.get(n)
      if (!s) continue
      by.set(s, (by.get(s) ?? 0) + 1)
      total++
    }
    const [first] = [...by].sort((a, b) => b[1] - a[1])
    return first && total >= 5 && first[1] / total >= least ? first[0] : null
  }
  // Many maps have their top level in capitals, or with a capital in each word. That is a choice.
  const byLevel = look.atlas.levels.map((_, i) =>
    usual(
      look.nodes.filter((n) => n.depth === i + 1),
      0.7,
    ),
  )
  const rest = usual(look.nodes, 0.5)
  const proper = properWords(look.nodes.filter((n) => own.get(n) !== 'title').map((n) => n.name))
  return {
    code: 'capitals',
    level: 'advice',
    weight: 35,
    cases: look.nodes.flatMap((n): CheckCase[] => {
      const style = own.get(n)
      const wanted = byLevel[n.depth - 1] ?? rest
      if (!style || !wanted || style === wanted || wanted === 'lower' || wanted === 'upper') return []
      const to = restyle(n.name, wanted, proper)
      return to === n.name ? [] : [about(n, styles[style], rename(n, to))]
    }),
    title: (n) => many(n, 'name uses', 'names use') + ' capital letters in another way than the others',
    why: 'On a map, a name in other letters looks more important than the names beside it.',
    fixes: (c) => [together('Write all ' + number(c.length) + ' like the others', c)],
  }
}

// Names that are not a capability ----------------------------------------------------------------------

function otherThings(look: Look): Draft[] {
  const empty: CheckCase[] = []
  const cases: CheckCase[] = []
  const words = new Map<CheckCase, string>()
  const systems = new Map<string, string>()
  for (const s of look.atlas.sets.values())
    if (s.role === 'systems') for (const i of s.items) if (i.name) systems.set(nameKey(i.name), s.label)
  for (const n of look.nodes) {
    const open = saysNothing(n.name)
    if (open) {
      empty.push(about(n, open === 'open' ? 'There is no real name yet' : 'Nobody can see what is in it'))
      continue
    }
    const list = systems.get(look.key(n))
    const kind = list ? 'system' : notCapability(n.name)
    if (!kind) continue
    const item = about(
      n,
      list ? 'It is also in the list ' + list : 'It looks like a ' + kind,
      ...(kind === 'system' ? asSystem(look, n) : []),
    )
    words.set(item, kind)
    cases.push(item)
  }
  return [
    {
      code: 'empty-name',
      level: 'missing',
      weight: 45,
      cases: empty,
      title: (n) => many(n, 'name tells', 'names tell') + ' nothing',
      why: 'A map with such a name asks the reader a question. Give it a real name, or remove it before the meeting.',
    },
    {
      code: 'not-a-capability',
      level: 'advice',
      weight: 80,
      cases,
      title: (n, c) =>
        many(n, 'name looks', 'names look') +
        ' like ' +
        [...new Set(c.map((x) => 'a ' + words.get(x)))].join(' or ') +
        ', and not like a capability',
      why: 'A capability tells what the organisation can do, and not with which system, project or team. A map with these is old after the next change.',
    },
  ]
}

/**
 * What `above` needs before its part `n` goes, so that the total of each amount stays: the sum of its parts, when it
 * has no amount of its own.
 */
function keepSums(look: Look, n: Node, above: Node) {
  const all = look.sums.filter((m) => look.atlas.number(m, n))
  const set = all.filter((m) => !look.own(above, m.id))
  const values: Edit[] = set.length
    ? [
        {
          do: 'set',
          id: above.id,
          values: Object.fromEntries(set.map((m) => [m.id, look.atlas.number(m, above)])),
        },
      ]
    : []
  return { stay: all.map((m) => m.label), values }
}

/** Move a system out of the map, into the list of the systems of its parent. */
function asSystem(look: Look, n: Node): CheckFix[] {
  const parent = n.parent
  if (n.children.length || !parent) return []
  const set = [...look.atlas.sets.values()].find((s) => s.role === 'systems')
  const names = (look.input.sets?.[set?.id ?? '']?.items ?? [])
    .filter((i) => i.capabilities?.some((c) => target(c) === parent.id))
    .map((i) => i.name)
  const { stay, values } = keepSums(look, n, parent)
  return [
    {
      label:
        'Make ' +
        n.name +
        ' a system of ' +
        parent.name +
        ', and take it out of the map' +
        (stay.length
          ? '. Its ' + listed(stay, 2) + verb(stay.length, ' stays', ' stay') + ' in ' + parent.name
          : ''),
      cases: 1,
      edits: [
        ...values,
        { do: 'remove', id: n.id, add: [] },
        { do: 'list', set: set?.id ?? 'systems', id: parent.id, names: [...names, n.name] },
      ],
    },
  ]
}

/** `c` takes the place of `n`, with the amounts that `n` has itself. They count now, and those of `c` do not. */
function taken(look: Look, n: Node, c: Node): Edit[] {
  const sums = look.sums.filter((m) => look.own(n, m.id) && n.data[m.id] !== c.data[m.id])
  return sums.length
    ? [{ do: 'set', id: c.id, values: Object.fromEntries(sums.map((m) => [m.id, n.data[m.id]])) }]
    : []
}

// The form of the tree ---------------------------------------------------------------------------------

/** A capability with the name of one above it, and a capability with one part inside. */
function doubles(look: Look): Draft[] {
  const same: CheckCase[] = []
  const only: CheckCase[] = []
  for (const n of look.nodes) {
    const key = look.forms.of(n.name).key
    let above = n.parent
    while (above && look.forms.of(above.name).key !== key) above = above.parent
    const [c, more] = n.children
    if (above && key) {
      const direct = above === n.parent
      const one =
        direct &&
        (above.children.length === 1 ||
          (n.children.length > 0 && look.sums.every((m) => !look.own(n, m.id))))
      const to = n.name + ' (' + (direct ? 'general' : n.parent!.name) + ')'
      same.push(
        about(
          n,
          'It is inside ' + above.name + (direct ? '' : ', at level ' + above.depth),
          ...(one
            ? [
                {
                  label:
                    'Make one of the two' +
                    (n.children.length
                      ? ', with the ' + many(n.children.length, 'part') + ' inside it'
                      : ''),
                  edits: joinEdits(n, above),
                  cases: 1,
                },
              ]
            : []),
          rename(n, to, 'Name it ' + to),
        ),
      )
    }
    if (c && !more && look.forms.of(c.name).key !== key) {
      const at = (n.parent ? n.parent.children : look.atlas.domains).indexOf(n)
      only.push({
        ...about(
          n,
          'It has only ' + c.name + ' inside',
          { label: 'Keep ' + n.name + ', and take out ' + c.name, edits: joinEdits(c, n), cases: 1 },
          {
            label: 'Keep ' + c.name + ', and take out ' + n.name,
            edits: [
              ...taken(look, n, c),
              { do: 'move', id: c.id, parent: n.parent?.id ?? look.atlas.root?.id ?? null, at },
              { do: 'merge', id: n.id, into: c.id },
            ],
            cases: 1,
          },
        ),
        key: n.id + ' ' + c.id,
      })
    }
  }
  return [
    {
      code: 'same-as-parent',
      level: 'advice',
      weight: 75,
      cases: same,
      title: (n) =>
        many(n, 'capability has', 'capabilities have') +
        ' the name of a capability above ' +
        verb(n, 'it', 'them'),
      why: 'The map shows one name in two boxes, one in the other. The lower one tells nothing new.',
      // The deepest one goes first, because the one above it takes its place.
      fixes: (c) => [together('Repair all ' + number(c.length), [...c].reverse())],
    },
    {
      code: 'only-child',
      level: 'advice',
      weight: 65,
      cases: only,
      title: (n) => many(n, 'capability has', 'capabilities have') + ' only one part inside',
      why: 'A level with one part is one more box for the same thing. Join the two, or add the parts that are not there yet.',
      fixes: (c) => [together('Keep the upper name in each, and take out the one part', [...c].reverse())],
    },
  ]
}

/** Groups that are much larger, smaller or deeper than the others. */
function shape(look: Look): Draft[] {
  const { domains, levels } = look.atlas
  const size = new Map<Node, string>()
  for (let d = 1; d < levels.length; d++) {
    const parents = look.nodes.filter((n) => n.depth === d && n.children.length)
    const usual = median(parents.map((n) => n.children.length))
    if (parents.length < 4) continue
    for (const n of parents)
      if (n.children.length > 12 && n.children.length >= 3 * usual)
        size.set(
          n,
          number(n.children.length) +
            ' parts directly inside. The others at this level have about ' +
            number(usual),
        )
  }
  const full = domains.filter((n) => n.children.length)
  const usual = median(full.map((n) => n.leaves.length))
  for (const n of full.length < 4 ? [] : full) {
    const own = n.leaves.length
    const large = own >= 30 && own >= 4 * usual
    const small = usual >= 10 && (own <= usual / 10 || own <= 2)
    if ((large || small) && !size.has(n))
      size.set(n, caps(own) + ' at its lowest level. The others have about ' + number(usual))
  }

  const depth = new Map<Node, string>()
  const deepest = new Map(domains.map((d) => [d, Math.max(...d.leaves.map((l) => l.depth))]))
  const level = median([...deepest.values()])
  for (const d of domains.length < 3 ? [] : domains) {
    const own = deepest.get(d)!
    if (own === 1 && full.length >= 0.75 * (domains.length - 1))
      depth.set(d, 'It has nothing inside. The others go to level ' + level)
    else if (own <= level - 2)
      depth.set(d, 'It stops at level ' + own + '. The others go to level ' + level)
    else if (own >= level + 2)
      depth.set(
        d,
        'It goes to level ' +
          own +
          ' (' +
          caps(d.leaves.filter((l) => l.depth === own).length) +
          '). The others go to level ' +
          level,
      )
  }
  const second = look.nodes.filter((n) => n.depth === 2)
  const flat = second.filter((n) => !n.children.length)
  if (second.length >= 10 && flat.length <= second.length / 10)
    for (const n of flat)
      depth.set(
        n,
        'It has nothing inside. ' + number(second.length - flat.length) + ' others at level 2 have',
      )

  const cases = (notes: ReadonlyMap<Node, string>) =>
    [...notes].map(([n, note]) => ({ ...about(n, note), key: n.id + ' ' + note.split('.')[0] }))
  return [
    {
      code: 'uneven-size',
      level: 'advice',
      weight: 55,
      cases: cases(size),
      title: (n) =>
        many(n, 'capability is', 'capabilities are') + ' much larger or smaller than the others',
      why: 'On a map, a large group takes the space of the others, and a small one looks like it is not important. Divide the large one, or put the small one into another.',
    },
    {
      code: 'uneven-depth',
      level: 'advice',
      weight: 72,
      cases: cases(depth),
      title: (n) => many(n, 'branch goes', 'branches go') + ' much deeper or less deep than the others',
      why: 'At one level of the map, some parts have detail and others have none. A count of capabilities is then not a fair comparison.',
    },
    {
      code: 'no-levels',
      level: 'advice',
      weight: 85,
      cases:
        levels.length > 1 || domains.length <= 20
          ? []
          : [
              {
                key: 'list',
                ids: [],
                name: '',
                note: 'Make some domains at the top, and move the capabilities into them',
                fixes: [],
              },
            ],
      title: () => 'The ' + caps(domains.length) + ' are a list, with no level above them',
      why: 'A map shows them as equal boxes in one large group, so nobody finds a capability without a search.',
    },
  ]
}

export const treeChecks = (look: Look): Draft[] => [
  ...sameNames(look),
  ...almostSame(look),
  ...nameForms(look),
  ...otherThings(look),
  ...doubles(look),
  ...shape(look),
]
