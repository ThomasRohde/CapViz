import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import test from 'node:test'
import { filterOf, find, hidden, marksOf, wordsToFilter } from '../dist/answers.js'
import { Atlas, draw, toPptxBytes, toSvg, views } from '../dist/capviz.js'
import { readZip } from '../dist/office/zip.js'
import { random } from './answer-check-changes.mjs'
import {
  filters,
  inside,
  models as phrased,
  open,
  others,
  rowsOf,
  searches,
} from './answer-filter-phrases.mjs'

// The expected capabilities are always computed again from the plain JSON.

const universal = JSON.parse(
  readFileSync(new URL('../models/universal-bank.json', import.meta.url), 'utf8'),
)
/** Importance and maturity in words, and capabilities without a value. */
const words = {
  id: 'words',
  name: 'Values in words',
  measures: {
    maturity: { label: 'Maturity', role: 'maturity', domain: [1, 5] },
    importance: { label: 'Strategic importance', type: 'category', role: 'importance' },
    health: { label: 'Health', type: 'category' },
    cost: { label: 'Cost', role: 'cost', unit: 'million euro', aggregate: 'sum' },
  },
  sets: {
    units: {
      label: 'Owners',
      role: 'units',
      items: [
        { id: 'o1', name: 'Berg, Anna', capabilities: ['w1', 'w2'] },
        { id: 'o2', name: 'Research and development', capabilities: ['w3'] },
      ],
    },
  },
  roots: [
    {
      id: 'w',
      name: 'Work',
      children: [
        { id: 'w1', name: 'One', maturity: 2, importance: 'High', health: 'Red', cost: 3 },
        { id: 'w2', name: 'Two', maturity: 1.5, importance: 'Very high', health: 'Amber', cost: 3 },
        { id: 'w3', name: 'Three', maturity: 4, importance: 'Low', health: 'Green', cost: 3 },
        { id: 'w4', name: 'Four', importance: 'High', health: 'Green' },
        { id: 'w5', name: 'Five', maturity: 2.5, importance: 'TBD', cost: 1 },
        { id: 'w6', name: 'Six', maturity: 2, importance: 'Medium', cost: 0 },
      ],
    },
  ],
}
const models = { ...phrased, universal, words }
const atlases = Object.fromEntries(Object.entries(models).map(([k, m]) => [k, new Atlas(m)]))
const rows = Object.fromEntries(Object.entries(models).map(([k, m]) => [k, rowsOf(m)]))

const sorted = (ids) => [...ids].sort()
const wanted = (model, fits) => sorted(rows[model].filter((r) => fits(r, rows[model])).map((r) => r.id))
const found = (model, filter) => sorted(find(filter, atlases[model]).ids)

test('words of a person give the capabilities that they mean', (t) => {
  assert.ok(filters.length >= 80)
  const wrong = []
  for (const [model, text, fits] of filters) {
    const filter = wordsToFilter(text, atlases[model])
    if (!filter) wrong.push(`${text}: no filter`)
    else if (String(found(model, filter)) !== String(wanted(model, fits)))
      wrong.push(`${text}: ${filter.text}`)
    // The text of the filter goes into a link or a command, and must find the same again.
    else if (filterOf(filter.text, atlases[model]).text !== filter.text)
      wrong.push(`${filter.text} changes`)
  }
  t.diagnostic(`${filters.length} phrases`)
  assert.deepEqual(wrong, [])
})

test('a question, one name, or a phrase with an unknown word gives no filter', (t) => {
  assert.ok(others.length >= 30)
  const wrong = [...others, ...searches, ...open].flatMap(([model, text]) => {
    const filter = wordsToFilter(text, atlases[model])
    return filter ? [`${text}: ${filter.text}`] : []
  })
  t.diagnostic(
    `${others.length} other phrases, ${searches.length} names, ${open.length} that are too difficult`,
  )
  assert.deepEqual(wrong, [])
})

