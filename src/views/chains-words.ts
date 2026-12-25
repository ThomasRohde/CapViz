import { floorOf, hang, isKnown, isWhole, same, tally } from './chains-model.js'
import type { Chain, Part, Repair, Yard } from './chains-model.js'
import { percent } from './chains-scene.js'
import { lower } from './parts.js'
import { count, decimal, list } from './view.js'
import type { Context } from './view.js'

const quote = (s: string) => '“' + s + '”'

/** What the sentences are about. */
export interface Story {
  yard: Yard
  chains: readonly Chain[]
  repairs: readonly Repair[]
  /** The number of repairs that are done. */
  steps: number
  noun: string
}

/** The sentences, with the answer to the question first. */
export function findings(c: Context, s: Story) {
  const all = [answer(c, s), effect(s), deeper(c, s), unknown(c, s), empty(s), together(s), shared(s)]
  for (const f of all.filter((x) => x !== undefined).slice(0, 4))
    c.find(
      f.text,
      f.parts.map((p) => p.node),
    )
}

interface Sentence {
  text: string
  parts: readonly Part[]
}
const nameOf = (p: Part) => p.own.name
/** Names in a sentence. With an "and" inside a name, all of them get quotes. */
const names = (parts: readonly Part[]) => {
  const all = parts.map(nameOf)
  return list(all.length > 1 && all.slice(0, 3).some((n) => /,| and /.test(n)) ? all.map(quote) : all, 3)
}

/** "the maturity is 2, and the target is 4" */
function values(c: Context, value: number, target: number | undefined) {
  const label = lower(c.measure('maturity').label)
  return target === undefined
    ? 'the ' + label + ' is ' + decimal(value) + ' of ' + decimal(c.measure('maturity').high)
    : 'the ' + label + ' is ' + decimal(value) + ', and the target is ' + decimal(target)
}

/** "Both goals" or "all 4 goals" */
function allOf(value: number, noun: string, start: boolean) {
  const words = value === 2 ? 'both' + tally(2, noun).slice(1) : 'all ' + tally(value, noun)
  return start ? words[0].toUpperCase() + words.slice(1) : words
}

/** Which one breaks first, and where. */
function answer(c: Context, { chains, steps, noun }: Story): Sentence {
  const known = chains.filter((k) => k.strength !== undefined)
  const floor = floorOf(chains)
  // An opened part has only some links of a chain, so the sentence is not about the full goal.
  const place = c.atlas.options.focus === undefined ? '' : 'In this part, '
  const time = steps ? (place ? 'after ' : 'After ') + count(steps, 'repair') + ', ' : ''
  const after = place + time
  const start = (text: string) => after + (after ? lower(text) : text)
  if (!known.length) return { text: 'No link has a value, so the weakest link is not known.', parts: [] }
  if (isWhole(floor))
    return {
      text: start(
        !isKnown(chains)
          ? 'No link with a value has less than its full strength.'
          : (chains.length === 1 ? quote(chains[0].item.name) : 'Each ' + noun) +
              ' holds. No link has less than its full strength.',
      ),
      parts: [],
    }
  const first = known.filter((k) => same(k.strength!, floor))
  const weak = [...new Map(first.flatMap((k) => k.weak).map((p) => [p.id, p])).values()]
  const [part] = weak
  if (chains.length === 1)
    return {
      text:
        after +
        quote(first[0].item.name) +
        ' is as strong as its weakest link. ' +
        (weak.length > 1
          ? names(weak) + ' are equally weak: ' + percent(floor) + '.'
          : 'This is ' + nameOf(part) + ': ' + values(c, part.value!, part.target) + '.'),
      parts: weak,
    }
  if (first.length === 1)
    return {
      text:
        after +
        quote(first[0].item.name) +
        ' breaks first' +
        (weak.length > 1
          ? '. ' + names(weak) + ' are equally weak: ' + percent(floor) + '.'
          : ', at ' + nameOf(part) + ': ' + values(c, part.value!, part.target) + '.') +
        almost(known, floor),
      parts: weak,
    }
  if (weak.length === 1)
    return {
      text:
        after +
        (first.length < chains.length
          ? first.length + ' of ' + tally(chains.length, noun)
          : allOf(first.length, noun, !after)) +
        ' break first, at the same link: ' +
        nameOf(part) +
        '. Here, ' +
        values(c, part.value!, part.target) +
        '.',
      parts: weak,
    }
  return {
    text:
      after +
      list(
        first.map((k) => quote(k.item.name)),
        3,
      ) +
      ' break first, at ' +
      names(weak) +
      '. Each link has ' +
      percent(floor) +
      ' of its full strength.',
    parts: weak,
  }
}

/** The next chain, when its strength is nearly the same. The values are not exact, so it can also be the first. */
function almost(known: readonly Chain[], floor: number) {
  const next = known.find((k) => !same(k.strength!, floor))
  return next && next.strength! - floor < 0.03 && !isWhole(next.strength!)
    ? ' ' + quote(next.item.name) + ' is almost as weak: ' + percent(next.strength!) + '.'
    : ''
}

