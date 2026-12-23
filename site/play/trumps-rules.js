// The rules of Capability trumps, without a page, so that a test can load them.
//
//   const deck = createDeck(atlas)            one card for each capability, with up to six values from the model
//   const match = newMatch(deck, seed)        ten rounds: first the higher number wins, then the table turns and the lower one wins
//   const pair = deal(deck, match)            two cards: some of the free values win, and some lose
//   answer(deck, match, pair, key)            the player picks a value
//   result(deck, match)                       what the player misjudged, and in which direction
//
// A bar shows the share of the other cards that a value beats. A player who only looks at the bars gets half of the rounds.

/** The game is still a game with this number of cards and values. */
export const LEAST = { cards: 10, values: 3 }
const VALUES = 6,
  ROUNDS = 10

const label = (node) => node.short || node.name
const range = (n) => Array.from({ length: n }, (_, i) => i)
const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)
const upper = (s) => s[0].toUpperCase() + s.slice(1)
/** Random numbers that are the same for the same seed. */
export const dice = (seed) => {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}
export function shuffle(list, chance) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(chance() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** What a model must have. A model without values still gives cards to print and to write on. */
export function missing(atlas) {
  const n = atlas.leaves.length
  return n < LEAST.cards ? `This game needs ${LEAST.cards} capabilities or more. This model has ${n}.` : ''
}

// ---- The values ----

const UNITS = {
  'million euro': '€m',
  million: 'million',
  'thousand euro': '€k',
  euro: '€',
  hours: 'h',
  points: '',
}
/** What the page says when a value is higher or lower than the player thinks. */
const TELL = {
  maturity: ['is more mature than you think', 'is less mature than you think'],
  importance: ['is more important than you think', 'is less important than you think'],
  cost: ['costs more than you think', 'costs less than you think'],
  advantage: ['has a larger lead than you think', 'has a smaller lead than you think'],
  needed: [
    'is needed by more capabilities than you think',
    'is needed by fewer capabilities than you think',
  ],
  gap: ['is further from its target than you think', 'is nearer to its target than you think'],
  systems: ['uses more systems than you think', 'uses fewer systems than you think'],
}
/** Measures that are not for this game: the target is in the gap, and a partner or a date is not a value of the capability. */
const NOT = ['target', 'partner', 'assessed', 'load', 'aspect']
const FIRST = ['maturity', 'importance', 'cost', 'advantage', 'needed', 'gap']

/** Up to six values that differ enough between the cards. */
function valuesOf(atlas) {
  const n = atlas.leaves.length,
    measures = [...atlas.measures.values()].filter((m) => m.type === 'number'),
    number = (m, c) => {
      const v = atlas.value(m, c)
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined
    }
  const all = measures.map((m) => ({
    key: FIRST.includes(m.role) ? m.role : m.id,
    role: m.role,
    name:
      m.role === 'advantage'
        ? 'Lead'
        : m.role === 'importance' && /importance/i.test(m.label)
          ? 'Importance'
          : m.label,
    about: m.label,
    unit: m.unit ?? '',
    of: (c) => number(m, c),
  }))
  const to = measures.find((m) => m.role === 'target'),
    now = measures.find((m) => m.role === 'maturity')
  if (atlas.links.length) {
    const users = new Map()
    for (const l of atlas.links) users.set(l.from.id, (users.get(l.from.id) ?? new Set()).add(l.to.id))
    all.push({
      key: 'needed',
      role: 'needed',
      name: 'Needed by',
      about: 'The number of capabilities that take a supply from this one',
      unit: '',
      of: (c) => users.get(c.id)?.size ?? 0,
    })
  }
  if (to && now)
    all.push({
      key: 'gap',
      role: 'gap',
      name: 'Gap to target',
      about: `${to.label} minus ${lower(now.label)}`,
      unit: now.unit ?? '',
      of: (c) => {
        const a = number(to, c),
          b = number(now, c)
        return a === undefined || b === undefined ? undefined : a - b
      },
    })
  const systems = [...atlas.sets.values()].find((s) => s.role === 'systems')
  if (systems) {
    const uses = new Map()
    for (const item of systems.items)
      for (const l of new Set(item.nodes.flatMap((x) => (x.leaves?.length ? x.leaves : [x]))))
        uses.set(l.id, (uses.get(l.id) ?? 0) + 1)
    all.push({
      key: 'systems',
      role: 'systems',
      name: 'Systems',
      about: `The number of entries in ‘${systems.label}’`,
      unit: '',
      of: (c) => uses.get(c.id) ?? 0,
    })
  }
  const place = (v) => {
    const i = FIRST.indexOf(v.role)
    return i >= 0 ? i : v.role === 'aspect' ? 90 : v.role === 'systems' ? 50 : 20
  }
  const differs = (v) => {
    const list = atlas.leaves.map(v.of).filter((x) => x !== undefined),
      times = new Map()
    for (const x of list) times.set(x, (times.get(x) ?? 0) + 1)
    return list.length >= n * 0.6 && times.size > 2 && Math.max(...times.values()) <= list.length * 0.7
  }
  const usable = all.filter((v) => (v.role === 'aspect' || !NOT.includes(v.role)) && differs(v))
  return usable
    .sort((a, b) => place(a) - place(b))
    .slice(0, VALUES)
    .map((v) => {
      const list = atlas.leaves.map(v.of).filter((x) => x !== undefined),
        whole = list.every(Number.isInteger),
        digits = whole || Math.max(...list.map(Math.abs)) >= 1000 ? 0 : 1,
        unit = UNITS[v.unit] ?? (v.unit.length < 9 ? v.unit : ''),
        show = (x) =>
          x === undefined
            ? '–'
            : x
                .toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })
                .replace('-', '−'),
        tell = (v.role === 'maturity' && !/matur/i.test(v.name)
          ? ['is better than you think', 'is weaker than you think']
          : TELL[v.role]) ?? [
          `has a higher value for ‘${v.name}’ than you think`,
          `has a lower value for ‘${v.name}’ than you think`,
        ]
      return {
        ...v,
        digits,
        label: unit ? `${v.name}, ${unit}` : v.name,
        show,
        full: (x) =>
          x === undefined
            ? 'not known'
            : v.unit === '%'
              ? `${show(x)}%`
              : `${show(x)}${v.unit ? ` ${v.unit}` : ''}`,
        tell: (more) => tell[more ? 0 : 1],
      }
    })
}

