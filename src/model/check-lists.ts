import { nameGroups, nameKey } from './alike.js'
import {
  Look,
  caps,
  filled,
  listed,
  many,
  number,
  share,
  step,
  target,
  together,
  verb,
} from './check-kit.js'
import type { Draft } from './check-kit.js'
import { likeNames, put, slip } from './check-names.js'
import type { CheckCase, CheckFix } from './check.js'
import type { Edit } from './edit.js'
import { knots } from './outage.js'
import type { ItemInput, ItemSet, LinkInput, Node } from './types.js'

/** Names on capabilities: the items of a set, or an attribute with one name. */
interface Names {
  id: string
  label: string
  set: boolean
  /** The names of persons, and not of departments. */
  people: boolean
  /** The names that each capability has itself. */
  direct: ReadonlyMap<Node, readonly string[]>
  /** All names, as they are in the model. */
  names: readonly string[]
  /** The items of a set with each name, as an edit calls them. */
  items?: ReadonlyMap<string, readonly Called[]>
}
type Called = Pick<Edit & { do: 'item' }, 'item' | 'named'>
/** How an edit calls each item. The name of one can be the id of another, and two items can have one id. */
function calling(items: readonly ItemInput[]) {
  const ids = new Map<string | undefined, number>()
  for (const { id } of items) ids.set(id, (ids.get(id) ?? 0) + 1)
  return (it: ItemInput): Called =>
    it.id !== undefined && ids.get(it.id) === 1 ? { item: it.id } : { item: nameOf(it), named: true }
}

const nameOf = (i: ItemInput) => i.name ?? i.id ?? ''
const person =
  /\bowners?\b|\bresponsible\b|accountable|steward|custodian|\blead\b(?! time)|\bejere?\b|ansvarlig|verantwortlich/i
/** The name of a column says that a person is in it. `Ownership: internal` and `Lead time` do not say this. */
const isPerson = (label: string, id: string) =>
  person.test(label + ' ' + id.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/_/g, ' '))

function ofSet(look: Look, s: Pick<ItemSet, 'id' | 'label'>): Names {
  const items = look.input.sets![s.id].items
  const direct = new Map<Node, string[]>()
  for (const it of items)
    for (const c of it.capabilities ?? []) {
      const n = look.node(target(c))
      if (n) put(direct, n, nameOf(it))
    }
  const people = isPerson(s.label, s.id)
  const call = calling(items)
  const called = new Map<string, Called[]>()
  for (const it of items) put(called, nameOf(it), call(it))
  return { id: s.id, label: s.label, set: true, people, direct, names: items.map(nameOf), items: called }
}
function ofValues(look: Look, m: { id: string; label: string }): Names {
  const direct = new Map<Node, string[]>()
  for (const n of look.nodes)
    if (filled(n.data[m.id]) && typeof n.data[m.id] === 'string') direct.set(n, [n.data[m.id] as string])
  const names = [...new Set([...direct.values()].flat())]
  return { id: m.id, label: m.label, set: false, people: isPerson(m.label, m.id), direct, names }
}

const give = (o: Names, id: string, names: readonly string[]): Edit =>
  o.set ? { do: 'list', set: o.id, id, names } : { do: 'set', id, values: { [o.id]: names[0] ?? null } }

/** The edits that give the items or the values with these names the first name. */
function oneName(
  o: Names,
  users: ReadonlyMap<string, readonly string[]>,
  [best, ...rest]: readonly string[],
): Edit[] {
  return o.set
    ? rest.flatMap((n) =>
        (o.items?.get(n) ?? []).map((i): Edit => ({ do: 'item', set: o.id, ...i, values: { name: best } })),
      )
    : rest.flatMap((n) => (users.get(n) ?? []).map((id) => give(o, id, [best])))
}
function usersOf(o: Names) {
  const by = new Map<string, string[]>()
  for (const [n, list] of o.direct) for (const name of list) put(by, name, n.id)
  return by
}

// Owners ----------------------------------------------------------------------------------------------------

/** Two ways to write one person end with the same family name. So each name meets only a few others. */
function families(names: readonly string[]) {
  const end = new Map<string, string>()
  const near = new Map<string, string[]>()
  const endOf = (n: string) => {
    const key = nameKey(n)
    const [last, first] = n.split(',')
    if (!end.has(key))
      end.set(key, (first === undefined ? key : nameKey(first + ' ' + last)).split(' ').at(-1)!)
    return end.get(key)!
  }
  // `Berg, Anna` has the same words as `Berg Anna`, and this one says where both belong.
  const all = [...new Set(names)].sort((a, b) => Number(a.includes(',')) - Number(b.includes(',')))
  const of = new Map(all.map((n) => [n, endOf(n)]))
  for (const n of names) put(near, of.get(n)!, n)
  return [...near.values()]
}

