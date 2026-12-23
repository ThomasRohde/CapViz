import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createAtlas, overview, views } from '../dist/capviz.js'
import { check, schema } from './schema.mjs'

const folder = new URL('../models/', import.meta.url)
const files = readdirSync(folder).filter((f) => f.endsWith('.json'))
const models = files.map((f) => [f.slice(0, -5), JSON.parse(readFileSync(new URL(f, folder), 'utf8'))])

const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children ?? [])])
/** A model with names only has no ids. All other models give one to each capability. */
const named = (model) => flat(model.roots).every((n) => !n.id)

test('the folder has the sample models', () => {
  for (const id of [
    'retail-bank',
    'city-hospital',
    'small-city',
    'insurer',
    'online-retailer',
    'manufacturer',
    'telecom-operator',
    'electricity-grid',
    'university',
  ])
    assert.ok(files.includes(id + '.json'), id)
})

for (const [id, model] of models) {
  const nodes = flat(model.roots)

  test(id + ': the file agrees with the schema', () => {
    assert.deepEqual(check(schema, model), [])
  })

  test(id + ': the ids and the names are clear', () => {
    assert.equal(model.id ?? id, id)
    if (!named(model)) assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length, 'unique ids')
    const names = nodes.map((n) => n.name.toLowerCase())
    // A sheet finds a capability by its name, so no two capabilities can share one.
    assert.deepEqual(
      names.filter((n, i) => names.indexOf(n) !== i),
      [],
      'unique names',
    )
    for (const n of nodes) {
      assert.equal(n.name, n.name.trim())
      if (n.description !== undefined) assert.match(n.description, /^[A-Z].*\.$/s, n.name)
    }
  })

  test(id + ': the library reads the model without a fault', () => {
    const atlas = createAtlas(model)
    assert.deepEqual(
      atlas.issues.filter((i) => i.code !== 'missing-id'),
      [],
    )
    const known = new Set(nodes.map((n) => n.id))
    for (const { from, to, delay } of model.links ?? []) {
      assert.ok(known.has(from) && known.has(to), from + ' to ' + to)
      assert.notEqual(from, to)
      assert.ok(delay >= 0, from + ' to ' + to + ' has a delay')
    }
    for (const [key, set] of Object.entries(model.sets ?? {}))
      for (const item of set.items) {
        assert.ok(item.capabilities.length, key + ' / ' + item.name)
        for (const c of item.capabilities)
          assert.ok(known.has(c.capability ?? c), item.name + ': ' + (c.capability ?? c))
        if (set.layers) assert.ok(set.layers.includes(item.layer), item.name)
      }
  })

  test(id + ': the numbers in the text agree with the tree', () => {
    const { domains, groups, leaves } = createAtlas(model)
    const real = { domains, groups: groups.filter((g) => !g.implicit), capabilities: leaves }
    for (const [, n, kind] of (model.description ?? '').matchAll(/(\d+) (domains|groups|capabilities)/g))
      assert.equal(Number(n), real[kind].length, kind)
  })

  test(id + ': each value is inside its scale', () => {
    for (const [key, { domain }] of Object.entries(model.measures ?? {}))
      for (const n of nodes) {
        const values = [n[key] ?? []].flat().filter((v) => typeof v === 'number')
        if (domain)
          for (const v of values) assert.ok(v >= domain[0] && v <= domain[1], n.id + ' ' + key + ' ' + v)
      }
  })

  test(id + ': the text says that the values are invented, and names no real product', () => {
    assert.match(model.source, /invented/i)
    // Common names in the systems of a company. A sample must not say anything about one of them.
    const real =
      /\b(SAP|Oracle|Salesforce|Microsoft|Azure|AWS|Amazon|Google|IBM|Workday|ServiceNow|Siemens|Guidewire|Duck Creek|Temenos|Epic|Cerner|Shopify|Adobe|Snowflake|Databricks|Netcracker|Amdocs|Ericsson|Nokia|Huawei|Moodle|Zendesk|Klarna|PayPal|Stripe|LeanIX|Ardoq|BIAN|ACORD|APQC|eTOM|SCOR|BIZBOK)\b/i
    assert.equal(JSON.stringify(model).match(real)?.[0], undefined)
  })
}

/** The large samples of one industry. Each has a page below /templates/, and all kinds of data. */
const industries = [
  'retail-bank',
  'insurer',
  'online-retailer',
  'manufacturer',
  'telecom-operator',
  'electricity-grid',
  'university',
]
for (const id of industries) {
  const atlas = createAtlas(models.find(([name]) => name === id)[1])
  const roles = [
    'maturity',
    'target',
    'importance',
    'cost',
    'advantage',
    'assessed',
    'automation',
    'visibility',
    'tolerance',
    'restart',
  ]
  const measures = roles.map((role) => [...atlas.measures.values()].find((m) => m.role === role))

  test(id + ': each capability has values, an owner and a system, and almost all have a link', () => {
    const sets = [...atlas.sets.values()].filter((s) => ['units', 'systems'].includes(s.role))
    const linked = new Set(atlas.links.flatMap((l) => [l.from, l.to]))
    for (const leaf of atlas.leaves) {
      for (const [i, m] of measures.entries())
        assert.notEqual(m && atlas.value(m, leaf), undefined, leaf.name + ' ' + roles[i])
      for (const s of sets)
        assert.ok(
          s.items.some((i) => i.nodes.includes(leaf)),
          leaf.name + ' ' + s.role,
        )
    }
    const alone = atlas.leaves.filter((l) => !linked.has(l))
    assert.ok(
      alone.length <= Math.max(3, atlas.leaves.length * 0.02),
      'no link: ' + alone.map((l) => l.name),
    )
  })

  // A person sets these times. In a real organisation, a few capabilities are not ready for a failure.
  test(id + ': most capabilities can start again in time', () => {
    const [tolerance, restart] = [measures[8], measures[9]]
    const late = atlas.leaves.filter((l) => atlas.value(restart, l) > atlas.value(tolerance, l))
    assert.ok(late.length <= atlas.leaves.length / 10, late.map((l) => l.name).join(', '))
    for (const l of atlas.leaves) assert.ok(atlas.value(restart, l) > 0, l.name)
  })
}

// A model with an earlier version has all kinds of data, so each view must open.
for (const [id, model] of models.filter(([, m]) => m.baseline)) {
  test(id + ': all views open', () => {
    const list = overview(createAtlas(model))
    assert.equal(list.length, views.length)
    assert.deepEqual(
      list.filter((v) => !v.ready).map((v) => v.view),
      [],
    )
  })
}
test('each industry has an earlier version', () => {
  for (const [id, model] of models) if (industries.includes(id)) assert.ok(model.baseline, id)
})