const owner = (name) => (r) => r.in.units.includes(name)
const expressions = [
  ['bank', 'maturity<3', (r) => r.maturity < 3, 'maturity below 3'],
  ['bank', 'maturity<=2', (r) => r.maturity <= 2, 'maturity 2 or less'],
  ['bank', 'maturity=2', (r) => r.maturity === 2, 'maturity 2'],
  ['bank', 'maturity==2', (r) => r.maturity === 2, 'maturity 2'],
  ['bank', 'maturity=>3', (r) => r.maturity >= 3, 'maturity 3 or more'],
  ['bank', 'maturity<>3', (r) => r.maturity !== 3, 'maturity not 3'],
  ['bank', 'maturity≤2', (r) => r.maturity <= 2, 'maturity 2 or less'],
  ['bank', 'maturity=2 or 3', (r) => [2, 3].includes(r.maturity), 'maturity 2 or 3'],
  ['bank', 'maturity=2 or maturity=3', (r) => [2, 3].includes(r.maturity)],
  ['bank', 'Maturity < 3 AND Strategic importance >= 4', (r) => r.maturity < 3 && r.importance >= 4],
  ['bank', 'maturity<3 && importance>=4', (r) => r.maturity < 3 && r.importance >= 4],
  ['bank', 'yearly spend (million euro)>5', (r) => r.spend > 5, 'yearly spend above 5 million euro'],
  ['bank', 'cost>1.5 million euro', (r) => r.spend > 1.5],
  ['bank', 'spend=1,5', (r) => r.spend === 1.5],
  ['bank', 'gap>=2', (r) => r.target - r.maturity >= 2, 'gap 2 or more'],
  ['bank', 'target-maturity>1', (r) => r.target - r.maturity > 1],
  ['bank', 'name~PAYMENT', (r) => /payment/i.test(r.name), 'name contains PAYMENT'],
  ['bank', 'id=payment-processing', (r) => r.id === 'payment-processing'],
  ['bank', 'level=3', (r) => r.path.length === 3],
  ['bank', 'domain=Risk and compliance', (r) => inside(r, 'Risk and compliance'), 'in Risk and compliance'],
  [
    'bank',
    'domain=risk AND compliance and maturity<3',
    (r) => inside(r, 'Risk and compliance') && r.maturity < 3,
  ],
  ['bank', 'domain!=Risk and compliance', (r) => !inside(r, 'Risk and compliance')],
  ['bank', 'in=Payments or Lending', (r) => inside(r, 'Payments') || inside(r, 'Lending')],
  ['bank', 'parent=Payments', (r) => r.path.at(-2).name === 'Payments'],
  ['bank', 'units=Group risk, Group finance', (r) => owner('Group risk')(r) || owner('Group finance')(r)],
  ['bank', 'owner=group risk', owner('Group risk')],
  ['bank', 'units~group', (r) => r.in.units.some((u) => /group/i.test(u))],
  ['bank', 'programmes=', (r) => !r.in.programmes.length, 'no change programme'],
  ['bank', 'programmes=(none)', (r) => !r.in.programmes.length],
  ['bank', "programmes!=''", (r) => r.in.programmes.length > 0],
  ['bank', 'needs>3', (r) => phrased.bank.links.filter((l) => l.to === r.id).length > 3],
  ['bank', 'supplies=0', (r) => !phrased.bank.links.some((l) => l.from === r.id)],
  ['bank', 'assessed<2026', (r) => r.assessed < '2026', 'last assessment before 2026'],
  ['bank', 'assessed=2025', (r) => r.assessed.startsWith('2025'), 'last assessment in 2025'],
  [
    'bank',
    'assessed>2025-06',
    (r) => r.assessed.slice(0, 7) > '2025-06',
    'last assessment after June 2025',
  ],
  ['hospital', 'risk>=medium', (r) => r.risk !== 'Low', 'risk Medium or higher'],
  ['hospital', 'risk>=High', (r) => r.risk === 'High', 'risk High'],
  ['hospital', 'risk<High', (r) => r.risk !== 'High'],
  ['hospital', 'performance<50%', (r) => r.performance < 50, 'performance below 50%'],
  [
    'words',
    'importance>=High',
    (r) => ['w1', 'w2', 'w4'].includes(r.id),
    'strategic importance High or higher',
  ],
  ['words', 'importance<=Medium', (r) => ['w3', 'w6'].includes(r.id)],
  ['words', 'importance=TBD', (r) => r.id === 'w5'],
  ['words', 'health<Green', (r) => ['w1', 'w2'].includes(r.id)],
  ['words', 'owners=Berg, Anna', (r) => ['w1', 'w2'].includes(r.id), 'owner Berg, Anna'],
  ['words', 'owners=Berg, Anna or Research and development', (r) => ['w1', 'w2', 'w3'].includes(r.id)],
  ['words', 'owners=Research and development and maturity>3', (r) => r.id === 'w3'],
  ['words', 'maturity=', (r) => r.id === 'w4'],
  ['words', 'maturity!=2', (r) => !['w1', 'w6'].includes(r.id)],
]