const known = new WeakMap<Names, { groups: string[][]; of: (n: string) => string }>()
/** One name for each person, from all ways to write it. Three findings need it. */
function persons(o: Names) {
  let p = known.get(o)
  if (p) return p
  const names = [...o.names, ...[...o.direct.values()].flat()]
  const at = new Map([...new Set(names)].map((n, i) => [n, i]))
  const groups = (o.people ? families(names) : [names])
    .flatMap((l) => nameGroups(l, o.people))
    .sort((a, b) => at.get(a[0])! - at.get(b[0])!)
  const one = new Map(groups.flatMap((g) => g.map((n) => [n, g[0]] as const)))
  known.set(o, (p = { groups, of: (n) => one.get(n) ?? n }))
  return p
}

function noOwner(look: Look, o: Names): Draft {
  const { leaves } = look
  const { of } = persons(o)
  const single = (n: Node) => {
    const own = new Set((o.direct.get(n) ?? []).map(of))
    return own.size === 1 ? [...own][0] : undefined
  }
  const above = (l: Node) => {
    let p = l.parent
    while (p && !o.direct.has(p)) p = p.parent
    return p
  }
  // In a list with an owner in most rows, an empty one is a hole. In other models the owner above is sufficient.
  const each = leaves.filter((l) => o.direct.has(l)).length >= leaves.length / 2
  const root = look.atlas.root?.id
  const all =
    !!root &&
    o.set &&
    look.input.sets![o.id].items.some((i) => i.capabilities?.some((c) => target(c) === root))
  const none = all && !each ? [] : leaves.filter((l) => !o.direct.has(l) && (each || !above(l)))
  /** The owner of the capability above, or of almost all others in the same part. */
  const guess = (l: Node): { name: string; from: Node; up: boolean } | undefined => {
    const p = above(l)
    const name = p && single(p)
    if (name) return { name, from: p, up: true }
    for (let g = l.parent; g; g = g.parent) {
      const count = new Map<string, number>()
      const known = g.leaves.map(single).filter((s) => s !== undefined)
      if (!known.length) continue
      for (const s of known) count.set(s, (count.get(s) ?? 0) + 1)
      const [best, n] = [...count].sort((a, b) => b[1] - a[1])[0]
      return known.length > 1 && n >= 0.8 * known.length ? { name: best, from: g, up: false } : undefined
    }
    return undefined
  }
  const guesses = new Map(none.map((l) => [l, guess(l)]))
  const inherit = none.filter(above).length
  const ups = new Set<CheckCase>()
  const cases = look.short(none).map(({ node, leaves: list }): CheckCase => {
    const known = list.map((l) => guesses.get(l)).filter((g) => g !== undefined)
    const names = [...new Set(known.map((g) => g.name))]
    const sure = names.length === 1 && known.length === list.length
    const [first] = known
    const item: CheckCase = {
      key: node.id,
      ids: [node.id],
      count: list.length,
      note:
        (node.children.length ? 'All ' + number(list.length) + ' inside it. ' : '') +
        (!sure
          ? 'Nothing around it tells who it is'
          : first.up
            ? first.from.name + ' has ' + first.name
            : 'The others in ' + first.from.name + ' have ' + first.name),
      fixes: sure
        ? [
            {
              label: 'Make ' + first.name + ' the owner',
              cases: 1,
              edits: list.map((l) => give(o, l.id, [first.name])),
              steps: list.map((l) => step(l, undefined, first.name)),
            },
          ]
        : [],
    }
    if (sure && known.every((g) => g.up)) ups.add(item)
    return item
  })
  return {
    code: 'no-owner',
    of: o.id,
    level: 'missing',
    weight: 90,
    cases,
    title: (n) =>
      caps(n) +
      look.lowest +
      (o.people
        ? verb(n, ' has', ' have') + ' no owner'
        : verb(n, ' is', ' are') + ' not in the list ' + o.label),
    why: !inherit
      ? 'No view can show who decides there.'
      : 'The views show the owner of the capability above' +
        (inherit < none.length ? ' for ' + number(inherit) + ' of them, and no owner for the others' : '') +
        '. Is this correct?',
    where: look.places,
    fixes: (c) => {
      const count = (l: readonly CheckCase[]) => l.reduce((a, x) => a + (x.count ?? 1), 0)
      const all = count(c)
      const fix = (own: readonly CheckCase[], from: string) =>
        together('Give ' + share(count(own), all) + ' the owner of ' + from, own)
      return [
        fix(
          c.filter((x) => ups.has(x)),
          'the capability above',
        ),
        fix(
          c.filter((x) => x.fixes.length && !ups.has(x)),
          'the capabilities beside them',
        ),
      ]
    },
  }
}

