import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { views } from '../dist/capviz.js'
import { commands } from '../dist/cli/commands.js'
import { parse } from '../dist/cli/args.js'
import { useHost } from '../dist/cli/kit.js'
import { files, names } from '../tools/skill.mjs'

const folder = 'skills/pick-capability-view/'
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
const main = read(folder + 'SKILL.md')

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
  assert.deepEqual(readdirSync('skills').sort(), names)
  for (const path of new Set([
    ...files().map((f) => f.path),
    ...names.map((n) => `skills/${n}/SKILL.md`),
  ])) {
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
  for (const name of names) {
    const text = read(`skills/${name}/SKILL.md`)
    assert.ok(text.split('\n').length < 500)
    for (const [, link] of text.matchAll(/\]\((?!https?:)([^)]+)\)/g))
      assert.ok(existsSync(`skills/${name}/${link}`), `${name}/SKILL.md links to ${link}`)
  }
})

test('each command in the skills and in the guides is correct', () => {
  useHost({ file: 'capviz.mjs' })
  // The words of a shell line, without its quotation marks.
  const words = (line) => [...line.matchAll(/(?:"[^"]*"|[^\s"])+/g)].map((m) => m[0].replaceAll('"', ''))
  let count = 0
  const check = (line, place) => {
    const [name, ...rest] = words(line)
    const command = commands.find((c) => c.name === name)
    assert.ok(command, `${place}: there is no command ${name} (${line})`)
    assert.doesNotThrow(() => parse(command, rest), `${place}: ${line}`)
    count++
  }
  const names = commands.map((c) => c.name).join('|')
  for (const path of [
    'README.md',
    'CHANGELOG.md',
    'docs/cli.md',
    'docs/recipes.md',
    'site/content/llms.md',
    'skills/capviz/SKILL.md',
    folder + 'SKILL.md',
  ]) {
    const text = read(path)
    for (const [, line] of text.matchAll(/^(?:- run: )?npx -y @trohde\/capviz@latest (.+)$/gm))
      check(line, path)
    for (const [, line] of text.matchAll(/`(?:npx -y @trohde\/capviz@latest|capviz) ([a-z]+ [^`]+)`/g))
      if (!/^(engine|drw)/.test(line)) check(line, path)
    // The table of the skill has the commands without the name of the program.
    if (path === 'skills/capviz/SKILL.md')
      for (const [, line] of text.matchAll(new RegExp(`\`((?:${names}) [^\`]+)\``, 'g'))) check(line, path)
  }
  assert.ok(count > 40, `${count} commands`)
  for (const c of commands) for (const [line] of c.examples) check(line, `help ${c.name}`)
})