/** One card for each capability. */
export function createDeck(atlas) {
  const values = valuesOf(atlas),
    names = atlas.leaves.map(label)
  const cards = atlas.leaves.map((node, i) => {
    const group = node.group && node.group !== node ? node.group : node.domain,
      domain = node.domain && node.domain !== node ? node.domain : null
    return {
      i,
      id: node.id,
      node,
      // Two capabilities with one name get the name of their group.
      name:
        names.filter((x) => x === names[i]).length > 1 && group
          ? `${names[i]} (${label(group)})`
          : names[i],
      full: node.name,
      domain,
      group: group ?? node,
      where: [...new Set([domain, group].filter(Boolean).map(label))].join(', '),
      needs: [...new Set(atlas.links.filter((l) => l.to === node).map((l) => label(l.from)))],
      feeds: [...new Set(atlas.links.filter((l) => l.from === node).map((l) => label(l.to)))],
      v: Object.fromEntries(
        values.map((v) => {
          const x = v.of(node)
          // Two cards that show the same number have the same number.
          return [v.key, x === undefined ? undefined : +x.toFixed(v.digits)]
        }),
      ),
      above: {},
      below: {},
    }
  })
  for (const { key } of values) {
    const known = cards.filter((c) => c.v[key] !== undefined)
    for (const c of known) {
      c.below[key] = known.filter((o) => o.v[key] < c.v[key]).length
      c.above[key] = known.filter((o) => o.v[key] > c.v[key]).length
    }
  }
  const rounds = Math.min(ROUNDS, Math.floor(cards.length / 2)),
    known = Object.fromEntries(
      values.map((v) => [v.key, cards.filter((c) => c.v[v.key] !== undefined).length]),
    )
  return {
    atlas,
    cards,
    values,
    known,
    rounds,
    turn: Math.ceil(rounds / 2), // from this round, the lower number wins
    // In each round, two or more values are free.
    uses: values.length > 1 ? Math.ceil(rounds / (values.length - 1)) : 0,
    playable: values.length >= LEAST.values && cards.length >= LEAST.cards,
  }
}
/** The length of a bar: the share of the other cards that have a lower value. */
export const bar = (deck, card, key) => (card.below[key] ?? 0) / Math.max(1, deck.known[key] - 1)

