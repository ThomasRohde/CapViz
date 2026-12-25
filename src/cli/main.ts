import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { ModelError } from '../base.js'
import { parse } from './args.js'
import { commands } from './commands.js'
import { Fail, alone, exits, host, listed, near, run, useHost } from './kit.js'
import type { Host, Result } from './kit.js'
import { first, help } from './learn.js'

/** Words that people and assistants try, and the command that does it here. */
const guesses: Readonly<Record<string, readonly string[]>> = {
  draw: [
    'chart',
    'plot',
    'diagram',
    'picture',
    'image',
    'svg',
    'png',
    'page',
    'html',
    'visualize',
    'visualise',
    'map',
    'view',
    'generate',
    'create',
  ],
  deck: ['slides', 'slide', 'pptx', 'powerpoint', 'presentation', 'board', 'report'],
  answer: ['ask', 'question', 'headline', 'tell'],
  convert: ['export', 'import', 'json', 'excel', 'csv', 'save', 'write'],
  inspect: [
    'check',
    'lint',
    'verify',
    'info',
    'describe',
    'read',
    'open',
    'load',
    'summary',
    'shape',
    'stats',
    'columns',
  ],
  query: ['table', 'rows', 'select', 'filter', 'sort', 'where', 'top', 'sum', 'group'],
  find: ['search', 'grep', 'lookup'],
  show: ['get', 'capability', 'details'],
  compare: ['diff', 'changes', 'delta'],
  simulate: ['fail', 'failure', 'outage', 'impact', 'stop'],
  views: ['questions', 'overview', 'recommend', 'suggest', 'choose', 'pick'],
  tree: ['ls', 'outline', 'names'],
  sample: ['samples', 'example', 'examples', 'init', 'new', 'template', 'templates', 'demo'],
  help: ['docs', 'guide', 'man', 'schema', 'topics'],
  skill: ['skills', 'install'],
}

/** The commands of the layout engine. They had these names before the others came, so they keep them. */
const engine: Readonly<Record<string, string>> = {
  list: 'To see the views, use: capviz views',
  layout: '',
  render: 'To draw a view, use: capviz draw FILE --view ID --out FILE',
  validate: 'To check a model, use: capviz inspect FILE --strict',
  benchmark: '',
}
function runEngine(words: readonly string[]): number {
  const program = resolve(dirname(host().file), '../../cli/capviz.mjs')
  if (alone() || !existsSync(program))
    throw new Fail(
      'no-engine',
      `${words[0] ?? 'engine'} is a command of the layout engine, which is only in the npm package. ${engine[words[0]] ?? ''}`.trim(),
      [run('help')],
    )
  const { status, error } = spawnSync(process.execPath, [program, ...words], { stdio: 'inherit' })
  if (error) throw error
  if (engine[words[0]])
    process.stderr.write(`${words[0]} is a command of the layout engine. ${engine[words[0]]}\n`)
  return status ?? exits.fault
}

function print(result: Result, json: boolean) {
  const { text, data, next = [] } = result
  const said = json
    ? JSON.stringify(next.length ? { ...data, next } : data)
    : [text, ...(next.length ? ['', 'Next', ...next.map((n) => '  ' + n)] : [])].join('\n')
  process.stdout.write(said + '\n')
}

function failed(error: unknown, json: boolean): number {
  const known = error instanceof Fail
  const { message, code } = error as { message: string; code?: unknown }
  // An error of the library is about the data. All others are a fault in this program.
  const fault = !known && !(error instanceof ModelError)
  const next = known ? error.next : fault ? [] : [run('help', 'errors')]
  const name = fault ? 'fault' : String(code)
  process.stderr.write(
    (json
      ? JSON.stringify({ error: { code: name, message, next } })
      : [
          `Error (${name}): ${message}`,
          ...(fault
            ? [
                'This is a fault in CapViz. Tell it, without your data: https://github.com/ThomasRohde/CapViz/issues',
              ]
            : []),
          ...(next.length ? ['Next', ...next.map((n) => '  ' + n)] : []),
        ].join('\n')) + '\n',
  )
  if (fault && process.env.CAPVIZ_DEBUG) process.stderr.write(String((error as Error).stack) + '\n')
  return known ? error.exit : fault ? exits.fault : exits.data
}

async function work(words: readonly string[]): Promise<number> {
  const [name, ...rest] = words
  if (name === '--version' || name === '-v' || name === 'version') {
    process.stdout.write(host().version + '\n')
    return exits.done
  }
  if (name === undefined || name.startsWith('-')) {
    const other = words.find((w) => !['--help', '-h', '--json'].includes(w))
    if (other) throw new Fail('no-command', `Write a command before ${other}`, [run('help')])
    print(first(commands), words.includes('--json'))
    return exits.done
  }
  if (name === 'engine') return runEngine(rest)
  if (Object.hasOwn(engine, name) && !rest.includes('--help')) return runEngine(words)
  const command = commands.find((c) => c.name === name)
  if (!command) {
    const [meant] = Object.entries(guesses).find(([, list]) => list.includes(name.toLowerCase())) ?? []
    const close = meant
      ? [meant]
      : near(
          name,
          commands.map((c) => c.name),
        )
    // A file without a command: the first step is always the same.
    if (existsSync(name) || name.startsWith('sample:'))
      throw new Fail('no-command', `Write a command before ${name}`, [run('inspect', ...words)])
    throw new Fail(
      'unknown-command',
      `There is no command ${name}.${close.length ? ` Did you mean ${listed(close, 'or')}?` : ''}`,
      [close.length ? run('help', close[0]) : run('help')],
    )
  }
  const input = parse(command, rest)
  const result = input.on('help')
    ? help({ ...input, args: [command.name] }, commands)
    : await command.run(input)
  print(result, input.json)
  return result.exit ?? exits.done
}

export async function main(h: Host) {
  useHost(h)
  // A reader such as `head` can close the pipe before the end. That is not a fault.
  process.stdout.on('error', (error) => {
    if (error.code !== 'EPIPE') throw error
  })
  const words = process.argv.slice(2)
  try {
    process.exitCode = await work(words)
  } catch (error) {
    process.exitCode = failed(error, words.includes('--json'))
  }
}
