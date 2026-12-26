import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { ask, notUsed, pictureOf, suggest } from '../dist/answers.js'
import { createAtlas, withIds } from '../dist/capviz.js'
import { sizeOfUnit } from '../dist/model/units.js'

// Questions that nobody wrote: each one gets its conditions by chance. The true number comes from a direct count in the
// file, and not from CapViz. An answer has this number, or it tells what it leaves out. A sentence with another number
// and no such note is the worst answer, because it looks right.
// More questions, or others: QUESTIONS=2000 SEED=5 node --test tests/answer-questions.test.mjs

const each = Number(process.env.QUESTIONS ?? 60)
const seed = Number(process.env.SEED ?? 26)

function random(start) {
  let s = start
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const plus = (list) => list.reduce((a, b) => a + b, 0)

/** The same model as other people write it: the target has a year and comes first, and the cost is in thousands. */
function asOthersWrite(file) {
  const all = Object.entries(file.measures ?? {})
  const role = (r) => all.find(([, m]) => m.role === r)
  const [now, target, cost] = [role('maturity'), role('target'), role('cost')]
  if (now) now[1].label = 'Maturity now'
  if (target) target[1].label = 'Maturity 2028'
  if (cost) {
    Object.assign(cost[1], { label: 'Cost 2026', unit: 'kDKK' })
    delete cost[1].domain
    const walk = (n) => {
      if (typeof n[cost[0]] === 'number') n[cost[0]] = Math.round(n[cost[0]] * 1000)
      n.children?.forEach(walk)
    }
    file.roots.forEach(walk)
  }
  file.measures = Object.fromEntries([...(target ? [target] : []), ...all.filter((x) => x !== target)])
  return file
}

/** The plain data of a file. */
function open(name, others = false) {
  const read = JSON.parse(readFileSync('models/' + name, 'utf8'))
  const file = withIds(others ? asOthersWrite(read) : read)
  const column = (role) => Object.entries(file.measures ?? {}).find(([, m]) => m.role === role)?.[0]
  const set = (role) => Object.values(file.sets ?? {}).find((s) => s.role === role)
  const on = (s) => {
    const by = new Map()
    for (const item of s?.items ?? [])
      for (const c of item.capabilities ?? []) {
        const id = c.capability ?? c
        by.set(id, [...(by.get(id) ?? []), item.name])
      }
    return by
  }
  const [units, systems] = [set('units'), set('systems')]
  const [owns, runs] = [on(units), on(systems)]
  const [leaves, groups] = [[], []]
  const walk = (n, path) => {
    const all = [...path, n]
    if (n.children?.length) {
      if (all.length < 3) groups.push(n)
      for (const c of n.children) walk(c, all)
      return
    }
    const ids = all.map((x) => x.id)
    // The own owners win, and else those of the nearest group. A system of a group serves all its capabilities.
    const owners = owns.get(ids.findLast((id) => owns.has(id))) ?? []
    const systems = [...new Set(ids.flatMap((id) => runs.get(id) ?? []))]
    leaves.push({ ...n, ids: new Set(ids), owners, systems })
  }
  for (const root of file.roots) walk(root, [])
  const names = [...leaves, ...groups, ...Object.values(file.sets ?? {}).flatMap((s) => s.items)].map((x) =>
    x.name.toLowerCase(),
  )
  const shorts = groups.flatMap((g) => (g.short ? [g.short.toLowerCase()] : []))
  const once = (x) => [...names, ...shorts].filter((n) => n === x.name.toLowerCase()).length === 1
  return {
    name,
    atlas: createAtlas(file),
    leaves,
    parts: groups,
    tops: createAtlas(file).domains.map((d) => ({ id: d.id, name: d.name })),
    groups: groups.filter(once),
    units: (units?.items ?? []).filter(once),
    systems: systems?.items.length ? systems.items : undefined,
    maturity: column('maturity'),
    cost: column('cost'),
    /** How many of the unit of the cost are one million. */
    million: others ? 1000 : 1,
    importance: column('importance'),
    target: column('target'),
    five: file.measures?.[column('maturity')]?.domain?.[1] === 5,
  }
}

/** One question with its true answer. */
function make(m, pick) {
  const { maturity, cost, importance, target } = m
  const amount = [...m.leaves.map((l) => l[cost]).filter((v) => v > 0)].sort((a, b) => a - b)
  const limit = Math.ceil(amount[Math.floor(amount.length * 0.7)] / m.million)
  const kinds = [
    ['in', 'in', 'out', 'out', 'both', 'neither'],
    ['owner', 'other'],
    ['low', 'high', 'level', 'gap', 'dear', 'many', 'few'],
  ]
  const word = pick(m.systems?.length ? ['systems', 'applications'] : [''])
  const conditions = {
    in() {
      const g = pick(m.groups)
      return [`in ${g.name}`, (l) => l.ids.has(g.id)]
    },
    out() {
      const g = pick(m.groups)
      return [
        `${pick(['not in', 'outside', 'that are not in', 'except in'])} ${g.name}`,
        (l) => !l.ids.has(g.id),
      ]
    },
    both() {
      const [a, b] = [pick(m.groups), pick(m.groups)]
      return [`in ${a.name} ${pick(['and', 'or'])} ${b.name}`, (l) => l.ids.has(a.id) || l.ids.has(b.id)]
    },
    neither() {
      const [a, b] = [pick(m.groups), pick(m.groups)]
      return [
        `${pick(['not in', 'outside'])} ${a.name} ${pick(['and', 'or'])} ${b.name}`,
        (l) => !l.ids.has(a.id) && !l.ids.has(b.id),
      ]
    },
    owner() {
      const { name } = pick(m.units)
      return [`${pick(['of', 'owned by', 'that belong to'])} ${name}`, (l) => l.owners.includes(name)]
    },
    other() {
      const { name } = pick(m.units)
      return [
        pick([`not owned by ${name}`, `that ${name} does not own`, `that are not of ${name}`]),
        (l) => !l.owners.includes(name),
      ]
    },
    low() {
      const v = pick([2, 2.5, 3])
      return [
        `with ${pick(['', 'a '])}maturity ${pick(['below', 'under', 'less than'])} ${v}`,
        (l) => l[maturity] < v,
      ]
    },
    high() {
      const v = pick([3, 3.5, 4])
      return [
        pick([`with maturity ${v} or higher`, `with a maturity of at least ${v}`]),
        (l) => l[maturity] >= v,
      ]
    },
    level() {
      const v = pick([2, 3])
      return [`with maturity ${v}`, (l) => l[maturity] === v]
    },
    gap: () => [pick(['below target', 'below their target']), (l) => l[maturity] < l[target]],
    dear: () => [
      pick([`that cost more than ${limit} million`, `with a cost above ${limit * m.million}`]),
      (l) => l[cost] > limit * m.million,
    ],
    many() {
      const v = pick([2, 3])
      return [
        pick([`with at least ${v} ${word}`, `with ${v} or more ${word}`]),
        (l) => l.systems.length >= v,
      ]
    },
    few() {
      const v = pick([2, 3])
      return [`with fewer than ${v} ${word}`, (l) => l.systems.length < v]
    },
  }
  const has = {
    owner: m.units.length,
    other: m.units.length,
    level: maturity,
    low: maturity,
    high: maturity,
    gap: maturity && target,
    dear: cost && limit >= 1,
    many: word,
    few: word,
  }
  const usual = [
    ['weak', (l) => l[maturity] < 3],
    ['important', (l) => l[importance] >= 4],
    ['weak and important', (l) => l[maturity] < 3 && l[importance] >= 4],
  ]
  const before =
    maturity && importance && m.five
      ? pick([['', () => true], ['', () => true], ...usual])
      : ['', () => true]
  const order = [0, 1, 2].sort(() => pick([1, -1]))
  const chosen = order.slice(0, pick([1, 1, 2, 2, 3])).flatMap((i) => {
    const able = kinds[i].filter((k) => !(k in has) || has[k])
    // `Weak capabilities with maturity 3 or higher` is no question.
    const able2 = able.filter((k) => !(before[0].includes('weak') && /^(?:low|high|level|gap)$/.test(k)))
    return able2.length ? [conditions[pick(able2)]()] : []
  })
  const joint = pick([' ', ' ', ' and '])
  const what = [before[0], 'capabilities', chosen.map((c) => c[0]).join(joint)].filter(Boolean).join(' ')
  const fit = m.leaves.filter((l) => before[1](l) && chosen.every((c) => c[1](l)))
  const of = (key) => fit.map((l) => l[key]).filter((v) => typeof v === 'number')
  const best = (key, way) => {
    const list = fit.filter((l) => typeof l[key] === 'number')
    const v = Math[way](...list.map((l) => l[key]))
    return list.filter((l) => l[key] === v).map((l) => l.name)
  }
  const forms = {
    count: () => [
      pick([
        `How many ${what} are there`,
        `How many ${what} do we have`,
        `What is the number of ${what}`,
        `Count the ${what}`,
      ]),
      fit.length,
    ],
    which: () => [`Which ${what} do we have`, fit.length],
    sum: () => [
      pick([`How much do the ${what} cost`, `What is the total cost of the ${what}`]),
      plus(of(cost)),
    ],
    mean: () => [
      pick([`What is the average maturity of the ${what}`, `How mature are the ${what}`]),
      of(maturity).length ? plus(of(maturity)) / of(maturity).length : 0,
    ],
    top: () => [
      pick([`Which of the ${what} is the most expensive`, `Of the ${what}, which one costs the most`]),
      best(cost, 'max'),
    ],
    worst: () => [`Which of the ${what} is the weakest`, best(maturity, 'min')],
    among() {
      const n = pick([10, 20])
      const list = m.leaves.filter((l) => l[cost] !== undefined).sort((a, b) => b[cost] - a[cost])
      // With an equal cost at the limit, there is more than one true list.
      if (!list[n] || list[n - 1][cost] === list[n][cost] || !chosen.length || before[0])
        return forms.count()
      const both = list.slice(0, n).filter((l) => chosen.every((c) => c[1](l)))
      const is = chosen.map((c) => c[0].replace(/^that /, '')).join(' and ')
      const start = /^(?:in|not in|outside|owned|not owned|below|are)/.test(is) ? 'are ' : ''
      const verb = /^with/.test(is) ? is.replace(/^with/, 'have') : start + is
      return [
        `Of the ${n} most expensive capabilities, how many ${verb.replace(/^are are/, 'are')}`,
        both.length,
      ]
    },
    /** The amounts of the domains: which one is the first, and how many are above a limit. */
    parts() {
      const list = m.tops.map((g) => {
        const own = m.leaves.filter((l) => l.ids.has(g.id))
        const [money, now] = [cost, maturity].map((k) =>
          own.map((l) => l[k]).filter((v) => v !== undefined),
        )
        return { name: g.name, cost: plus(money), now: plus(now) / now.length }
      })
      if (cost && pick([true, false])) {
        const v = Math.round((plus(list.map((x) => x.cost)) / list.length / m.million) * 10) / 10
        return [
          pick([
            `Which domains cost more than ${v} million`,
            `Which domains have a cost above ${v} million`,
          ]),
          list.filter((x) => x.cost > v * m.million).length,
        ]
      }
      const key = maturity && pick([true, false]) ? 'now' : cost ? 'cost' : 'now'
      const [way, word] = pick([
        ['max', 'highest'],
        ['min', 'lowest'],
      ])
      const v = Math[way](...list.map((x) => x[key]))
      return [
        `Which domain has the ${word} ${key === 'now' ? 'maturity' : 'cost'}`,
        list.filter((x) => Math.abs(x[key] - v) < 0.005).map((x) => x.name),
      ]
    },
    share() {
      const [a, b] = [pick(m.groups), pick(m.units)]
      const list = m.leaves.filter((l) => l.ids.has(a.id))
      const part = list.filter((l) => l.owners.includes(b.name))
      const [x, y] = [part, list].map((s) => plus(s.map((l) => l[cost] ?? 0)))
      return [`What share of the cost in ${a.name} belongs to ${b.name}`, (x / y) * 100, 'share']
    },
  }
  const able = Object.keys(forms).filter(
    (f) =>
      (!/sum|top|among|share/.test(f) || cost) &&
      (!/mean|worst/.test(f) || maturity) &&
      (f !== 'parts' || cost || maturity) &&
      (f !== 'share' || m.units.length),
  )
  const form = pick(able)
  const [question, truth, kind] = forms[form]()
  // The cost of an owner alone has only a part of what two owners have together, and its proof tells it.
  const shared =
    form === 'sum' &&
    !before[0] &&
    chosen.length === 1 &&
    plus(fit.map((l) => (l[cost] ?? 0) / l.owners.length))
  return { form: kind ?? form, question: question + '?', truth, fit, shared }
}

/** What a person sees first, and the note beside it. */
function answer(question, atlas) {
  const asked = ask(question, atlas)
  const note = asked.lacks ?? asked.unknown?.join() ?? asked.rest
  if (asked.fact) return { text: asked.fact.text, note }
  const best = asked.answers.find((a) => a.ready)
  if (!best) return { text: '', note: note ?? 'No answer' }
  const { headlines, found } = pictureOf(atlas, best)
  const first = headlines[asked.where === undefined && found ? 1 : 0] ?? headlines[0]
  if (!first) return { text: '', note: note ?? 'No headline' }
  return {
    text: first.text,
    note: note ?? (asked.where ? undefined : notUsed(question, first, best, atlas)),
  }
}

const numbers = (s) => (s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((x) => Number(x.replace(/,/g, '')))
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
function isTrue({ form, truth, fit, shared }, text) {
  if (Array.isArray(truth)) {
    if (!truth.length) return /^(?:No capability|None)/.test(text)
    if (form !== 'parts' && truth.length === fit.length && /^(?:All|Both) /.test(text)) return true
    return truth.some((n) => text.includes(n)) || new RegExp(`^(?:The )?${truth.length} of the `).test(text)
  }
  if (!fit.length && !/^(?:share|among|parts)$/.test(form)) return /\b(?:no|none|0)\b/i.test(text)
  if (!truth) return /\b(?:no|none|0|less than)\b/i.test(text)
  const near = (x) =>
    form === 'share'
      ? Math.abs(x - truth) <= 0.51
      : form === 'mean'
        ? Math.abs(x - truth) <= 0.0051
        : form === 'sum'
          ? Math.abs(x - truth) <= Math.max(0.0051, truth * 0.0005)
          : x === truth
  return (
    numbers(text).some((x) => near(x) || (shared && Math.abs(x - shared) < 0.0051)) ||
    (truth < 11 && new RegExp(`\\b${words[truth]}\\b`, 'i').test(text)) ||
    (form === 'share' &&
      (truth < 1 ? /less than 1%/ : truth > 99 ? /all|more than 99%/ : /^$/).test(text)) ||
    // `All 34 capabilities` and `the only capability`.
    (truth === fit.length && /^All /.test(text)) ||
    (truth === 1 && /\bonly\b/.test(text))
  )
}

const files = readdirSync('models').filter((f) => f.endsWith('.json'))
const counts = { true: 0, honest: 0 }
const cases = files.flatMap((name) => [
  { name, others: false },
  { name, others: true },
])
for (const [i, { name, others }] of cases.entries())
  test(`${each} made questions about ${name}${others ? ' with other column names' : ''}: the number is true, or CapViz tells what it leaves out`, () => {
    const next = random(seed * 1000 + i)
    const pick = (list) => list[Math.floor(next() * list.length)]
    const m = open(name, others)
    const wrong = []
    let known = 0
    for (let k = 0; k < each; k++) {
      const q = make(m, pick)
      let said
      try {
        said = answer(q.question, m.atlas)
      } catch (error) {
        said = { text: `This stopped the program: ${error.message}` }
      }
      const { text, note } = said
      if (isTrue(q, text)) known++
      else if (!note)
        wrong.push(
          `${q.question}\n    CapViz: ${text.slice(0, 200)}\n    True: ${String(q.truth).slice(0, 120)}`,
        )
    }
    counts.true += known
    counts.honest += each - known - wrong.length
    if (process.env.QUESTIONS)
      console.log(`${name}: ${known} true, ${each - known - wrong.length} honest, ${wrong.length} silent`)
    assert.equal(
      wrong.length,
      0,
      `${wrong.length} answers are wrong, and do not say it:\n- ${wrong.slice(0, 40).join('\n- ')}`,
    )
    assert.ok(known >= each * 0.6, `Only ${known} of ${each} questions have an answer`)
  })

const [bank, grid, hospital] = ['retail-bank', 'electricity-grid', 'city-hospital'].map((n) =>
  open(n + '.json'),
)

test('a name that the question leaves out is not the part that the answer opens', () => {
  for (const [m, question, name] of [
    [bank, 'How many capabilities are not in Payments?', 'Payments'],
    [bank, 'What do we spend outside Technology and data?', 'Technology and data'],
    [bank, 'Average maturity without Technology and data', 'Technology and data'],
    // The word `outage` or `emergency` in a name is no question about a failure.
    [grid, 'How many capabilities are not in Outage response?', 'Outage response'],
    [hospital, 'How many capabilities outside Emergency care do we have?', 'Emergency care'],
  ]) {
    const id = m.parts.find((g) => g.name === name).id
    const { text, note } = answer(question, m.atlas)
    const out = m.leaves.filter((l) => !l.ids.has(id)).length
    assert.ok(note || text.includes(String(out)), `${question} ${text}`)
    for (const a of ask(question, m.atlas).answers) assert.notEqual(a.focus, id, question)
  }
})

test('the thing that stops is the one after "if", and not the word "risk"', () => {
  for (const [question, name] of [
    ['Biggest risk if Payments goes down', 'Payments'],
    ['Risk if Payment processing stops', 'Payment processing'],
    ['What is the risk if Payments fails?', 'Payments'],
  ]) {
    const { text } = answer(question, bank.atlas)
    assert.match(text, new RegExp(name), question)
    assert.doesNotMatch(text, /Risk and compliance (?:stops|stays)/, question)
  }
})

test('a picture that is only near to the question says which words it does not use', () => {
  const near = (question) => answer(question, bank.atlas).note
  assert.equal(near('How busy are we in March?'), 'March')
  assert.equal(near('Who owns the most?'), 'Who owns the most')
  assert.equal(near('Which systems carry important capabilities?'), 'important')
  assert.equal(near('What if Payment processing fails for 3 days?'), '3 days')
  // These ask what the picture tells, in other words.
  for (const question of [
    'Where are we weak?',
    'Where does the money go?',
    'What happens if Payment processing stops?',
    'What is our plan?',
    'Which gaps does nobody work on?',
    'What is the cheapest way to become better?',
  ])
    assert.equal(near(question), undefined, question)
  for (const { question } of suggest(bank.atlas)) assert.equal(near(question), undefined, question)
})

test('of two questions, CapViz answers the first one and names the other one', () => {
  const { fact, rest } = ask(
    'Which domain has the highest cost, and which capabilities does it have?',
    bank.atlas,
  )
  assert.match(fact.text, /^Technology and data has the highest yearly spend/)
  assert.equal(rest, 'which capabilities does it have?')
  // One question can have an `and` too, and `which the board discussed` chooses capabilities.
  for (const question of [
    'Which capabilities are weak and important?',
    'What do Payments and Lending cost?',
    'What do the weak capabilities cost and which the board discussed?',
  ])
    assert.equal(ask(question, bank.atlas).rest, undefined, question)
})

test('people who work in a part are not the owners of its capabilities', () => {
  const roots = [
    {
      id: 'a',
      name: 'Making',
      children: [
        { id: 'a1', name: 'Mixing', staff: 40 },
        { id: 'a2', name: 'Packing', staff: 25 },
      ],
    },
    { id: 'b', name: 'Selling', children: [{ id: 'b1', name: 'Offers', staff: 7 }] },
  ]
  const units = {
    label: 'Accountable',
    role: 'units',
    items: [
      { id: 'x', name: 'Ada Holm', capabilities: ['a1'] },
      { id: 'y', name: 'Ben Lund', capabilities: ['b1'] },
    ],
  }
  const staff = { label: 'Staff', role: 'people', unit: 'FTE', aggregate: 'sum' }
  const model = createAtlas({ roots, measures: { staff }, sets: { units } })
  for (const question of ['How many people work in Making?', 'How many employees are in Making?'])
    assert.match(ask(question, model).fact.text, /^Making has 65 FTE of staff/, question)
  assert.match(ask('Which capabilities have no accountable person?', model).fact.text, /\b1\b|one/i)
  // Without such a column, the number of owners is no answer.
  const none = ask('How many people work in Payments?', bank.atlas)
  assert.equal(none.fact, undefined)
  assert.match(none.lacks, /nothing about the number of people/)
})

test('one name is the answer to a question for one capability', () => {
  const weak = bank.leaves.filter((l) => l.maturity < 3 && l.ids.has('payments'))
  const top = weak.sort((a, b) => b.spend - a.spend)[0]
  for (const question of [
    'Which of the weak capabilities in Payments is the most expensive?',
    'What is the most expensive weak capability in Payments?',
    'Of the weak capabilities in Payments, which one costs the most?',
  ])
    assert.ok(answer(question, bank.atlas).text.startsWith(top.name + ' '), question)
})

test('the unit of a column says how large its numbers are, in each form that people write', () => {
  for (const [size, units] of [
    [
      1e3,
      [
        'kDKK',
        'TDKK',
        't.kr.',
        'tkr',
        'DKK k',
        'DKKk',
        'k€',
        "EUR '000",
        'DKK (000)',
        '1.000 kr.',
        '1,000 DKK',
      ],
    ],
    [1e6, ['EUR m', 'EURm', 'MEUR', 'Mkr', 'mio. kr.', 'million euro', 'million EUR per year']],
    [1e9, ['EUR bn', 'mia. kr.', 'Mrd EUR']],
    [1, ['EUR', 'kr', 'DKK', 'FTE', 'h', '%', 'points', '']],
  ])
    for (const unit of units) assert.equal(sizeOfUnit(unit), size, unit)
})

test('the maturity is the one of today, and a year or the word target asks for the other column', () => {
  const m = open('retail-bank.json', true)
  for (const [question, column] of [
    ['What is the average maturity?', 'maturity now'],
    ['What is the average maturity of the capabilities of Technology?', 'maturity now'],
    ['Which owner has the lowest maturity?', 'maturity now'],
    ['Which domain has the lowest maturity in 2028?', 'maturity 2028'],
    ['Which domain has the lowest target maturity?', 'maturity 2028'],
    ['What is the average target?', 'maturity 2028'],
  ]) {
    const { text } = answer(question, m.atlas)
    assert.ok(text.includes(column + ' '), `${question}\n  ${text}`)
  }
  const { text } = answer('Which domains cost more than 50 million?', m.atlas)
  assert.match(text, /^4 of the 8 domains have a cost 2026 above 50,000 kDKK: /)
})

test('two parts have a number each and one together, and a limit does not compare them', () => {
  for (const [question, text] of [
    [
      'How many capabilities are in Surgery and Maternity?',
      'Surgery has 4 capabilities, and Maternity has 3. Together they have 7',
    ],
    [
      'How many capabilities in Discharge and Maternity cost more than 9 million?',
      'Discharge has 0 capabilities with yearly budget above 9 million, and Maternity has 2. Together they have 2',
    ],
  ])
    assert.equal(answer(question, hospital.atlas).text, text)
  // A domain and a group of another domain are one list, and the full name of an owner is no domain.
  const said = (question) => ask(question, grid.atlas).where
  assert.equal(
    said('Which capabilities are not in Customer connections and Market services?'),
    'in!=Customer connections or Market services',
  )
  assert.equal(
    said('Which capabilities are in Customer connections and of Customers and market?'),
    'domain=Customer connections and units="Customers and market"',
  )
})
