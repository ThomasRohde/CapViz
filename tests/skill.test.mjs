import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { views } from '../dist/capviz.js'
import { files, name } from '../tools/skill.mjs'

const folder = `skills/${name}/`
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
const main = read(folder + 'SKILL.md')
const run = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [folder + 'scripts/shape.mjs', ...args], {
    encoding: 'utf8',
  })
  return { status, stdout, stderr }
}
const scratch = mkdtempSync(join(tmpdir(), 'capviz-test-'))
test.after(() => rmSync(scratch, { recursive: true, force: true }))
/** A file with rows, for one test. */
const sheet = (file, text) => {
  writeFileSync(join(scratch, file), text)
  return join(scratch, file)
}

test('the skill agrees with the library and the website', () => {
  for (const { path, text } of files()) assert.equal(read(path), text, `${path}: run node tools/skill.mjs`)
})

test('the notes have each view, and send a reader only to views that exist', () => {
  const ids = new Set(views.map((v) => v.id))
  const notes = files()
    .filter((f) => f.path.includes('/references/'))
    .map((f) => f.text)
    .join('\n')
  for (const id of ids) {
    assert.ok(notes.includes(`\n## \`${id}\`: `), id + ' has no notes')
    assert.ok(main.includes(`\n- \`${id}\` `), id + ' is not in SKILL.md')
  }
  for (const [, id] of notes.matchAll(/\*\*`(\w+)` is better\*\*/g)) assert.ok(ids.has(id), id)
})

test('an assistant can load the skill', () => {
  // The rules are from https://agentskills.io/specification
  for (const path of files().map((f) => f.path)) {
    if (basename(path) !== 'SKILL.md') continue
    const head = /^---\n([\s\S]*?)\n---\n/.exec(read(path))[1]
    const field = (key) => new RegExp(`^${key}: (.+)$`, 'm').exec(head)?.[1]
    assert.equal(field('name'), basename(join(path, '..')))
    for (const [key, most] of [
      ['description', 1024],
      ['compatibility', 500],
    ]) {
      assert.ok(field(key).length <= most, `${path}: the ${key} is too long`)
      // YAML reads a colon with a space as a new key. Some assistants refuse a tag.
      assert.doesNotMatch(field(key), /: |[<>]/, `${path}: ${key}`)
    }
  }
  assert.ok(main.split('\n').length < 500)
  for (const [, link] of main.matchAll(/\]\((?!https?:)([^)]+)\)/g))
    assert.ok(existsSync(folder + link), 'SKILL.md links to ' + link)
})

test('the program tells the shape of a sheet', () => {
  const { status, stdout } = run('models/airline.tsv')
  assert.equal(status, 0)
  assert.match(stdout, /^24 names in 5 domains and 2 levels\. 19 of them/m)
  assert.match(stdout, /^- Cost: number, 2\.1 to 52\.7, 260\.5 in total, read as `cost`$/m)
  assert.match(stdout, /^- Links: 16, 16 with a delay$/m)
  assert.match(
    stdout,
    /^- `territory` Where does the money go\? Uses Cost\.\n {2}- Says: Five capabilities/m,
  )
  // The sheet has a maturity and no lead over the market.
  assert.match(stdout, /^- `sealevel` .+\n.+\n {2}- Doubt: it shows Maturity, .+ about advantage\.$/m)
  assert.match(stdout, /^- With `programmes`: `loom`, `eyes`, `arrivals`, `table`$/m)
  assert.match(stdout, /^- With more in `journeys` \(.+\): `score`$/m)
})

test('the program tells when a view has data, but nothing to say', () => {
  const flat = sheet(
    'flat.csv',
    'Domain,Capability,Maturity,Cost,Owner,Needs\nShop,Buy,3,,Ann,\nShop,Sell,3,4,Ann,Buy\nWeb,Show,3,,Ann,Sell\n',
  )
  const { stdout } = run(flat)
  const doubt = (id) =>
    new RegExp(`^- \`${id}\` .+(?:\n {2}- Says: .+)?\n {2}- Doubt: (.+)$`, 'm').exec(stdout)?.[1]
  assert.match(doubt('spread'), /Maturity is the same for all/)
  assert.match(doubt('territory'), /Cost is known for 33% only/)
  assert.match(doubt('patchwork'), /has one item only/)
  assert.match(doubt('shockwave'), /2 of 2 links have no delay/)
  assert.match(run(sheet('list.csv', 'Thing\nA\nB\nC\nD\nE\nF\n')).stdout, /each name is a domain/)
})

test('the program makes a page to choose from, and explains a mistake', () => {
  const out = join(scratch, 'new/choice.html')
  const file = sheet('tags.csv', 'Domain,Capability,Cost\n<b>Shop</b>,Buy & sell,3\nWeb,Show,4\n')
  const { status, stdout } = run(file, '--try', 'territory,balance?left=1,iris', '--out', out)
  assert.equal(status, 0)
  assert.match(stdout, /## Iris \(`iris`\)\n\nIt needs more data:/)
  const page = read(out)
  assert.equal(page.match(/<article>/g).length, 2)
  assert.ok(page.includes('data:font/woff2;base64,'))
  assert.ok(!page.includes('<b>Shop'), 'A name is never HTML')
  // Two drawings in one page cannot share an id.
  const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)

  for (const [args, message] of [
    [['no-such-file.csv'], /There is no file/],
    [[file, '--try', 'pie'], /No view has the id pie/],
    [[file, '--try', 'territory?size=2'], /has no setting size\. It has: by-size/],
    [[file, '--library', scratch], /has no dist\/capviz\.js/],
  ]) {
    const { status, stderr } = run(...args)
    assert.equal(status, 1)
    assert.match(stderr, message)
  }
})
