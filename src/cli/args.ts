import { Fail, meant, run } from './kit.js'
import type { Result } from './kit.js'

export interface Option {
  key: string
  /** What comes after the option, such as `FILE`. Without it, the option is a switch. */
  value?: string
  /** The option can come more than one time. */
  many?: boolean
  number?: boolean
  choices?: readonly string[]
  text: string
  /** Names that people try for the same thing. */
  also?: readonly string[]
}

export interface Command {
  name: string
  group: string
  /** One line for the list of commands. */
  summary: string
  /** What comes after the name. A name in brackets is optional. */
  args: readonly string[]
  options: readonly Option[]
  /** The command opens a file, so it also has the options for reading. */
  reads?: boolean
  about: readonly string[]
  /** The words after the name of the program, and what they do. */
  examples: readonly (readonly [string, string])[]
  see?: readonly string[]
  run: (input: Input) => Result | Promise<Result>
}

export interface Input {
  args: readonly string[]
  /** One text. */
  text: (key: string) => string | undefined
  /** All texts of an option that can come more than one time, or that has commas in it. */
  list: (key: string) => string[]
  number: (key: string) => number | undefined
  on: (key: string) => boolean
  json: boolean
}

/** The options of each command. */
export const common: readonly Option[] = [
  { key: 'json', text: 'Give the result as JSON' },
  { key: 'help', text: 'Explain the command', also: ['h'] },
]

/** How to read a file. Each command that opens a file has these. */
export const reading: readonly Option[] = [
  { key: 'sheet', value: 'NAME', text: 'The sheet of a workbook. Without it, CapViz finds the list' },
  {
    key: 'tree',
    value: 'A,B',
    text: 'The columns that make the tree, from the top down. For a list with parents: id=A,name=B,parent=C',
  },
  {
    key: 'role',
    value: 'ROLE=COLUMN',
    many: true,
    text: 'What a column means, such as cost="Run 2026" or units=Team',
  },
  {
    key: 'unit',
    value: 'COLUMN=UNIT',
    many: true,
    text: 'The unit of a column, such as Cost="million euro"',
  },
  {
    key: 'values',
    value: 'FILE',
    text: 'Add the columns of a second file. The ID or the name connects them',
  },
  { key: 'baseline', value: 'FILE', text: 'An earlier version of the model', also: ['before'] },
  { key: 'name', value: 'TEXT', text: 'The name of the model' },
  {
    key: 'focus',
    value: 'ID',
    text: 'Only what is inside this capability, by its ID or its name. It becomes the top, so its parts are level 1. A page then holds nothing of the rest',
    also: ['under'],
  },
]

export const optionsOf = (c: Command) => [...c.options, ...(c.reads ? reading : []), ...common]
export const usage = (c: Command) => [c.name, ...c.args].join(' ')

/** The words of a command, in the form that its options allow. A word that has no meaning is an error. */
export function parse(command: Command, words: readonly string[]): Input {
  const options = optionsOf(command)
  const help = run('help', command.name)
  const args: string[] = []
  const given = new Map<Option, string[]>()
  for (let i = 0, open = true; i < words.length; i++) {
    const word = words[i]
    if (open && word === '--') open = false
    else if (!open || word === '-' || !word.startsWith('-')) args.push(word)
    else {
      const [, key, inside] = /^--?([^=]*)(?:=([^]*))?$/.exec(word)!
      const option = options.find((o) => o.key === key || o.also?.includes(key))
      // A person who asks `help --role` wants to know about this option.
      if (!option && command.name === 'help') {
        args.push(key)
        continue
      }
      if (!option)
        throw new Fail(
          'unknown-option',
          `${command.name} has no option ${word.split('=')[0]}.` +
            (meant(
              key,
              options.map((o) => '--' + o.key),
              0,
            ) ||
              ` It has ${options
                .filter((o) => !reading.includes(o) && !common.includes(o))
                .map((o) => '--' + o.key)
                .join(' ')}.`),
          [help],
        )
      let value = inside
      if (!option.value) {
        if (value !== undefined) throw new Fail('no-value', `--${option.key} has no value`, [help])
        value = ''
      } else if (value === undefined) {
        value = words[++i]
        // A number or a word for a sort order can start with one hyphen.
        if (value === undefined || value.startsWith('--'))
          throw new Fail('missing-value', `--${option.key} needs a value: ${option.value}`, [help])
      }
      if (option.choices && !option.choices.includes(value))
        throw new Fail('wrong-value', `--${option.key} is one of ${option.choices.join(', ')}`, [help])
      if (option.number && !(value.trim() && Number.isFinite(Number(value))))
        throw new Fail('wrong-value', `--${option.key} needs a number, and not ${value}`, [help])
      if (given.has(option) && !option.many && option.value)
        throw new Fail('two-values', `--${option.key} can come only one time`, [help])
      given.set(option, [...(given.get(option) ?? []), value])
    }
  }
  const need = command.args.filter((a) => !a.startsWith('['))
  if (!given.has(common[1])) {
    if (args.length < need.length)
      throw new Fail(
        'missing-argument',
        `Give ${need.slice(args.length).join(' and ')}: ${usage(command)}`,
        [help],
      )
    if (args.length > command.args.length && !command.args.some((a) => a.includes('…')))
      throw new Fail(
        'too-many-arguments',
        `${command.name} does not use "${args[command.args.length]}". ` +
          `Put quotation marks around a name with spaces: ${usage(command)}`,
        [help],
      )
  }
  const all = (key: string) => {
    const option = options.find((o) => o.key === key)
    return (option && given.get(option)) ?? []
  }
  return {
    args,
    text: (key) => all(key)[0],
    list: (key) =>
      all(key)
        .flatMap((v) => (options.find((o) => o.key === key)!.many ? [v] : v.split(',')))
        .map((v) => v.trim())
        .filter(Boolean),
    number: (key) => (all(key).length ? Number(all(key)[0]) : undefined),
    on: (key) => all(key).length > 0,
    json: all('json').length > 0,
  }
}
