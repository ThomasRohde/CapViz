import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { airline, json, names } from './samples.mjs'

const schema = JSON.parse(readFileSync(new URL('../schema/model-v1.json', import.meta.url), 'utf8'))
const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)

/** Check the part of JSON Schema that the file uses. An unknown word is an error in the test. */
function check(s, v, at = '$') {
  const errors = []
  const known = {
    $ref: (r) => errors.push(...check(schema.$defs[r.split('/').pop()], v, at)),
    type: (t) => [t].flat().includes(kind(v)) || errors.push(at + ' must be ' + t),
    enum: (list) => list.includes(v) || errors.push(at + ' is not in the list'),
    anyOf: (list) => {
      const tries = list.map((x) => check(x, v, at))
      if (!tries.some((t) => !t.length)) errors.push(...tries.flat())
    },
    required: (keys) => keys.forEach((k) => k in Object(v) || errors.push(at + ' has no ' + k)),
    properties: (p) => {
      if (kind(v) === 'object')
        for (const [k, x] of Object.entries(p)) if (k in v) errors.push(...check(x, v[k], at + '.' + k))
    },
    additionalProperties: (x) => {
      if (kind(v) === 'object')
        for (const [k, y] of Object.entries(v))
          if (!(k in (s.properties ?? {}))) errors.push(...check(x, y, at + '.' + k))
    },
    items: (x) =>
      kind(v) === 'array' && v.forEach((y, i) => errors.push(...check(x, y, at + '[' + i + ']'))),
    minItems: (n) => kind(v) !== 'array' || v.length >= n || errors.push(at + ' is too short'),
    maxItems: (n) => kind(v) !== 'array' || v.length <= n || errors.push(at + ' is too long'),
    minLength: (n) => kind(v) !== 'string' || v.length >= n || errors.push(at + ' is empty'),
    minimum: (n) => kind(v) !== 'number' || v >= n || errors.push(at + ' is too small'),
    pattern: (p) => kind(v) !== 'string' || new RegExp(p).test(v) || errors.push(at + ' has a bad form'),
  }
  for (const [k, x] of Object.entries(s)) {
    if (['$schema', '$id', '$defs', 'title', 'description'].includes(k)) continue
    assert.ok(known[k], 'The test does not know ' + k)
    known[k](x)
  }
  return errors
}

test('each sample model agrees with the schema', () => {
  for (const name of names) {
    const model = json(name)
    assert.equal(model.$schema ?? schema.$id, schema.$id)
    assert.deepEqual(check(schema, model), [], name)
  }
  assert.deepEqual(check(schema, airline()), [])
  assert.deepEqual(check(schema, [{ name: 'Only a name' }]), [])
})

test('the schema refuses a model without names, and keeps extra keys', () => {
  assert.ok(check(schema, { roots: [{ id: 'a' }] }).length)
  assert.ok(check(schema, { roots: [] }).length)
  assert.ok(check(schema, { roots: [{ name: 'A' }], links: [{ from: 'a' }] }).length)
  assert.deepEqual(
    check(schema, { roots: [{ name: 'A', colour: 'blue', nested: { any: 1 } }], mine: 1 }),
    [],
  )
})