test('an expression gives the capabilities that fit, and its own text gives the same', () => {
  for (const [model, text, fits, says] of expressions) {
    const filter = filterOf(text, atlases[model])
    assert.deepEqual(found(model, filter), wanted(model, fits), text)
    if (says) assert.equal(filter.says, says)
    assert.deepEqual(filterOf(filter.text, atlases[model]), filter, text)
  }
})

test('900 made filters in three models are the same as a filter of the plain JSON', () => {
  const next = random(11)
  const pick = (list) => list[Math.floor(next() * list.length)]
  const compare = {
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '=': (a, b) => a === b,
    '!=': (a, b) => a !== b,
  }
  for (const model of ['bank', 'hospital', 'universal']) {
    const input = models[model]
    // A score of a group belongs to each capability in it that has no own score.
    const all = rows[model].map((r) => Object.assign({}, ...r.path, r))
    const measures = Object.keys(input.measures).filter((m) => all.some((r) => typeof r[m] === 'number'))
    const part = () => {
      if (next() < 0.35) {
        const set = pick(Object.keys(input.sets))
        const name = pick(input.sets[set].items).name
        const not = next() < 0.3
        const quote = /,|\b(and|or)\b/.test(name) ? '"' : ''
        return {
          text: `${set}${not ? '!=' : '='}${quote}${name}${quote}`,
          fits: (r) => r.in[set].includes(name) !== not,
        }
      }
      const m = pick(measures)
      const sign = pick(Object.keys(compare))
      const value = pick(all.filter((r) => typeof r[m] === 'number'))[m]
      return {
        text: `${m}${sign}${value}`,
        fits: (r) => (typeof r[m] === 'number' ? compare[sign](r[m], value) : sign === '!='),
      }
    }
    for (let i = 0; i < 300; i++) {
      const parts = Array.from({ length: 1 + Math.floor(next() * 3) }, part)
      const text = parts.map((p) => p.text).join(' and ')
      assert.deepEqual(
        found(model, filterOf(text, atlases[model])),
        sorted(all.filter((r) => parts.every((p) => p.fits(r))).map((r) => r.id)),
        `${model}: ${text}`,
      )
    }
  }
})

test('the highest and the lowest ones, with a word about a tie', () => {
  const at = atlases.bank
  const spend = find(filterOf('spend=highest 10', at), at)
  const costs = rows.bank.map((r) => r.spend).sort((a, b) => b - a)
  const costOf = (id) => rows.bank.find((r) => r.id === id).spend
  assert.deepEqual(spend.ids.map(costOf), costs.slice(0, 10))
  // A rank looks at what the other conditions find.
  const own = find(filterOf('maturity=lowest 3 and units=Group risk', at), at)
  const lowest = rows.bank
    .filter(owner('Group risk'))
    .map((r) => r.maturity)
    .sort((a, b) => a - b)
  assert.equal(own.filter.says, 'organisation unit Group risk, and of these the 3 with the lowest maturity')
  assert.deepEqual(
    sorted(own.ids.map((id) => rows.bank.find((r) => r.id === id).maturity)),
    lowest.slice(0, 3),
  )
  // Three capabilities cost 3, and the list has two of them.
  const tie = find(filterOf('cost=highest 2', atlases.words), atlases.words)
  assert.equal(tie.ids.length, 2)
  assert.match(
    tie.proof.how,
    /One more has the same cost as the last one of these, 3 million euro, and is not in/,
  )
  assert.deepEqual(sorted(find(filterOf('cost=highest', atlases.words), atlases.words).ids), [
    'w1',
    'w2',
    'w3',
  ])
  assert.equal(find(filterOf('spend=highest 10%', at), at).ids.length, 9)
})