// ---- The match ----

export function newMatch(deck, seed = Date.now()) {
  const chance = dice(seed),
    { rounds, turn } = deck,
    traps = Math.floor(rounds / 2),
    early = chance() < 0.5 ? Math.floor(traps / 2) : Math.ceil(traps / 2),
    half = (n, t) =>
      shuffle(
        range(n).map((i) => i < t),
        chance,
      )
  const homes = [...new Set(deck.cards.map((c) => c.domain ?? c.group))],
    order = []
  while (order.length < rounds) order.push(...shuffle(homes, chance))
  return {
    seed,
    chance,
    log: [],
    uses: Object.fromEntries(deck.values.map((v) => [v.key, deck.uses])),
    traps: [...half(turn, early), ...half(rounds - turn, traps - early)],
    order: order.slice(0, rounds),
  }
}
/** True while the higher number wins. */
export const upward = (deck, match, round = match.log.length) => round < deck.turn
/** The share of the other cards that a card wins against with a value. */
const power = (deck, card, key, up) =>
  (up ? card.below : card.above)[key] / Math.max(1, deck.known[key] - 1)
/** The value that looks best to a player who does not know the other card. */
export const obvious = (deck, card, keys, up) =>
  keys.reduce((a, k) => (power(deck, card, k, up) > power(deck, card, a, up) ? k : a))
const wins = (mine, other, key, up) => (up ? mine.v[key] > other.v[key] : mine.v[key] < other.v[key])

/**
 * Two cards for the next round. Some free values win and some lose, with no tie and no close call.
 * In a trap, the value that looks best loses. In the other rounds it wins.
 */
export function deal(deck, match) {
  const round = match.log.length,
    up = upward(deck, match),
    trap = match.traps[round],
    want = match.order[round],
    seen = new Set(match.log.flatMap((r) => [r.mine, r.other])),
    last = new Set(match.log.slice(-2).flatMap((r) => [r.mine, r.other])),
    keys = deck.values.map((v) => v.key).filter((k) => match.uses[k] > 0)
  // In a small deck, the last lines permit close calls, cards that the player saw before, and another round than the plan.
  for (const [margin, anywhere, options, sure, again, any] of [
    [0.12, false, 3, 0.03],
    [0.08, false, 3, 0.03],
    [0.08, false, 2, 0.02],
    [0.08, true, 2, 0.02],
    [0.05, true, 2, 0.01],
    [0.02, true, 1, 0.001],
    [0, true, 0, 0],
    [0.05, true, 1, 0.01, true],
    [0, true, 0, 0, true],
    [0, true, 0, 0, true, true],
  ]) {
    const found = [],
      open = deck.cards.filter((c) => !(again ? last : seen).has(c))
    for (const other of open) {
      if (!anywhere && (other.domain ?? other.group) !== want) continue
      for (const mine of open) {
        if (
          mine === other ||
          (margin && mine.domain && mine.domain === other.domain && deck.cards.length > 30)
        )
          continue
        const free = keys.filter(
          (k) =>
            mine.v[k] !== undefined && other.v[k] !== undefined && (margin || mine.v[k] !== other.v[k]),
        )
        if (free.length < 2) continue
        const mineIs = free.map((k) => power(deck, mine, k, up)),
          diff = free.map((k, i) => mineIs[i] - power(deck, other, k, up))
        if (diff.some((d) => Math.abs(d) < margin || d === 0)) continue
        if (mineIs.filter((x) => x > 0.25).length < Math.min(options, free.length)) continue
        const good = diff.filter((d) => d > 0).length
        if (!good || good === free.length || (margin && free.length > 3 && good > free.length / 2)) continue
        const best = obvious(deck, mine, free, up),
          top = Math.max(...mineIs)
        // One value looks best, and not two.
        if (
          mineIs.filter((x) => top - x <= sure).length > 1 ||
          (!any && wins(mine, other, best, up) === trap)
        )
          continue
        found.push({
          mine,
          other,
          free,
          best,
          trap: !wins(mine, other, best, up),
          up,
          luck: match.chance() + Math.abs(diff[free.indexOf(best)]) * (trap ? 1 : 0),
        })
      }
    }
    if (found.length) {
      found.sort((a, b) => b.luck - a.luck)
      return found[Math.floor(match.chance() * Math.min(6, found.length))]
    }
  }
  return null
}