function manyOwners(look: Look, o: Names): Draft {
  const { of } = persons(o)
  const sure = new Set<CheckCase>()
  const cases: CheckCase[] = []
  for (const [n, list] of o.direct) {
    const own = [...new Set(list.map(of))]
    if (own.length < 2) continue
    let above = n.parent
    while (above && !o.direct.has(above)) above = above.parent
    const up = own.filter((name) => above && o.direct.get(above)!.map(of).includes(name))
    // The owner of the capability above is the most probable one.
    const order = [...up, ...own.filter((name) => !up.includes(name))]
    const item: CheckCase = {
      key: n.id + ' ' + [...own].sort().join('; '),
      ids: [n.id],
      note: 'It has ' + listed(own),
      fixes: order
        .slice(0, 4)
        .map((name) => ({ label: 'Keep only ' + name, edits: [give(o, n.id, [name])], cases: 1 })),
    }
    if (up.length === 1) sure.add(item)
    cases.push(item)
  }
  return {
    code: 'many-owners',
    of: o.id,
    level: 'advice',
    weight: 78,
    // When many capabilities have two owners, that is how this organisation works.
    cases: cases.length > o.direct.size * 0.4 ? [] : cases,
    title: (n) => many(n, 'capability has', 'capabilities have') + ' more than one owner',
    why: 'It is not clear who decides. And a view of the owners counts them for each owner, so all owners together have more than the model.',
    fixes: (c) => {
      const own = c.filter((x) => sure.has(x))
      return [
        together('Keep only the owner of the capability above, for ' + share(own.length, c.length), own),
      ]
    },
  }
}

function ownerNames(o: Names): Draft {
  const { groups } = persons(o)
  const users = usersOf(o)
  const caseOf = (group: readonly string[], note?: string): CheckCase => {
    const ids = [...new Set(group.flatMap((n) => users.get(n) ?? []))]
    return {
      key: [...group].sort().join('; '),
      ids,
      name: group[0],
      note: note ?? 'Also ' + listed(group.slice(1), 6) + ', on ' + caps(ids.length) + ' in total',
      fixes: [
        { label: 'Make one owner of ' + listed(group, 6), edits: oneName(o, users, group), cases: 1 },
      ],
    }
  }
  const sure = groups.filter((g) => g.length > 1).map((g) => caseOf(g))
  // One letter in a long name is probably an error, but it can be two persons. So the button for all leaves it out.
  const doubt = new Set<CheckCase>()
  /** The names that are the same without the word at one place. */
  const rest = new Map<string, { at: number; word: string }[]>()
  groups.forEach((g, at) => {
    const words = nameKey(g[0]).split(' ')
    if (words.length > 1)
      words.forEach((word, k) => put(rest, words.map((w, i) => (i === k ? '' : w)).join(' '), { at, word }))
  })
  const near: [number, number][] = []
  for (const all of rest.values())
    all.forEach((a, k) => {
      for (const b of all.slice(k + 1)) if (slip(a.word, b.word)) near.push([a.at, b.at])
    })
  for (const [i, j] of near.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const pair = [groups[i][0], groups[j][0]].sort(
      (a, b) => (users.get(b)?.length ?? 0) - (users.get(a)?.length ?? 0),
    )
    doubt.add(caseOf(pair, 'Also ' + pair[1] + '. One letter is different, so ask if this is one person'))
  }
  return {
    code: 'owner-names',
    of: o.id,
    level: 'wrong',
    weight: 85,
    cases: [...sure, ...doubt],
    title: (n) => many(n, 'owner is', 'owners are') + ' in the model with more than one name',
    why: (c) =>
      c.every((x) => doubt.has(x))
        ? 'If this is one person, each view shows two owners with a part of the capabilities each.'
        : 'Each view counts each name as an owner, so the number of capabilities and the cost of these owners are too low.',
    fixes: (c) => {
      const own = c.filter((x) => !doubt.has(x))
      return [together('Give each of these ' + number(own.length) + ' owners one name', own)]
    },
  }
}

// Lists -----------------------------------------------------------------------------------------------------

