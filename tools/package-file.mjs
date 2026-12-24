// Makes the finished package of this version for site/packages, and writes its hash in the test.
// It uses a clean copy of the last commit, so nothing from your folder comes into the file.
// Never run it again for a version that is released: see "Make a release" in CONTRIBUTING.md.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const run = (command, args, cwd = '.') =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32' && command === 'npm',
  })
const { version } = JSON.parse(run('git', ['show', 'HEAD:package.json']))
if (run('git', ['tag', '--list', 'v' + version]).trim())
  throw new Error(`Version ${version} is released. Its package can never change`)

const copy = mkdtempSync(join(tmpdir(), 'capviz-'))
try {
  run('git', ['clone', '--quiet', process.cwd(), copy])
  run('npm', ['ci', '--silent'], copy)
  run('npm', ['pack', '--silent'], copy)
  const name = `capviz-${version}.tgz`
  copyFileSync(join(copy, name), 'site/packages/' + name)
  const hash =
    'sha512-' +
    createHash('sha512')
      .update(readFileSync('site/packages/' + name))
      .digest('base64')

  const test = 'tests/site/docs.mjs'
  const text = readFileSync(test, 'utf8')
  const entry = `  '${version}':\n    '${hash}',\n`
  const old = new RegExp(`  '${version.replaceAll('.', '\\.')}':\\n    '[^']+',\\n`)
  writeFileSync(
    test,
    old.test(text)
      ? text.replace(old, entry)
      : text.replace(/(const packages = \{\n[^}]*)\}/, `$1${entry}}`),
  )
  console.log(`site/packages/${name}\n${hash}`)
} finally {
  rmSync(copy, { recursive: true, force: true })
}