/** The player picks a value. The match keeps the round: { won, more, miss }. `more`: the other card has more than the player thinks. */
export function answer(deck, match, pair, key) {
  const { mine, other, up } = pair,
    won = wins(mine, other, key, up),
    hopeless = !power(deck, mine, key, up) // a value that beats no card is a card given up, and not a guess
  match.uses[key]--
  const round = {
    ...pair,
    key,
    won,
    more: up,
    miss: won || hopeless ? 0 : Math.abs(bar(deck, other, key) - bar(deck, mine, key)),
    better: pair.free
      .filter((k) => wins(mine, other, k, up))
      .sort(
        (a, b) =>
          Math.abs(bar(deck, mine, b) - bar(deck, other, b)) -
          Math.abs(bar(deck, mine, a) - bar(deck, other, a)),
      )[0],
  }
  match.log.push(round)
  return round
}

// ---- What the page says ----

const valueOf = (deck, key) => deck.values.find((v) => v.key === key)
/** One true fact about a value: what it is, and how rare that is in the deck. */
export function truth(deck, card, key) {
  const v = valueOf(deck, key),
    [n, side] =
      card.above[key] <= card.below[key] ? [card.above[key], 'higher'] : [card.below[key], 'lower']
  const rank = !n
    ? `No capability has a ${side} value.`
    : n === 1
      ? `Only one capability has a ${side} value.`
      : `${n <= deck.known[key] / 4 ? `Only ${n}` : n} of ${deck.known[key]} have a ${side} value.`
  return `${sentence(v, card)} ${rank}`
}
const count = (n, one, many) => (n === 0 ? `no ${one}` : n === 1 ? `one ${one}` : `${n} ${many}`)
/** ‘Maturity of Payments: 3.’ */
const sentence = (v, card) =>
  v.role === 'needed'
    ? `${card.name} is needed by ${count(card.v.needed, 'capability', 'capabilities')}.`
    : v.role === 'systems'
      ? `${card.name} uses ${count(card.v.systems, 'system', 'systems')}.`
      : `${upper(lower(v.name))} of ${card.name}: ${v.full(card.v[v.key])}.`
