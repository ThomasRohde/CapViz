import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// `node tools/program.mjs` makes a program for this kind of computer from dist/bin/capviz.mjs: dist/program/capviz,
// or capviz.exe on Windows. Node.js is inside it, so a person installs nothing. It needs Node.js 26 or newer, and
// this Node.js goes into the program. With the path of a node.exe of the same version, it makes the program for
// Windows on any computer: `node tools/program.mjs path/to/node.exe`.
// https://nodejs.org/api/single-executable-applications.html

/**
 * node.exe has a signature of the OpenJS Foundation. The program is not the same file, so its signature would be
 * wrong, and Windows trusts a wrong signature less than none. The signature is the last part of the file.
 */
export function withoutSignature(exe) {
  const data = Uint8Array.from(exe)
  const view = new DataView(data.buffer)
  const head = view.getUint32(0x3c, true) + 24
  // The list of tables starts at a different place in a program for 32 bits. Table 4 is the signature.
  const entry = head + (view.getUint16(head, true) === 0x20b ? 112 : 96) + 4 * 8
  const [start, size] = [view.getUint32(entry, true), view.getUint32(entry + 4, true)]
  if (!size) return data
  if (start + size !== data.length) throw new Error('The signature is not the last part of the file')
  view.setUint32(entry, 0, true)
  view.setUint32(entry + 4, 0, true)
  return data.slice(0, start)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const node = process.argv[2] ?? process.execPath
  const windows = node.endsWith('.exe')
  const folder = resolve('dist/program')
  const output = join(folder, windows ? 'capviz.exe' : 'capviz')
  const base = join(folder, 'node-copy' + (windows ? '.exe' : ''))
  const config = join(folder, 'config.json')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  if (windows) writeFileSync(base, withoutSignature(readFileSync(node)))
  else copyFileSync(node, base)
  writeFileSync(
    config,
    JSON.stringify({
      main: resolve('dist/bin/capviz.mjs'),
      mainFormat: 'module',
      executable: base,
      output,
      disableExperimentalSEAWarning: true,
      // The options of Node.js in the environment of a person must not change the program.
      execArgvExtension: 'none',
    }),
  )
  const run = (file, ...args) => {
    const { status, error } = spawnSync(file, args, { stdio: ['ignore', 'ignore', 'inherit'] })
    if (error || status) throw error ?? new Error(`${file} ${args.join(' ')} stopped with ${status}`)
  }
  run(process.execPath, '--build-sea', config)
  // A Mac with Apple silicon starts only signed programs. This signature has no name in it.
  if (process.platform === 'darwin') run('codesign', '--force', '--sign', '-', output)
  rmSync(base)
  rmSync(config)
  // The licence of Node.js must go with the program. It is beside node.exe, or one folder above bin/node.
  const places = [dirname(node), resolve(dirname(node), '..'), resolve(dirname(process.execPath), '..')]
  const licence = places.map((place) => join(place, 'LICENSE')).find((file) => existsSync(file))
  if (!licence) throw new Error('The licence of Node.js is not beside it')
  copyFileSync(licence, join(folder, 'LICENSE-Node.txt'))
  copyFileSync('LICENSE', join(folder, 'LICENSE.txt'))
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const start = windows ? '.\\capviz.exe' : './capviz'
  writeFileSync(
    join(folder, 'README.txt'),
    `CapViz ${version}. It needs no other program and no network, and it sends no data.

Use it in a terminal. Open a terminal in this folder, and type:

  ${start}
  ${start} draw sample:retail-bank --view territory --out bank.html

The guide: https://thomasrohde.github.io/CapViz/docs/cli/#a-program-without-node
`.replaceAll('\n', windows ? '\r\n' : '\n'),
  )
  console.log(`${output}: ${Math.round(readFileSync(output).length / 1e6)} MB, Node.js ${process.version}`)
}