/** Names in a list that a person reads as one name. */
function listNames(look: Look, o: Names): Draft {
  const users = usersOf(o)
  const count = new Map(o.names.map((n) => [n, users.get(n)?.length ?? 0]))
  const by = new Map<string, string[]>()
  for (const [name] of [...count].sort((a, b) => b[1] - a[1])) {
    const key = nameKey(name)
    if (key) put(by, key, name)
  }
  const like = likeNames(count, look.forms)
    .filter((g) => g.why !== 'word')
    .map((g) => g.names.map(nameKey))
  const taken = new Set(like.flat())
  const groups = [...like, ...[...by.keys()].filter((k) => !taken.has(k)).map((k) => [k])]
    .map((keys) => keys.flatMap((k) => by.get(k)!))
    .filter((g) => g.length > 1)
  return {
    code: 'list-names',
    of: o.id,
    level: 'wrong',
    weight: 40,
    cases: groups.map((g) => ({
      key: [...g].sort().join('; '),
      ids: [...new Set(g.flatMap((n) => users.get(n) ?? []))],
      name: g[0],
      note: 'Also ' + listed(g.slice(1), 6),
      fixes: [{ label: 'Make one of ' + listed(g, 6), edits: oneName(o, users, g), cases: 1 }],
    })),
    title: (n) =>
      many(n, 'name in ' + o.label + ' is', 'names in ' + o.label + ' are') + ' there in more than one way',
    why: 'Each view counts these as different things, so each of them has too few capabilities.',
    fixes: (c) => [together('Give each of these ' + number(c.length) + ' one name', c)],
  }
}

/** The items without a capability, and the items with one that is not in the model. */
function items(look: Look, s: Pick<ItemSet, 'id' | 'label'>): Draft[] {
  const all: readonly ItemInput[] = look.input.sets![s.id].items
  const call = calling(all)
  const lost: CheckCase[] = []
  const empty: CheckCase[] = []
  for (const it of all) {
    const name = nameOf(it)
    const list = it.capabilities ?? []
    const bad = list.filter((c) => !look.has(target(c)))
    const fix = (label: string, values: Record<string, unknown> | null): CheckFix[] => [
      { label, edits: [{ do: 'item', set: s.id, ...call(it), values }], cases: 1 },
    ]
    if (bad.length)
      lost.push({
        key: name + ' ' + bad.map(target).join(' '),
        ids: list.map(target).filter((id) => !!look.node(id)),
        name,
        note: 'Not in the model: ' + listed(bad.map((c) => String(target(c)))),
        fixes: fix('Remove ' + many(bad.length, 'link') + ' of ' + name, {
          capabilities: list.filter((c) => !bad.includes(c)),
        }),
      })
    else if (!list.length)
      empty.push({
        key: name,
        ids: [],
        name,
        note: 'It has no capability',
        fixes: fix('Remove ' + name + ' from the list', null),
      })
  }
  return [
    {
      code: 'item-to-nothing',
      of: s.id,
      level: 'wrong',
      weight: 54,
      cases: lost,
      title: (n) =>
        many(n, 'item of ' + s.label + ' has', 'items of ' + s.label + ' have') +
        ' a capability that is not in the model',
      why: 'The views cannot show this, so the picture has fewer capabilities than the list.',
      fixes: (c) => [together('Remove all links to nothing', c)],
    },
    {
      code: 'empty-item',
      of: s.id,
      level: 'missing',
      weight: 40,
      cases: empty,
      title: (n) =>
        many(n, 'item of ' + s.label + ' has', 'items of ' + s.label + ' have') + ' no capability',
      why: 'No view shows what has no capability. Is the capability missing, or is the item old?',
      fixes: (c) => [together('Remove these ' + number(c.length) + ' items', c)],
    },
  ]
}

