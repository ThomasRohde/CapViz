import test from 'node:test'
import assert from 'node:assert/strict'
import { airline, json, names } from './samples.mjs'
import { check, schema } from './schema.mjs'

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