/** What the next repair changes: the new weakest links tell how much it helps. */
function effect({ yard, chains, repairs, steps, noun }: Story): Sentence | undefined {
  const next = repairs[steps]
  if (!next) return undefined
  const { part } = next
  const done = repairs.slice(0, steps + 1).map((r) => r.part.id)
  const later = new Map(hang(yard, new Set(done)).map((k) => [k.item, k]))
  const mine = chains.filter((k) => k.weak.some((w) => w.id === part.id))
  const [goal] = mine
  if (!next.better)
    return {
      text:
        'One repair does not help ' +
        quote(goal.item.name) +
        ', because its weakest links are equally weak: ' +
        names(goal.weak) +
        '.',
      parts: goal.weak,
    }
  const helped = mine.filter((k) => k.weak.length === 1)
  const now = percent(part.strength!)
  if (helped.length > 1) {
    const least = Math.min(...helped.map((k) => Math.min(1, later.get(k.item)!.strength!)))
    return {
      text:
        'Repair ' +
        nameOf(part) +
        ', and ' +
        tally(helped.length, noun) +
        ' become stronger: from ' +
        now +
        ' to ' +
        percent(least) +
        (isWhole(least) ? '.' : ' or more.'),
      parts: [part],
    }
  }
  const then = later.get(helped[0].item)!
  const name = quote(helped[0].item.name)
  if (isWhole(then.strength!))
    return {
      text:
        'Repair ' +
        nameOf(part) +
        ', and ' +
        (isKnown([then]) ? name + ' holds.' : name + ' has no other link that is known to be weak.'),
      parts: [part],
    }
  const [second] = then.weak
  const close = then.strength! - part.strength! < 0.05
  return {
    text: close
      ? 'One repair is not enough for ' +
        name +
        '. Behind ' +
        nameOf(part) +
        ' (' +
        now +
        '), ' +
        nameOf(second) +
        ' is almost as weak (' +
        percent(then.strength!) +
        ').'
      : 'Repair ' +
        nameOf(part) +
        ', and ' +
        name +
        ' goes from ' +
        now +
        ' to ' +
        percent(then.strength!) +
        '. Then ' +
        nameOf(second) +
        ' is its weakest link.',
    parts: [part, second],
  }
}

/** The parts of a yard, each one time. */
const partsOf = (yard: Yard) => [...new Set(yard.items.flatMap((i) => i.parts))]

/** A link is a mean of its parts, and a mean hides the weakest one. */
function deeper(c: Context, { yard, chains, repairs, steps, noun }: Story): Sentence | undefined {
  const done = new Set(repairs.slice(0, steps).map((r) => r.part.id))
  const [part] = partsOf(yard)
    .filter((p) => p.inner && !done.has(p.id))
    .sort((a, b) => a.inner!.strength - b.inner!.strength || b.uses - a.uses)
  if (!part?.inner || part.inner.strength > floorOf(chains) - 0.01) return undefined
  const { node, value, target } = part.inner
  return {
    text:
      'A mean hides weaker parts. At ' +
      node.name +
      ', ' +
      values(c, value, target) +
      '. It is inside ' +
      nameOf(part) +
      ', a link of ' +
      tally(part.uses, noun) +
      '.',
    parts: [part],
  }
}

function unknown(c: Context, { yard, chains }: Story): Sentence | undefined {
  const parts = partsOf(yard).filter((p) => p.strength === undefined)
  if (!parts.length) return undefined
  const label = lower(c.measure('maturity').label)
  const [goal, ...others] = chains.filter((k) => k.links.some((l) => l.id === parts[0].id))
  return {
    text:
      parts.length === 1 && !others.length
        ? nameOf(parts[0]) +
          ' has no ' +
          label +
          ', so it can be a weaker link of ' +
          quote(goal.item.name) +
          '.'
        : (parts.length === 1 ? nameOf(parts[0]) + ' has' : parts.length + ' links have') +
          ' no ' +
          label +
          ', so ' +
          (parts.length === 1 ? 'it' : 'they') +
          ' can be weaker than the picture shows' +
          (parts.length === 1 ? '.' : ': ' + names(parts) + '.'),
    parts,
  }
}

function empty({ yard, noun }: Story): Sentence | undefined {
  const { empty: none } = yard
  if (!none.length) return undefined
  return {
    text:
      tally(none.length, noun) +
      (none.length === 1 ? ' has' : ' have') +
      ' no capability in the model, and so no chain: ' +
      list(
        none.map((i) => quote(i.name)),
        3,
      ) +
      '.',
    parts: [],
  }
}

/** What all repairs of the list do together. */
function together({ chains, repairs, steps, noun }: Story): Sentence | undefined {
  const left = repairs.slice(steps)
  const last = left[left.length - 1]
  if (left.length < 2 || !last) return undefined
  const now = percent(floorOf(chains)),
    then = percent(last.floor)
  if (now === then) return undefined
  return {
    text:
      'The ' +
      count(left.length, steps ? 'other repair' : 'repair') +
      ' in the list ' +
      (isWhole(last.floor)
        ? isKnown(chains)
          ? 'give ' + (chains.length > 1 ? 'each ' : 'the ') + noun + ' all of its strength.'
          : 'give each link with a value all of its strength.'
        : 'lift the lowest strength from ' + now + ' to ' + then + '.'),
    parts: left.map((r) => r.part),
  }
}

/** The capability that most chains need, when the answer does not have it. */
function shared({ yard, chains, noun }: Story): Sentence | undefined {
  const [part, next] = partsOf(yard).sort((a, b) => b.uses - a.uses)
  const floor = floorOf(chains)
  if (
    !part ||
    part.uses < 2 ||
    chains.some((k) => same(k.strength ?? 1, floor) && k.weak.some((w) => w.id === part.id))
  )
    return undefined
  return {
    text:
      (part.uses === chains.length ? 'Each ' + noun : tally(part.uses, noun)) +
      (part.uses === chains.length ? ' needs ' : ' need ') +
      nameOf(part) +
      (next?.uses === part.uses || part.uses === chains.length ? '.' : ', more than any other capability.'),
    parts: [part],
  }
}