test('important and weak read an order of words, and an absent value is not low', () => {
  const at = atlases.words
  const both = find(wordsToFilter('weak and important', at), at)
  assert.equal(both.filter.text, 'maturity<3 and importance>=High')
  assert.deepEqual(sorted(both.ids), ['w1', 'w2'])
  // Four has no maturity and Five has the importance TBD. Each one fits the other condition.
  assert.equal(both.unknown, 2)
  assert.match(both.proof.how, /2 capabilities have no value for maturity or strategic importance/)
  assert.match(both.proof.how, /All of them fit the other conditions, so they can belong to the list too/)
  assert.deepEqual(found('words', wordsToFilter('the important ones', at)), ['w1', 'w2', 'w4'])
  assert.equal(wordsToFilter('very important', at).text, 'importance>=Very high')
})

test('the list shows the reason for each row, and the most urgent one first', () => {
  const at = atlases.people
  const list = find(wordsToFilter('Only the weak and important ones of Anna', at), at)
  assert.equal(list.of, 87)
  // Each tenth capability of this model has no owner.
  assert.equal(list.unknown, 8)
  assert.deepEqual(list.proof.columns.slice(0, 3), ['Maturity', 'Strategic importance', 'Owners'])
  const gaps = list.ids.map((id) => {
    const r = rows.people.find((x) => x.id === id)
    return r.target - r.maturity
  })
  assert.deepEqual(
    gaps,
    [...gaps].sort((a, b) => b - a),
  )
  assert.match(list.proof.how, /The list starts with the largest gap to the target/)
  for (const [i, row] of list.proof.rows.entries()) {
    const r = rows.people.find((x) => x.id === row.id)
    assert.equal(row.id, list.ids[i])
    assert.equal(row.name, r.name)
    assert.deepEqual(row.values.slice(0, 3), [r.maturity, r.importance, 'Anna Berg'])
    assert.equal(row.values[list.proof.columns.indexOf('Domain')], r.path[0].name)
  }
  // A picture of the groups does not change the answer.
  const groups = at.with({ level: 1 })
  assert.deepEqual(
    find(filterOf('maturity<3', groups), groups).ids,
    find(filterOf('maturity<3', at), at).ids,
  )
  assert.deepEqual(wordsToFilter('weak and important', groups), wordsToFilter('weak and important', at))
})

test('a wrong filter gives an error with help, and an absent name does not', () => {
  const errors = [
    ['bank', 'maturty<3', 'unknown-column', /no column maturty\. Did you mean Maturity\?/],
    [
      'bank',
      'maturity=High',
      'wrong-value',
      /Maturity has numbers, and "High" is not one\. It has: 1\.5 to 4/,
    ],
    ['bank', 'needs=Payment processing', 'wrong-value', /has numbers, and "Payment processing" is not one/],
    ['bank', 'maturity<abc', 'wrong-value', /needs a number or a date, and not "abc"/],
    ['bank', 'maturity<', 'wrong-value', /needs a number or a date after it/],
    ['bank', 'spend=highest abc', 'wrong-value', /"highest abc" is not one/],
    ['bank', 'assessed=soon', 'wrong-value', /has dates, and "soon" is not one/],
    ['bank', 'maturity', 'wrong-value', /needs a column, a sign and a value, such as "maturity<3"/],
    ['bank', '', 'wrong-value', /The signs are = != < <= > >= ~\.$/],
    ['bank', 'spend>5 or maturity<2', 'wrong-value', /The word "or" works for the values of one column/],
    ['bank', 'name>3', 'wrong-column', /Name has no numbers.*Use = or ~$/],
    ['hospital', 'risk>=4', 'wrong-column', /Risk has no numbers.*Use a word, such as risk>=High$/],
    ['hospital', 'risk>=Huge', 'wrong-value', /Risk has no value Huge\. Its order is Low, Medium, High\./],
    ['tricky', 'risk>=High', 'unknown-column', /no column risk/],
  ]
  for (const [model, text, code, message] of errors)
    assert.throws(
      () => filterOf(text, atlases[model]),
      (e) => e.name === 'ModelError' && e.code === code && message.test(e.message),
      text,
    )
  const helps = [
    ['units=Group risks', 'No capability has the organisation unit Group risks. Did you mean Group risk?'],
    ['domain=Payments', 'There is no domain Payments. It is a group, so use in=Payments.'],
    ['in=Paymnts', /^There is no group Paymnts\. Did you mean Payments/],
  ]
  for (const [text, help] of helps) {
    const none = find(filterOf(text, atlases.bank), atlases.bank)
    assert.deepEqual(none.ids, [])
    if (typeof help === 'string') assert.equal(none.help, help)
    else assert.match(none.help, help)
  }
})