/** What the player thought, and what is true: ‘Payments is more mature than you think. You bet: below 3. It is 4.’ */
export function claim(deck, r) {
  const v = valueOf(deck, r.key)
  return {
    head: `${r.other.name} ${v.tell(r.more)}.`,
    text: `You bet: ${r.more ? 'below' : 'above'} ${v.show(r.mine.v[r.key])}. It is ${v.full(r.other.v[r.key])}.`,
  }
}
/** The match in numbers and sentences. */
export function result(deck, match) {
  const right = match.log.filter((r) => r.won),
    wrong = match.log.filter((r) => !r.won).sort((a, b) => b.miss - a.miss),
    more = wrong.filter((r) => r.miss && r.more).length,
    less = wrong.filter((r) => r.miss && !r.more).length
  const far = (r) => Math.abs(bar(deck, r.other, r.best) - bar(deck, r.mine, r.best)),
    call = right.filter((r) => r.trap).sort((a, b) => far(b) - far(a))[0] ?? right[0],
    top = wrong.find((r) => r.miss) ?? call ?? wrong[0]
  return {
    right,
    wrong,
    top,
    more,
    less,
    // The number of rounds that a player gets who only looks at the bars.
    base: match.log.filter((r) => !r.trap).length,
    values: deck.values.map((v) => ({ v, asked: match.log.filter((r) => r.key === v.key) })),
  }
}
/** What to ask after a wrong answer. Each question comes from the direction of the mistake. */
const ASK = {
  maturity: ['What do we do well here, and who knows it?', 'What did we not see, and who has the problem?'],
  importance: ['Who has a problem first when it is bad?', 'Do we give it too much attention?'],
  cost: ['What do we get for this money?', 'Is it enough?'],
  advantage: ['How do we keep this lead?', 'Do we want to be better than the others here?'],
  needed: ['Do we ask them before we change it?', 'Could we change it without a large risk?'],
  gap: ['Who closes the gap, and with which money?', 'Is the target high enough?'],
  systems: ['Which of them can stop?', 'What happens when one of them stops?'],
}
/** One question for the team about a round. */
export function ask(deck, r) {
  const v = valueOf(deck, r.key),
    questions = ASK[v.role]
  if (!r.miss || !questions) return question(deck, r.other)
  const x = r.other.v[r.key]
  if (v.role === 'gap' && x <= 0) return 'It is at its target. Is this good enough for the next years?'
  if (v.role === 'needed' && !x)
    return 'No capability needs it in this model. Is this true, or is a link missing?'
  if (v.role === 'needed' && x === 1 && r.more) return 'Which capability needs it, and does it know?'
  return questions[r.more ? 0 : 1]
}
/** One question for the team about a card, from its values. */
export function question(deck, card) {
  const at = (role) => deck.values.find((v) => v.role === role),
    has = (role) => at(role) && card.v[at(role).key] !== undefined,
    say = (role) => at(role).full(card.v[at(role).key]),
    high = (role, share) => has(role) && bar(deck, card, at(role).key) >= share,
    low = (role, share) =>
      has(role) && card.above[at(role).key] / Math.max(1, deck.known[at(role).key] - 1) >= share,
    name = (role) => lower(at(role).name)
  if (high('importance', 0.6) && low('maturity', 0.5))
    return `The ${name('importance')} is ${say('importance')}, but the ${name('maturity')} is only ${say('maturity')}. What stops us?`
  if (low('importance', 0.6) && high('cost', 0.6))
    return `The ${name('importance')} is only ${say('importance')}, but it costs ${say('cost')}. Is that correct?`
  if (has('gap') && card.v.gap <= 0) return 'It is at its target. Is this good enough for the next years?'
  if (high('needed', 0.8))
    return `${card.v.needed === 1 ? 'One capability needs' : `${card.v.needed} capabilities need`} it. What do we do when it stops?`
  if (high('advantage', 0.8))
    return `Its lead is ${say('advantage')}, one of the largest. How do we keep it?`
  if (high('gap', 0.7)) return `The gap to the target is ${say('gap')}. Who closes it?`
  if (high('cost', 0.8)) return `It costs ${say('cost')}, more than most. What do we get for it?`
  if (has('maturity')) return `The ${name('maturity')} is ${say('maturity')}. Do you agree?`
  return 'Is it strong or weak? How do you know?'
}