function links(look: Look): Draft {
  const all: readonly LinkInput[] = Array.isArray(look.input.links) ? look.input.links : []
  const lost = all.filter((l) => l && typeof l === 'object' && (!look.has(l.from) || !look.has(l.to)))
  const byName = new Map<string, Node | null>()
  if (lost.length)
    for (const n of look.nodes) byName.set(nameKey(n.name), byName.has(nameKey(n.name)) ? null : n)
  const cases = lost.map((l): CheckCase => {
    const nameAt = (id: string) => look.node(id)?.name ?? String(id)
    /** A link can have the name of a capability in place of its id. */
    const real = (id: string) => (look.has(id) ? id : byName.get(nameKey(String(id)))?.id)
    const [from, to] = [real(l.from), real(l.to)]
    const { from: _, to: __, ...values } = l
    const cut: Edit = { do: 'unlink', from: l.from, to: l.to }
    return {
      key: l.from + ' > ' + l.to,
      ids: [l.from, l.to].filter((id) => !!look.node(id)),
      name: nameAt(l.from) + ' to ' + nameAt(l.to),
      note: 'Not in the model: ' + listed([l.from, l.to].filter((id) => !look.has(id)).map(String)),
      fixes: [
        ...(from && to && from !== to
          ? [
              {
                label: 'Connect ' + nameAt(from) + ' to ' + nameAt(to),
                edits: [cut, { do: 'link', from, to, values } satisfies Edit],
                cases: 1,
              },
            ]
          : []),
        { label: 'Remove the link', edits: [cut], cases: 1 },
      ],
    }
  })
  return {
    code: 'link-to-nothing',
    level: 'wrong',
    weight: 55,
    cases,
    title: (n) => many(n, 'link goes', 'links go') + ' to something that is not in the model',
    why: 'The views leave these links out, so a failure looks smaller than it is.',
    fixes: (c) => {
      const named = c.filter((x) => x.fixes.length > 1)
      return [
        together('Connect ' + share(named.length, c.length) + ' by name', named),
        together('Remove these ' + number(c.length) + ' links', c, (x) => x.fixes.at(-1)),
      ]
    },
  }
}

/** Capabilities that need each other. In a true model large groups are normal, so only a small one has its names. */
function circles(look: Look): Draft {
  const { nodes } = look
  const at = new Map(nodes.map((n, i) => [n, i]))
  const needs = nodes.map((): number[] => [])
  for (const l of look.atlas.links) needs[at.get(l.to)!]?.push(at.get(l.from)!)
  const all = knots(needs)
    .map((g) => g.sort((a, b) => a - b))
    .sort((a, b) => a[0] - b[0])
  const small = all.filter((g) => g.length < 4)
  const large = all.filter((g) => g.length > 3).sort((a, b) => b.length - a.length)
  const id = (i: number) => nodes[i].id
  const cases = small.map((g): CheckCase => {
    const [a, b, c] = g
    // The way around, when there is one that goes through all three.
    const way = [
      [a, b, c],
      [a, c, b],
    ].find((w) => g.length === 3 && w.every((x, i) => needs[x].includes(w[(i + 1) % 3])))
    return {
      key: g.map(id).sort().join(' > '),
      ids: g.map(id),
      name: listed(g.map((i) => nodes[i].name)),
      note: way
        ? listed(way.map((x, i) => nodes[x].name + ' needs ' + nodes[way[(i + 1) % 3]].name))
        : 'Each of them needs the other' + (g.length > 2 ? 's' : ''),
      fixes: [],
    }
  })
  if (large.length)
    cases.push({
      key: 'large',
      ids: large.flat().map(id),
      name: many(large.length, 'larger group'),
      note:
        large.length > 1
          ? 'The largest has ' + caps(large[0].length) + '. This is usual'
          : 'It has ' + caps(large[0].length) + '. This is usual',
      count: large.length,
      fixes: [],
    })
  return {
    code: 'circle',
    level: 'advice',
    weight: 12,
    cases,
    title: (n) => 'The links go in a circle in ' + many(n, 'group') + ' of capabilities',
    why: 'If one of them stops, the others can stop too. This can be correct. See if each link has the right direction.',
  }
}

export function listChecks(look: Look): Draft[] {
  const { atlas, input } = look
  const sets = [...atlas.sets.values()].map((s) => ({ ...ofSet(look, s), role: s.role }))
  const values = [...atlas.measures.values()]
    .filter((m) => m.type === 'category' || (m.type === 'text' && isPerson(m.label, m.id)))
    // The words of a declared category are a choice.
    .filter((m) => !Object.keys(input.measures?.[m.id]?.categories ?? {}).length)
    .map((m) => ofValues(look, m))
  const owners = [...sets.filter((s) => s.role === 'units'), ...values.filter((o) => o.people)]
    .filter((o) => o.direct.size)
    .sort((a, b) => Number(b.people) - Number(a.people) || b.direct.size - a.direct.size)
  const [main] = owners
  return [
    ...(main ? [noOwner(look, main)] : []),
    ...(main?.people ? [manyOwners(look, main)] : []),
    ...[...sets, ...values].map((o) => (o.people ? ownerNames(o) : listNames(look, o))),
    ...sets.flatMap((s) => items(look, s)),
    links(look),
    circles(look),
  ]
}