test('a filter of the universal bank takes less than 50 ms', (t) => {
  const at = new Atlas(universal)
  const first = performance.now()
  find(wordsToFilter('weak and important', at), at)
  t.diagnostic(`the first one ${(performance.now() - first).toFixed(0)} ms`)
  const times = [
    'weak and important',
    'the 10 most expensive',
    'maturity below 2',
    'important, on Mobile bank',
  ]
    .flatMap((x) => [x, x, x])
    .map((text) => {
      const start = performance.now()
      find(wordsToFilter(text, at), at)
      return performance.now() - start
    })
    .sort((a, b) => a - b)
  t.diagnostic(`then ${times[6].toFixed(1)} ms, at most ${times.at(-1).toFixed(1)} ms`)
  assert.ok(times[6] < 50)
})

/** The capabilities that a picture has a shape or a name for. */
const shownIn = (scene) =>
  new Set([...toSvg(scene).matchAll(/data-cap="([^"]*)"/g)].map(([, id]) => id.replaceAll('&amp;', '&')))
const numbersOf = (marks) => {
  const out = []
  const visit = (m) => {
    if (m.tag === 'text') out.push(Number(m.children[0]))
    m.children.filter((c) => typeof c !== 'string').forEach(visit)
  }
  marks.forEach(visit)
  return out
}

test('marks in all views: each capability has a line or is counted as hidden', () => {
  for (const [model, text] of [
    ['bank', 'maturity<3 and importance>=4'],
    ['universal', 'spend=highest 12'],
  ]) {
    const at = atlases[model]
    const { ids } = find(filterOf(text, at), at)
    for (const view of views.values?.() ?? views) {
      const scene = draw(at, view.id, { width: 1440, height: 900 })
      const shown = shownIn(scene)
      for (const id of scene.places.keys()) shown.add(id)
      const paths = new Map(rows[model].map((r) => [r.id, r.path.map((p) => p.id)]))
      const open = new Set([...shown].flatMap((id) => (paths.get(id) ?? []).slice(0, -1)))
      // The nearest thing in the picture that stands for a capability. An open group does not stand for it.
      const holder = ids.map((id) => paths.get(id).findLast((p) => shown.has(p)))
      const absent = holder.filter((h, i) => h === undefined || (h !== ids[i] && open.has(h)))
      const name = `${model}, ${view.id}`
      assert.equal(hidden(ids, scene), absent.length, name)
      const marks = marksOf(ids, at)(scene)
      const there = holder.filter((h, i) => h !== undefined && (h === ids[i] || !open.has(h)))
      const lines = marks.filter((m) => m.tag !== 'g' && ['#D6006C', '#FF5CAD'].includes(m.attrs.stroke))
      assert.ok(lines.length >= new Set(there).size, name + ' has too few lines')
      assert.equal(marks.length === 0, there.length === 0, name)
      // A number tells how many capabilities are inside, so together they are not more than all.
      const inside = numbersOf(marks)
      const closed = there.filter((h) => !ids.includes(h))
      assert.ok(inside.reduce((a, b) => a + b, 0) <= closed.length, name)
      assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(marks) ?? ''), name)
      for (const { tag, attrs } of lines)
        if (tag === 'rect') {
          assert.ok(attrs.x > -8 && attrs.x + attrs.width < scene.width + 8, name)
          assert.ok(attrs.y > -8 && attrs.y + attrs.height < scene.height + 8, name)
        }
    }
  }
})

