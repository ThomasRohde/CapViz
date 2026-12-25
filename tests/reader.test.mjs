import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createAtlas, fromWorkbook, openFile, planOf } from '../dist/capviz.js'

const file = async (name) => new Uint8Array(await readFile(new URL('./files/' + name, import.meta.url)))
const truth = JSON.parse(await readFile(new URL('./files/bank-truth.json', import.meta.url), 'utf8'))
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.006, `${what ?? 'value'}: ${a}, expected ${b}`)

/** All capabilities of a model, with their level. */
const flat = (model) => {
  const out = []
  const visit = (n, depth, top) => {
    out.push({ ...n, depth, top })
    n.children?.forEach((c) => visit(c, depth + 1, top))
  }
  model.roots.forEach((r) => visit(r, 1, r.name))
  return out
}
const leaves = (model) => flat(model).filter((n) => !n.children?.length)
const keyOf = (model, role) => Object.keys(model.measures ?? {}).find((k) => model.measures[k].role === role)
const sum = (list, key) => list.reduce((a, n) => a + (n[key] ?? 0), 0)
const paths = (model) => {
  const out = []
  const visit = (n, above) => {
    out.push([...above, n.name].join(' / '))
    n.children?.forEach((c) => visit(c, [...above, n.name]))
  }
  model.roots.forEach((r) => visit(r, []))
  return out
}

/** A sheet as `readWorkbook` gives it. A number is a number of Excel, and a text with digits is a text. */
const sheet = (name, rows, more = {}) => {
  const texts = {}
  rows.forEach((r, y) =>
    r.forEach((v, x) => {
      if (typeof v === 'string' && /^\D?[\d]/.test(v)) (texts[y] ??= []).push(x)
    }),
  )
  return { name, rows: rows.map((r) => r.map((v) => (v == null ? '' : String(v)))), texts, ...more }
}
/** Read sheets, and give the model, the reading and the questions by id. */
const read = async (sheets, options = {}) => {
  let reading
  const list = Array.isArray(sheets) ? sheets : [sheets]
  const model = await fromWorkbook(list, { ...options, reading: (r) => (reading = r) })
  return { model, reading, asked: Object.fromEntries(reading.questions.map((q) => [q.id, q])) }
}
const asks = (reading) => reading.questions.filter((q) => q.weight === 'ask').map((q) => q.id)

const november = await openFile(await file('bank-november.xlsx'))
const december = await openFile(await file('bank-december.xlsx'))

test('the untidy workbook of a bank reads as it is: capabilities, levels, cost and owners', () => {
  for (const [name, { model }] of Object.entries({ november, december })) {
    const want = truth[name]
    const all = flat(model)
    assert.equal(all.length, want.capabilities)
    assert.equal(leaves(model).length, want.leaves)
    if (want.levels) assert.deepEqual([1, 2, 3, 4, 5].map((d) => all.filter((n) => n.depth === d).length), want.levels)
    near(sum(leaves(model), 'Run cost 2026'), want.cost, name)
    for (const [top, cost] of Object.entries(want.cost_by_l1 ?? {}))
      near(sum(leaves(model).filter((n) => n.top === top), 'Run cost 2026'), cost, top)
    assert.ok(all.every((n) => n.name === n.name.trim() && !/^total/i.test(n.name)))
    const owners = Object.values(model.sets).find((s) => s.role === 'units')
    assert.deepEqual(owners.items.map((i) => i.name).sort(), Object.keys(want.by_owner))
  }
})
