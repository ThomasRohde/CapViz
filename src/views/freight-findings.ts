import { allOf } from '../model/count.js'
import type { Node } from '../model/types.js'
import { degrees, isOut } from './freight-trains.js'
import type { Ties } from './freight-trains.js'
import { count, list } from './view.js'
import type { Context } from './view.js'

const others = (n: number) => count(n, 'other')
const need = (n: number) => (n === 1 ? 'needs' : 'need')

interface Top {
  value: number
  nodes: Node[]
}
/** The capabilities with the largest number, when there is one above zero. */
function top(nodes: readonly Node[], of: (n: Node) => number): Top {
  const value = nodes.reduce((a, l) => Math.max(a, of(l)), 0)
  return { value, nodes: value ? nodes.filter((l) => of(l) === value) : [] }
}
const names = (nodes: readonly Node[]) => list(nodes.map((l) => l.short))

/** The pairs of visible capabilities that need each other. */
const pairsOf = (ties: Ties) =>
  ties.list.flatMap(({ from, to, both }): [Node, Node][] =>
    both && !isOut(from) && !isOut(to) && from.index < to.index ? [[from, to]] : [],
  )

/** Say who needs whom, and put the numbers of each capability in its tooltip. */
export function tell(c: Context, ties: Ties, lit: Node, hub: Node) {
  const { atlas } = c
  const { leaves } = atlas
  const { needs, needed } = degrees(ties.list)
  const pairs = pairsOf(ties)
  const partners = new Map<Node, Node[]>()
  for (const [a, b] of pairs)
    for (const [x, y] of [
      [a, b],
      [b, a],
    ])
      partners.set(x, [...(partners.get(x) ?? []), y])
  // In a large model, the picture has only one level, and each capability in it stands for many.
  const hidden = leaves.some((l) => atlas.below(l) > 0)
  const level = Math.max(...leaves.map((l) => atlas.full.find(l.id)?.depth ?? 1))
  // The tooltip already has the number of links between the visible capabilities.
  const foreign = ties.list.filter((t) => isOut(t.from) || isOut(t.to))
  const away = degrees(foreign)
  for (const l of leaves) {
    if (foreign.length)
      c.note(l, 'In other parts', 'needs ' + away.needs(l) + ', is needed by ' + away.needed(l))
    if (partners.has(l)) c.note(l, 'Needs each other', names(partners.get(l)!))
    if (hidden) c.note(l, 'Links in the model', String(ties.links.get(l) ?? 0))
  }
  const at = hidden ? ' at level ' + level : ''
  const all = 'the ' + count(leaves.length, 'capability') + at

  /** Too many are at the top, so the sentence is about the number. */
  const many = (verb: string, verbs: string, t: Top) => {
    const what = others(t.value)
    c.find(
      t.nodes.length === leaves.length
        ? 'Each of ' + all + ' ' + verb + ' ' + what + '.'
        : t.nodes.length +
            ' capabilities ' +
            verbs +
            ' ' +
            what +
            ' each, for example ' +
            names(t.nodes.slice(0, 3)) +
            '. No capability ' +
            verb +
            ' more.',
      t.nodes,
    )
  }

  if (lit !== hub)
    c.find(
      lit.short +
        ' needs ' +
        others(needs(lit)) +
        ', and ' +
        others(needed(lit)) +
        ' ' +
        need(needed(lit)) +
        ' it.',
      [lit],
    )

  if (!ties.list.length) {
    // The view is open here only for a part of a model that has links in other places.
    const part = atlas.trail[atlas.trail.length - 1]
    const own = (atlas.input.links ?? []).filter((l) => l.from === part?.id || l.to === part?.id).length
    c.find(
      own
        ? part.name + ' has ' + count(own, 'link') + ', but no capability inside it has one of its own.'
        : 'No capability here has a link in the model.',
      leaves,
    )
    c.description = 'Locomotives without wagons, because no capability here has a link.'
    return
  }
  const first = top(leaves, needed)
  const [only, second] = ties.list
  if (!second) {
    const [from, to] = [only.from, only.to]
    c.find(
      'There is only one dependency here: ' + to.short + ' needs ' + from.short + '.',
      [from, to].filter((x): x is Node => !isOut(x)),
    )
  } else if (first.nodes.length === 1) {
    const [node] = first.nodes
    const next = top(
      leaves.filter((l) => l !== node),
      needed,
    )
    const who = atlas.options.focus === undefined ? first.value + ' of ' + all : others(first.value)
    const then = !next.value
      ? ''
      : next.nodes.length > 3
        ? ' No other is needed by more than ' + next.value + '.'
        : ' Next ' +
          (next.nodes.length === 1 ? 'is ' : 'are ') +
          names(next.nodes) +
          ' with ' +
          next.value +
          '.'
    c.find(
      who + ' ' + need(first.value) + ' ' + node.short + '.' + then,
      next.nodes.length > 3 ? [node] : [node, ...next.nodes],
    )
  } else if (first.nodes.length > 3) many('is needed by', 'are needed by', first)
  else if (first.nodes.length)
    c.find(names(first.nodes) + ' are needed the most: by ' + others(first.value) + ' each.', first.nodes)

  const most = top(leaves, needs)
  if (second && most.nodes.length > 3) many('needs', 'need', most)
  else if (second && most.nodes.length) {
    const one = most.nodes.length === 1
    c.find(
      names(most.nodes) +
        (one ? ' needs' : ' need') +
        ' the most: ' +
        others(most.value) +
        (one ? '.' : ' each.'),
      most.nodes,
    )
  }

  const busy = top(leaves, (l) => partners.get(l)?.length ?? 0)
  if (pairs.length > 3 && busy.value > 1)
    c.find(
      pairs.length +
        ' pairs need each other. ' +
        names(busy.nodes) +
        ' ' +
        (busy.nodes.length === 1 ? 'is' : 'are each') +
        ' in ' +
        busy.value +
        ' of them.',
      [...busy.nodes, ...busy.nodes.flatMap((l) => partners.get(l)!)],
    )
  else if (pairs.length)
    c.find(
      (pairs.length === 1 ? 'One pair needs' : pairs.length + ' pairs need') +
        ' each other: ' +
        pairs
          .slice(0, 3)
          .map(([a, b]) => a.short + ' with ' + b.short)
          .join(', ') +
        '.',
      pairs.flat(),
    )
  else if (second) c.find('No two capabilities need each other.')

  const alone = leaves.filter((l) => !needs(l) && !needed(l))
  if (foreign.length) {
    const times = new Map<string, number>()
    for (const { from, to } of foreign) {
      const { short } = isOut(from) ? from : to
      times.set(short, (times.get(short) ?? 0) + 1)
    }
    const [often] = [...times].reduce((a, b) => (b[1] > a[1] ? b : a))
    c.find(
      (foreign.length < ties.list.length
        ? foreign.length + ' of ' + count(ties.list.length, 'dependency')
        : allOf(foreign.length, 'dependency', 'dependencies')) +
        (foreign.length === 1 ? ' is' : ' are') +
        ' with another part of the model, ' +
        (foreign.length === 1 ? '' : 'most often ') +
        'with ' +
        often +
        '.',
    )
  } else if (alone.length)
    c.find(
      names(alone) +
        (alone.length === 1
          ? ' needs nothing, and nobody needs it.'
          : ' need nothing, and nobody needs them.'),
      alone,
    )
  else if (hidden && ties.inside)
    c.find(
      'The model has ' +
        count(ties.between + ties.inside, 'link') +
        '. ' +
        ties.inside +
        ' ' +
        (ties.inside === 1 ? 'stays' : 'stay') +
        ' inside one capability' +
        at +
        '. The others make ' +
        count(ties.list.length, 'wagon') +
        '.',
    )
  c.findings.splice(4)
  c.description =
    count(leaves.length, 'locomotive') +
    ' with ' +
    count(ties.list.length, 'wagon') +
    ' on parallel tracks. Each locomotive is a capability' +
    at +
    ', and each wagon has the name of one dependency.'
}
