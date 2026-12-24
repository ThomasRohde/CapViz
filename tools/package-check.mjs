import { readFileSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const root = process.cwd()
const output = resolve('artifacts')
mkdirSync(output, { recursive: true })
mkdirSync('.tmp', { recursive: true })
const folder = mkdtempSync(resolve('.tmp/consumer-'))
const npm = process.env.npm_execpath
if (!npm) throw Error('Use npm run test:package')
function node(cwd, ...args) {
  return execFileSync(process.execPath, args, { cwd, encoding: 'utf8', windowsHide: true })
}
const [pkg] = JSON.parse(
  node(root, npm, 'pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', output),
)
const allowed = pkg.files.every((f) => !/^(research|app|site|dist\/(web|atlas))\//.test(f.path))
assert.ok(allowed)
for (const path of [
  'LICENSE',
  'data/LICENSE-lab.txt',
  'README.md',
  'fonts/LICENSE',
  'fonts/fonts.css',
  'schema/model-v1.json',
  'models/retail-bank.json',
  'dist/bin/capviz.mjs',
  'skills/capviz/SKILL.md',
  'skills/pick-capability-view/SKILL.md',
]) {
  assert.ok(
    pkg.files.some((f) => f.path === path),
    'Missing package file ' + path,
  )
}
const archive = join(output, pkg.filename)
writeFileSync(
  join(folder, 'package.json'),
  JSON.stringify({ name: 'capviz-consumer', version: '1.0.0', type: 'module', private: true }),
)
node(
  folder,
  npm,
  'install',
  '--offline',
  '--no-audit',
  '--ignore-scripts',
  '--no-fund',
  '--cache',
  resolve('.tmp/npm-cache'),
  archive,
)
const consumer = `import {layout, frames, type Model, type Options, type Layout} from '@trohde/capviz/engine'
import {renderSvg} from '@trohde/capviz/render'
import {evaluate} from '@trohde/capviz/evaluation'
import {edit} from '@trohde/capviz/experiments'
const model:Model={roots:[{id:'one',name:'First'}]}
const options:Options={frame:frames.A4}
const first:Layout=layout(model,options)
const automatic:Layout=layout(model,{...options,revision:'auto'})
if(automatic.auto?.selected!=='flush'||automatic.options.revision!=='auto')throw Error('Missing Auto decision')
const after=edit(model,[{type:'add',parentId:null,node:{id:'two',name:'Second'}}])
const next:Layout=layout(after,{...options,previous:first})
if(evaluate(after,next,first).violations.length||!renderSvg(next).includes('Second'))throw Error('Bad output')
`
writeFileSync(join(folder, 'main.ts'), consumer)
// The main entry has the engine, all views, and the types of the browser part.
const atlas = `import {createAtlas, defineCapView, draw, layout, mount, overview, toSvg, views} from '@trohde/capviz'
import type {CapabilityInput, Layout, ModelInput, Mounted, View} from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with {type: 'json'}
import schema from '@trohde/capviz/schema.json' with {type: 'json'}
interface Mine extends CapabilityInput {owner: string}
const roots: Mine[] = [{name: 'Sales', owner: 'Kim', cost: 4}, {name: 'IT', owner: 'Bo', cost: 2}]
const model: ModelInput = {roots}
const ready = overview(model).filter((s) => s.ready)
if (!ready.some((s) => s.view === 'territory')) throw Error('No territory')
const first: View = views[0]
if (!toSvg(draw(model, first, {frame: 'poster'})).includes('Sales')) throw Error('Bad output')
if (overview(createAtlas(bank)).some((s) => !s.ready)) throw Error('A view is not ready')
const old: Layout = layout({roots: [{id: 'a', name: 'A'}]})
if (!old.nodes.length || !schema.$id) throw Error('Bad output')
export const show = (el: HTMLElement): Mounted => mount(el, {model, view: 'iris'})
export const register = () => defineCapView()
`
writeFileSync(join(folder, 'atlas.ts'), atlas)
const compile = (file, ...lib) =>
  node(
    folder,
    resolve('node_modules/typescript/bin/tsc'),
    '--strict',
    '--target',
    'ES2022',
    '--lib',
    ['ES2022', ...lib].join(),
    '--module',
    'NodeNext',
    '--moduleResolution',
    'NodeNext',
    '--resolveJsonModule',
    file,
  )
compile('main.ts')
compile('atlas.ts', 'DOM', 'DOM.Iterable')
node(folder, 'main.js')
node(folder, 'atlas.js')
node(folder, 'node_modules/@trohde/capviz/examples/integrate.mjs')
node(folder, 'node_modules/@trohde/capviz/examples/auto.mjs')
// The command is one file. It also starts the old commands of the engine, which are beside it in the package.
const command = 'node_modules/@trohde/capviz/dist/bin/capviz.mjs'
assert.match(
  node(folder, command, 'views', 'node_modules/@trohde/capviz/models/airline.tsv'),
  /territory: Where does the money go\?/,
)
assert.ok(JSON.parse(node(folder, command, 'list')).length)
const sample = (name) => readFileSync(join(folder, '.tmp/example', name), 'utf8')
assert.equal(JSON.parse(sample('layout.json')).options.revision, 'flush')
assert.notEqual(sample('flush.svg'), sample('stable.svg'))
assert.match(sample('adaptive.svg'), /Dispatch/)
assert.equal(JSON.parse(sample('auto-16x9.json')).auto.selected, 'flush')
assert.equal(JSON.parse(sample('auto-1x1.json')).auto.selected, 'adaptive')
const edited = JSON.parse(
  node(
    folder,
    'node_modules/@trohde/capviz/cli/capviz.mjs',
    'validate',
    '.tmp/example/model.json',
    '--layout',
    '.tmp/example/layout.json',
  ),
)
assert.ok(edited.ok)
const result = JSON.parse(
  node(folder, 'node_modules/@trohde/capviz/cli/capviz.mjs', 'validate', '--fixture', 'matched-bank'),
)
assert.ok(result.ok)
const installed = JSON.parse(readFileSync(join(folder, 'node_modules/@trohde/capviz/package.json')))
assert.equal(installed.dependencies, undefined)
assert.equal(installed.license, 'MIT')
console.log(
  'Verified offline ESM consumer, declarations and CLI from ' + archive + ' (' + pkg.size + ' bytes)',
)