test('a mark is on the place of its capability, and nothing has a mark when nothing fits', () => {
  const at = atlases.bank
  const scene = draw(at, 'map', { width: 1440, height: 900 })
  for (const id of ['payment-processing', 'value-proposition']) {
    const line = marksOf([id], at)(scene).at(-1)
    const [p, a] = [scene.places.get(id), line.attrs]
    assert.ok(a.x <= p.x + 2 && a.y <= p.y + 2)
    assert.ok(a.x + a.width >= p.x + p.width - 2 && a.y + a.height >= p.y + p.height - 2)
    assert.ok(a.width < p.width + 12 && a.height < p.height + 12)
  }
  assert.deepEqual(marksOf([], at)(scene), [])
  assert.equal(hidden([], scene), 0)
  assert.equal(hidden(['no-such-capability'], scene), 1)
  // A crate of the orchard is not a second fruit. Each line is on the number of the crate.
  const orchard = draw(at, 'orchard', { width: 1440, height: 900 })
  assert.ok(marksOf(['experience-strategy'], at)(orchard).every((m) => m.tag === 'circle'))
})

test('the marks are in the picture, and they stay shapes in PowerPoint', async () => {
  const at = atlases.bank
  const { ids } = find(filterOf('maturity<3 and importance>=4', at), at)
  const plain = draw(at, 'map', { width: 1280, height: 720 })
  const marked = draw(at, 'map', { width: 1280, height: 720, over: marksOf(ids, at) })
  const count = (text) => text.split(/#?D6006C/i).length - 1
  assert.equal(count(toSvg(plain)), 0)
  assert.equal(count(toSvg(marked)), ids.length)
  const slide = new TextDecoder().decode(
    await readZip(await toPptxBytes(marked, { picture: 'shapes' }))
      .get('ppt/slides/slide1.xml')
      .read(),
  )
  assert.equal(count(slide), ids.length)
})

test('a number that the file writes as a word has this word in the filter and in the list', () => {
  const words = ['Low', 'Medium', 'High', 'Very high']
  const roots = Array.from({ length: 24 }, (_, i) => ({
    id: `c${i}`,
    name: `Capability ${i}`,
    maturity: 1 + (i % 5),
    importance: 1 + (i % 4),
  }))
  const measures = {
    importance: {
      label: 'Importance',
      domain: [1, 4],
      categories: Object.fromEntries(words.map((w, i) => [i + 1, w])),
    },
  }
  const own = new Atlas({ measures, roots })
  const count = (fits) => roots.filter((r) => fits(r)).length
  for (const [text, says, fits] of [
    ['the important ones', 'importance High or Very high', (v) => v.importance >= 3],
    ['very important capabilities', 'importance Very high', (v) => v.importance === 4],
    ['capabilities with low importance', 'importance Low', (v) => v.importance === 1],
    ['medium importance', 'importance Medium', (v) => v.importance === 2],
    ['importance High or higher', 'importance High or Very high', (v) => v.importance >= 3],
  ]) {
    const filter = wordsToFilter(text, own)
    assert.equal(filter?.says, says, text)
    const { ids, proof } = find(filterOf(filter.text, own), own)
    assert.equal(ids.length, count(fits), text)
    const at = proof.columns.indexOf('Importance')
    assert.ok(
      proof.rows.every((r) => words.includes(r.values[at])),
      text,
    )
  }
  // The words of the file work in a filter too, and give the same text as the numbers.
  assert.equal(filterOf('importance>=High', own).text, filterOf('importance>=3', own).text)
  assert.equal(filterOf('importance=High or Medium', own).says, 'importance High or Medium')
  assert.equal(filterOf('importance!=Low', own).says, 'importance not Low')
  // A word can be gone next month, so it is no error. The words of the column are the help.
  const gone = find(filterOf('importance=Enormous', own), own)
  assert.equal(gone.ids.length, 0)
  assert.match(gone.help, /Enormous/)
})

test('a question about the capabilities of somebody keeps all its words', () => {
  const file = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
  const bank = new Atlas(file)
  const last = (list) => list.flatMap((n) => (n.children ? last(n.children) : [n]))
  const all = last(file.roots)
  const own = new Set(file.sets.units.items.find((u) => u.name === 'Group operations').capabilities)
  const home = new Set(file.sets.products.items.find((p) => p.name === 'Home loan').capabilities)
  const weak = (n) => n.maturity < 3
  for (const [question, fits] of [
    ['Which weak capabilities does Group operations own?', (n) => weak(n) && own.has(n.id)],
    ['How many weak capabilities does Group operations have?', (n) => weak(n) && own.has(n.id)],
    [
      'Which weak and important capabilities does Group operations own?',
      (n) => weak(n) && n.importance >= 4 && own.has(n.id),
    ],
    ['Which weak capabilities does Home loan need?', (n) => weak(n) && home.has(n.id)],
    ['Which weak capabilities do we have?', weak],
    ['How many weak capabilities are there?', weak],
    ['What does Group operations own?', (n) => own.has(n.id)],
  ]) {
    const filter = wordsToFilter(question, bank)
    assert.ok(filter, question)
    assert.deepEqual(sorted(find(filter, bank).ids), sorted(all.filter(fits).map((n) => n.id)), question)
  }
  // These want a picture or one number.
  for (const question of [
    'What does Home loan need?',
    'What do we have?',
    'Which capabilities do we have?',
  ])
    assert.equal(wordsToFilter(question, bank), undefined, question)
  // A list of high values starts with the highest one. The weak ones start with the largest gap.
  const how = (words) => find(wordsToFilter(words, bank), bank).proof.how
  assert.match(how('maturity above 3'), /starts with the highest maturity/)
  assert.match(how('weak capabilities'), /starts with the largest gap/)
})

test('the words of CMMI have the order of CMMI, and other words for maturity keep theirs', () => {
  const orderOf = (words, text) => {
    const atlas = new Atlas({
      measures: { maturity: { label: 'Maturity', type: 'category', role: 'maturity' } },
      roots: words.map((w) => ({ name: 'Work ' + w, maturity: w })),
    })
    return find(filterOf(text, atlas), atlas).ids.map((id) => atlas.full.find(id).name.slice(5))
  }
  const cmmi = ['Incomplete', 'Initial', 'Managed', 'Defined', 'Quantitatively managed', 'Optimizing']
  assert.deepEqual(orderOf(cmmi, 'maturity<Defined').sort(), ['Incomplete', 'Initial', 'Managed'])
  assert.equal(orderOf(cmmi, 'maturity>=Managed').length, 4)
  const other = ['Initial', 'Repeatable', 'Defined', 'Managed', 'Optimized']
  assert.deepEqual(orderOf(other, 'maturity>Defined').sort(), ['Managed', 'Optimized'])
  // The numbers tell which of the two scales it is, also when some words have no capability.
  const numbered = ['1 - Initial', '2 - Managed', '3 - Defined']
  assert.deepEqual(orderOf(numbered, 'maturity<"3 - Defined"').sort(), ['1 - Initial', '2 - Managed'])
  assert.deepEqual(orderOf(numbered, 'maturity>="2 - Managed"').sort(), ['2 - Managed', '3 - Defined'])
  assert.deepEqual(orderOf(['1 - High', '2 - Medium', '3 - Low'], 'maturity<Medium'), ['3 - Low'])
  // Numbers as text have a low and a high end too.
  const text = new Atlas({
    measures: { maturity: { label: 'Maturity', type: 'category', role: 'maturity' } },
    roots: ['1', '2', '3', '4', '5'].map((maturity) => ({ name: 'Work ' + maturity, maturity })),
  })
  const names = (question) => {
    const { ids } = find(wordsToFilter(question, text), text)
    return ids.map((id) => text.find(id).name).sort()
  }
  assert.deepEqual(names('Show me the weak capabilities'), ['Work 1', 'Work 2'])
  assert.deepEqual(names('the strong capabilities'), ['Work 4', 'Work 5'])
})
