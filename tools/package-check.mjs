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
const allowed = pkg.files.every((f) => !f.path.startsWith('research/') && !f.path.startsWith('dist/web/'))
assert.ok(allowed)
for (const path of ['LICENSE', 'data/LICENSE-lab.txt', 'README.md']) {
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
const consumer = `import {layout, frames, type Model, type Options, type Layout} from 'capviz'
import {renderSvg} from 'capviz/render'
import {evaluate} from 'capviz/evaluation'
import {edit} from 'capviz/experiments'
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
node(
  folder,
  resolve('node_modules/typescript/bin/tsc'),
  '--strict',
  '--target',
  'ES2022',
  '--lib',
  'ES2022',
  '--module',
  'NodeNext',
  '--moduleResolution',
  'NodeNext',
  'main.ts',
)
node(folder, 'main.js')
node(folder, 'node_modules/capviz/examples/integrate.mjs')
node(folder, 'node_modules/capviz/examples/auto.mjs')
const sample = (name) => readFileSync(join(folder, '.tmp/example', name), 'utf8')
assert.equal(JSON.parse(sample('layout.json')).options.revision, 'flush')
assert.notEqual(sample('flush.svg'), sample('stable.svg'))
assert.match(sample('adaptive.svg'), /Dispatch/)
assert.equal(JSON.parse(sample('auto-16x9.json')).auto.selected, 'flush')
assert.equal(JSON.parse(sample('auto-1x1.json')).auto.selected, 'adaptive')
const edited = JSON.parse(
  node(
    folder,
    'node_modules/capviz/cli/capviz.mjs',
    'validate',
    '.tmp/example/model.json',
    '--layout',
    '.tmp/example/layout.json',
  ),
)
assert.ok(edited.ok)
const result = JSON.parse(
  node(folder, 'node_modules/capviz/cli/capviz.mjs', 'validate', '--fixture', 'matched-bank'),
)
assert.ok(result.ok)
const installed = JSON.parse(readFileSync(join(folder, 'node_modules/capviz/package.json')))
assert.equal(installed.dependencies, undefined)
assert.equal(installed.license, 'MIT')
console.log(
  'Verified offline ESM consumer, declarations and CLI from ' + archive + ' (' + pkg.size + ' bytes)',
)
