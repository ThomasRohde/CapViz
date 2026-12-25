import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  atLevel,
  createAtlas,
  draw,
  groupCount,
  groupShare,
  modelCount,
  shareOf,
  shownCount,
} from '../dist/capviz.js'
import { insideCount, insideText, levelsOf } from '../dist/model/count.js'

const read = (name) =>
  JSON.parse(readFileSync(new URL('../models/' + name + '.json', import.meta.url), 'utf8'))
const bank = createAtlas(read('retail-bank'))
const large = createAtlas(read('universal-bank'))

test('a small model has capabilities, groups and domains', () => {
  assert.equal(modelCount(bank), '87 capabilities in 8 domains and 24 groups')
  assert.equal(shownCount(bank), '87 capabilities')
  assert.equal(shareOf(bank, 32), '32 of 87 capabilities')
  assert.equal(groupCount(bank), '24 groups')
  assert.equal(groupShare(bank, 5), '5 of 24 groups')
  assert.equal(atLevel(bank, 'The largest gap is 2.'), 'The largest gap is 2.')

  // At a higher level, the words name it. The model is still the same.
  const higher = bank.with({ level: 2 })
  assert.equal(shownCount(higher), '24 capabilities at level 2')
  assert.equal(shareOf(higher, 5), '5 of the 24 capabilities at level 2')
  assert.equal(groupCount(higher), '8 domains')
  assert.equal(atLevel(higher, 'The largest gap is 2.'), 'At level 2, the largest gap is 2.')
  assert.equal(atLevel(higher, 'HR has the largest gap.', true), 'At level 2, HR has the largest gap.')
  assert.equal(modelCount(higher), modelCount(bank))

  // An opened domain has groups, and its levels keep their numbers.
  const [first] = bank.domains
  const open = bank.with({ focus: first.id })
  assert.equal(modelCount(open), `${first.leaves.length} capabilities in ${first.children.length} groups`)
  assert.deepEqual(levelsOf(open), { first: 2, shown: 3, last: 3 })
  assert.equal(shownCount(open.with({ level: 1 })), first.children.length + ' capabilities at level 2')
})

test('a model with more than three levels has capabilities on each level', () => {
  assert.equal(modelCount(large), '3,073 capabilities on 5 levels, 2,230 at the lowest level')
  assert.equal(shownCount(large), '2,230 capabilities at the lowest level')
  const higher = large.with({ level: 2 })
  assert.equal(shareOf(higher, 36), '36 of the 90 capabilities at level 2')
  assert.equal(groupShare(higher, 5), '5 of 12 domains')
  assert.equal(groupCount(large.with({ level: 3 })), '90 groups at level 2')

  // An opened part has the level numbers and the words of its model.
  const open = large.with({ focus: '9' })
  assert.deepEqual(levelsOf(open), { first: 2, shown: 5, last: 5 })
  assert.match(modelCount(open), /^\d+ capabilities on 4 levels, \d+ at the lowest level$/)
  assert.match(shownCount(open.with({ level: 1 })), /^\d+ capabilities at level 2$/)

  // A tooltip counts all that is inside.
  const node = higher.find('9.4')
  assert.equal(insideCount(higher, node), large.size(node))
  assert.match(insideText(higher, node), /^\d+ capabilities, \d+ at the lowest level$/)
})

test('one level, two levels and one capability have correct words', () => {
  const node = (name, ...children) => ({ name, children: children.map((x) => (x.name ? x : { name: x })) })
  const one = createAtlas([node('Tax'), node('Audit')])
  assert.equal(modelCount(one), '2 capabilities')
  assert.equal(shownCount(one, 1), '1 capability')
  assert.equal(groupCount(one), '2 parts')
  const two = createAtlas([node('Finance', 'Tax', 'Audit'), node('Sales', 'Offers')])
  assert.equal(modelCount(two), '3 capabilities in 2 domains')
  // One domain has groups, and the other one has capabilities directly.
  const mixed = createAtlas([
    node('Finance', node('Books', 'Tax', 'Audit')),
    node('Sales', 'Offers', 'Prices'),
  ])
  assert.equal(modelCount(mixed), '4 capabilities in 2 domains and 1 group')
  assert.equal(groupCount(mixed), '2 domains and groups')
})

test('a part that is cut from a model keeps the numbers of its levels', () => {
  const part = createAtlas({ ...read('retail-bank'), levelsAbove: 2 }, { level: 2 })
  assert.equal(shownCount(part), '24 capabilities at level 4')
})

/** The views where the first sentence is about the capabilities in the picture. */
const counts = {
  arrivals: / capabilities at level 2 have a gap and no programme\./,
  balance: /^\d+ of the 90 capabilities at level 2 take \d+% of the money\./,
  circuit: / in \d+ of the 90 capabilities at level 2\./,
  eyes: /^\d+ capabilities at level 2 have a gap and no programme\./,
  fog: /, the values of \d+ of the 90 capabilities at level 2 are still good\.$/,
  iris: /^At level 2, the mean maturity is /,
  patchwork: / capabilit(y|ies) at level 2/,
  sealevel: /, \d+ of the 90 capabilities at level 2 stay above the water\.$/,
}
test('the first finding and the description of a view name the level that the picture shows', () => {
  const higher = large.with({ level: 2 })
  for (const [view, said] of Object.entries(counts)) {
    const scene = draw(higher, view, { width: 1200, height: 800 })
    assert.match(scene.findings[0].text, said, view)
    assert.match(scene.description, /at level 2/, view)
    const small = draw(bank, view, { width: 1200, height: 800 })
    assert.doesNotMatch(small.findings[0].text + small.description, /at level \d/, view)
  }
})
