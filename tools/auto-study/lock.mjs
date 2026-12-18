import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

export const dir = 'research/auto-study/'
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const digest = (text) => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex')
export const hashFile = (file) => digest(readFileSync(file, 'utf8'))
export const save = (path, data) => {
  if (existsSync(path)) assert.deepEqual(readJson(path), data, path)
  else writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
}
export function lock(stage, inputs) {
  const file = dir + stage + '-lock.json'
  const hashes = Object.fromEntries(inputs.map((path) => [path, hashFile(path)]))
  if (!existsSync(file)) {
    assert.ok(process.argv.includes('--lock'), 'Missing ' + file)
    save(file, { recordedAt: new Date().toISOString(), hashes })
  }
  assert.deepEqual(readJson(file).hashes, hashes, 'Changed inputs for ' + stage)
  console.log(stage, readJson(file).recordedAt, hashFile(file))
}

const published = 'research/results/flush-default-freeze.json'
for (const [path, hash] of Object.entries(readJson(published).hashes))
  assert.equal(hashFile(path), hash, path)
const code = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const original = code('tools/auto-geometry.mjs')
const shared = original.slice(original.indexOf('const area ='), original.indexOf('const policies ='))
assert.ok(code('tools/auto-study/rule.mjs').includes(shared))
lock('rule', [
  dir + 'PROTOCOL.md',
  'tools/auto-study/rule.mjs',
  'tools/auto-geometry.mjs',
  published,
  'tools/auto-study/lock.mjs',
])
