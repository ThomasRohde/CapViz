// Check the frozen data and protocol separately from the pre-integration engine.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const dir = 'research/auto-study/'
const read = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
export const readJson = (path) => JSON.parse(read(path))
export const hashFile = (file) => sha(read(file))
const load = (name) => readJson(dir + name + '.json')
const sha = (text) => createHash('sha256').update(text).digest('hex')
for (const stage of ['rule', 'families', 'panel'])
  for (const [file, hash] of Object.entries(load(stage + '-lock').hashes))
    assert.equal(sha(read(file)), hash, file)
const originals = load('families')
export const models = new Map(
  read(dir + 'inputs.jsonl')
    .trimEnd()
    .split('\n')
    .map((line) => {
      const m = JSON.parse(line)
      assert.equal(sha(JSON.stringify(m)), originals.find((x) => x.id === m.id)?.model, m.id)
      return [m.id, m]
    }),
)
assert.equal(models.size, 72)
