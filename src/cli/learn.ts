import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { createAtlas, draw as drawScene, overview, views as allViews } from '../capviz.js'
import type { ModelInput, View } from '../capviz.js'
import { common, optionsOf, reading, usage } from './args.js'
import type { Command, Input, Option } from './args.js'
import { answers, notes } from './choose.js'
import { settingLine, settings } from './draw.js'
import { sampleOf, samples, save, sizeOf } from './files.js'
import { Fail, alone, exits, host, inPath, many, meant, plain, run, self } from './kit.js'
import type { Result } from './kit.js'

/** The short names for the parts of the guides that an assistant needs most. */
export const topics: Readonly<Record<string, readonly [place: string, about: string]>> = {
  choose: ['cli/choose-a-view-with-the-user', 'What to ask the user before you choose a view'],
  files: ['cli/files-and-columns', 'Which files it reads, and what to do when a column is wrong'],
  output: ['cli/output-and-exit-codes', 'JSON, limits, exit codes and stdin'],
  roles: ['model/attributes', 'What a column can mean: cost, maturity, target …'],
  links: ['model/links', 'What needs what, with a delay in hours'],
  sets: ['model/sets', 'Owners, systems, products, journeys and programmes'],
  json: ['model/start-with-names', 'How to write a model as JSON'],
  sheet: ['model/a-sheet', 'How to write a model as a sheet'],
  schema: ['schema', 'The JSON schema of a model, complete'],
  large: ['library/large-models', 'Models with thousands of capabilities'],
  errors: ['model/error-messages', 'Each error message, and what to do'],
}

interface Part {
  /** Such as `model/links`. */
  place: string
  title: string
  text: string
}
interface Guide {
  id: string
  title: string
  /** The first sentences. */
  about: string
  parts: Part[]
}

const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-')
const lines = (text: string) => text.split('\n').length

let made: Guide[] | undefined
/** The guides of the website, with one part for each heading of the second level. */
export function guides(): Guide[] {
  return (made ??= Object.entries(host().texts)
    .filter(([path]) => path.startsWith('docs/'))
    .map(([path, text]) => {
      const id = basename(path, '.md')
      // A line that starts with # inside a block of code is not a heading.
      const [head, ...rest] = text.split(/^(?=## )/m)
      const parts: Part[] = []
      for (const piece of rest) {
        const open = parts.length && (parts[parts.length - 1].text.match(/^```/gm)?.length ?? 0) % 2
        if (open) parts[parts.length - 1].text += piece
        else {
          const title = /^## (.+)/.exec(piece)![1]
          parts.push({ place: `${id}/${slug(title)}`, title, text: piece })
        }
      }
      return {
        id,
        title: /^# (.+)/.exec(head)![1],
        about: head
          .replace(/^# .+\n+/, '')
          .replace(/^- \[.*$/gm, '')
          .trim(),
        parts,
      }
    }))
}

/** Links between the guides become the commands that show them. */
const readable = (text: string, guide: string) =>
  text
    .replace(/(!?)\[([^\]]+)\]\(([^)\s]+)\)/g, (all, picture: string, name: string, to: string) => {
      if (picture) return ''
      if (/^(https?|mailto):/.test(to)) return all
      const [path, anchor] = to.split('#')
      const id = path ? basename(path, '.md') : guide
      if (id === 'views')
        return `${name} (help ${allViews.find((v) => slug(v.title) === anchor)?.id ?? 'views'})`
      const at = guides().find((g) => g.id === id)
      // A smaller heading is inside a part, so the link goes to the guide.
      const part = at?.parts.find((p) => p.place === `${id}/${anchor}`)
      return at ? `${name} (help ${part?.place ?? id})` : name
    })
    .trim()

const option = (o: Option) => {
  const name = `--${o.key}${o.value ? ' ' + o.value : ''}`
  return `  ${name.padEnd(24)} ${o.text}${o.choices ? `: ${o.choices.join(', ')}` : ''}${o.many ? '. It can come more than one time' : ''}`
}

/** The page about one command. */
function about(c: Command): Result {
  return {
    text: [
      `capviz ${usage(c)}`,
      '',
      ...c.about,
      ...(c.options.length ? ['', 'Options', ...c.options.map(option)] : []),
      '',
      ...(c.reads
        ? [`How to read the file: ${reading.map((o) => '--' + o.key).join(' ')} (help files)`]
        : []),
      `Always: ${common.map((o) => '--' + o.key).join(' ')}`,
      '',
      'Examples',
      ...c.examples.flatMap(([words, what]) => [`  capviz ${words}`, `      ${what}`]),
      ...(c.see?.length ? ['', `See also: ${c.see.map((s) => 'help ' + s).join(', ')}`] : []),
    ].join('\n'),
    data: describe(c),
  }
}
const describe = (c: Command) => ({
  name: c.name,
  group: c.group,
  summary: c.summary,
  usage: usage(c),
  options: optionsOf(c).map(({ also: _, ...o }) => o),
  examples: c.examples.map(([words, what]) => ({ command: `capviz ${words}`, what })),
})

/** The first page. An assistant reads it each time, so it is short. */
export function first(commands: readonly Command[]): Result {
  const here = readdirSync('.')
    .filter((f) => /\.(xlsx|xlsm|csv|tsv|archimate)$/i.test(f) && !f.startsWith('~$'))
    .slice(0, 5)
  const name = self()
  const command = (id: string) => commands.find((c) => c.name === id)!
  const row = (words: string, what: string) => `  ${words.padEnd(45)} ${what}`
  const other = commands
    .filter(
      (c) =>
        c.group &&
        ![
          'answer',
          'deck',
          'views',
          'draw',
          'rank',
          'simulate',
          'query',
          'show',
          'compare',
          'help',
        ].includes(c.name),
    )
    .map((c) => c.name)
  return {
    text: [
      `CapViz ${host().version}: one business capability model, ${allViews.length} views. Each view answers one question.`,
      'It reads Excel, CSV, ArchiMate and JSON. It runs on this computer and sends no data.',
      ...(name === 'capviz' ? [] : [`Below, capviz means: ${name}`]),
      '',
      'A question, or a complete deck, in one command',
      row(
        'capviz answer FILE "THE QUESTION" --out a.pptx',
        'The answer, its rows and the best picture. Or .html, .png',
      ),
      row(
        'capviz deck FILE --about "THE QUESTION" --out b.pptx',
        'All slides with true headlines, and the proof of each',
      ),
      'A picture, a page or slides with views that you choose',
      row('capviz draw FILE --view ID --out map.html', 'Or .pptx, .png, .svg. More than one: --view ID,ID'),
      row('capviz views FILE', 'What each view says about this data'),
      '  The usual views:',
      '    map         The maturity of each one. With --by list=owners, also the owners. Or --by color=gap',
      '    relief      Money as height and maturity as colour, with both numbers',
      '    territory   Money as land. With --by color=maturity, also the maturity',
      '    iris        Maturity and target          patchwork   Who owns what',
      '    compass     What one of them needs       shockwave   Who feels a failure',
      '  Your own words: --title "HEADLINE" --text "SENTENCE", or --title map="HEADLINE" for one of more views, and for a',
      '  deck --headline map="HEADLINE". CapViz tells when one is not true. Red for low, green for high: --theme traffic.',
      'An answer in text',
      row(
        'capviz query FILE --where "maturity<=2"',
        'Or "gap>=1 and systems=CRM". With sums: --by owners --sort -cost',
      ),
      row(
        'capviz show FILE NAME',
        'One capability, or a domain with its parts and its largest gaps to the target',
      ),
      row(
        'capviz compare OLD NEW --out changes.html',
        'What is new, gone or moved, each changed value, and a page',
      ),
      row('capviz rank FILE', command('rank').summary),
      row(
        'capviz simulate FILE --fail NAME --hours 8',
        'What stops. --at 09:00 gives times, --out x.png a picture',
      ),
      '',
      'This page is enough for most work, and most work needs 1 to 3 commands. Each answer tells how it read the',
      'columns and what you can change, and an error gives the nearest words. So start with the command that you need,',
      'and use the words of the person for a NAME or a column. A column has the wrong meaning? Add --role',
      '"cost=Yearly run". Roles: cost maturity target importance people risk owners systems products needs.',
      'Only one part of the model? Add --focus NAME.',
      '',
      'No file yet? Write a CSV like this one. Only Capability is necessary, and other columns are free:',
      '  Domain,Capability,Owner,Maturity,Target,Importance,Cost,Systems,Needs',
      '  Sales,Order entry,Sales team,2,4,5,120,CRM; Web shop,Stock control (4 h); Pricing',
      'Maturity, Target and Importance go from 1 (weak, low) to 5 (excellent, high). Needs has other capabilities, and',
      'if you know them the hours until this one stops without them. Then, for a page and an Excel file:',
      '  capviz draw my.csv --view map,compass --by list=owners --out map.html',
      '  capviz convert my.csv --out my.xlsx',
      '',
      `More commands: ${other.join(', ')}`,
      'More help, only when you need it: capviz help and a command, a view, topics, or words to search',
      'FILE can be - for stdin, or sample:retail-bank to try. Each command has --json.',
      ...(here.length ? [`Files here: ${here.join(', ')}`] : []),
    ].join('\n'),
    data: { version: host().version, commands: commands.filter((c) => c.group).map(describe), files: here },
  }
}

function topicList(): Result {
  const size = (place: string) => {
    if (place === 'schema') return lines(host().texts['schema/model-v1.json'])
    return lines(
      guides()
        .flatMap((g) => g.parts)
        .find((p) => p.place === place)!.text,
    )
  }
  return {
    text: [
      'Topics (with the number of lines)',
      ...Object.entries(topics).map(([id, [place, what]]) => `  ${id.padEnd(9)} ${what} (${size(place)})`),
      '',
      'Guides. Each one shows a list of its parts first, such as help model, and then help model/links',
      ...guides().map((g) => `  ${g.id.padEnd(13)} ${g.title} (${many(g.parts.length, 'part')})`),
      '',
      `Views: help and one of the ${allViews.length} ids, such as help iris. The list is in: capviz views`,
    ].join('\n'),
    data: {
      topics: Object.entries(topics).map(([id, [place, about]]) => ({ id, place, about })),
      guides: guides().map((g) => ({ id: g.id, title: g.title, parts: g.parts.map((p) => p.place) })),
    },
  }
}

const partOf = (place: string): Part | undefined =>
  guides()
    .flatMap((g) => g.parts)
    .find((p) => p.place === place)

const show = (part: Part): Result => {
  const text = readable(part.text, part.place.split('/')[0])
  return { text, data: { topic: part.place, title: part.title, text } }
}

/** The places in all help that have these words, the best one first. */
function search(words: string, commands: readonly Command[]): Result {
  const asked = words
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)
  const score = (title: string, text: string) => {
    const [t, x] = [title.toLowerCase(), text.toLowerCase()]
    const hits = asked.filter((w) => x.includes(w) || t.includes(w))
    return hits.length === asked.length || hits.length > 1
      ? hits.reduce(
          (a, w) => a + (t.includes(w) ? 5 : 0) + Math.min(3, x.split(w).length - 1) / 3,
          hits.length === asked.length ? 3 : 0,
        )
      : 0
  }
  const list = asked.length
    ? [
        ...commands
          .filter((c) => c.group)
          .map((c) => ({
            place: c.name,
            what: c.summary,
            score:
              1.5 *
              score(
                c.name + ' ' + c.summary,
                [...c.about, ...c.options.map((o) => `${o.key} ${o.text}`)].join(' '),
              ),
          })),
        ...guides().flatMap((g) =>
          g.parts.map((p) => ({ place: p.place, what: p.title, score: score(p.title, p.text) })),
        ),
        ...answers(words)
          .slice(0, 3)
          .map(({ view, score }) => ({
            place: view.id,
            what: `The view for: ${view.question}`,
            score: 1 + score,
          })),
      ]
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
    : []
  if (!list.length)
    throw new Fail(
      'no-help',
      `There is no help for "${words}".` +
        meant(
          words,
          [...commands.map((c) => c.name), ...Object.keys(topics), ...allViews.map((v) => v.id)],
          0,
        ),
      [run('help', 'topics')],
    )
  return {
    text: [
      `Help with "${words}":`,
      ...list.map((x) => `  ${('help ' + x.place).padEnd(44)} ${x.what}`),
    ].join('\n'),
    data: { words, found: list.map(({ place, what }) => ({ topic: place, about: what })) },
    next: [run('help', list[0].place)],
  }
}

/** The settings of a view. They depend on the data, so these are the ones for the sample. */
function settingsOf(view: View): string[] {
  const bank = createAtlas(JSON.parse(sampleOf('retail-bank')) as ModelInput)
  if (!overview(bank, [view])[0].ready) return []
  const list = settings(drawScene(bank, view, { width: 1200, height: 800 }))
  return list.length
    ? ['', 'Settings for draw --set, with their values for the sample bank:', ...list.map(settingLine)]
    : []
}

export function help(input: Input, commands: readonly Command[]): Result {
  const words = input.args.join(' ').replace(/^capviz\s+/, '')
  if (!words) return first(commands)
  const id = words.toLowerCase().replace(/^views?\/(?=.)/, '')
  const command = commands.find((c) => c.name === id)
  if (command) return about(command)
  // One option of a command, such as `help draw --focus`.
  const [owner, wish, ...others] = id.split(' ')
  const own = others.length ? undefined : commands.find((c) => c.name === owner)
  const asked = own && optionsOf(own).find((o) => o.key === wish || o.also?.includes(wish))
  if (asked)
    return {
      text: option(asked).trim(),
      data: { command: owner, option: asked.key, text: asked.text },
      next: [run('help', owner), ...(reading.includes(asked) ? [run('help', 'files')] : [])],
    }
  if (id === 'topics') return topicList()
  // An option alone, such as `help sort` or `help --focus`.
  const key = id.replace(/^--/, '')
  const holders = commands.filter((c) => optionsOf(c).some((o) => o.key === key))
  if (holders.length && !commands.some((c) => c.name === key) && !allViews.some((v) => v.id === key)) {
    const found = holders.map((c) => optionsOf(c).find((o) => o.key === key)!)
    return {
      text:
        [...new Set(found.map((o) => option(o).trim()))].join('\n') +
        `\nFor: ${holders.map((c) => c.name).join(', ')}`,
      data: { option: key, commands: holders.map((c) => c.name), text: found[0].text },
      next: [run('help', holders[0].name)],
    }
  }
  // The options for reading are the same for all commands.
  const place = Object.hasOwn(topics, id)
    ? topics[id][0]
    : reading.some((o) => o.key === id)
      ? topics.files[0]
      : id
  if (place === 'schema') {
    const text = host().texts['schema/model-v1.json'].trim()
    return { text, data: JSON.parse(text) as Result['data'] }
  }
  const part = partOf(place)
  if (part) return show(part)
  const guide = guides().find((g) => g.id === place)
  if (guide)
    return {
      text: [
        `# ${guide.title}`,
        readable(guide.about, guide.id),
        '',
        'Parts (with the number of lines)',
        ...guide.parts.map((p) => `  help ${p.place.padEnd(44)} ${p.title} (${lines(p.text)})`),
      ].join('\n'),
      data: { topic: guide.id, title: guide.title, parts: guide.parts.map((p) => p.place) },
    }
  const view = allViews.find((v) => v.id === id || plain(v.title) === plain(words))
  if (view) {
    const text = [notes()[view.id].text.trimEnd(), ...settingsOf(view)].join('\n')
    return {
      text,
      data: { view: view.id, title: view.title, question: view.question, channels: view.channels, text },
      next: [run('draw', 'FILE', '--view', view.id, '--out', `${view.id}.html`)],
    }
  }
  return search(words, commands)
}

export function sample(input: Input): Result {
  const [id] = input.args
  if (id === undefined) {
    const list = samples().map((s) => {
      const text = sampleOf(s)
      // One sample is a sheet. The others are JSON.
      const model = text.startsWith('{')
        ? (JSON.parse(text) as { name?: string; description?: string })
        : undefined
      return {
        id: s,
        about: model
          ? (model.description ?? model.name ?? s).replace(/ All values are invented.*$/, '')
          : 'An airline as a sheet: 19 rows and 11 columns, as text with tabs.',
      }
    })
    return {
      text: [
        'Samples. All values are invented. Use one in place of a file, such as sample:retail-bank.',
        ...list.map((s) => `- ${s.id}: ${s.about}`),
      ].join('\n'),
      data: { samples: list },
      next: [run('views', 'sample:retail-bank'), run('sample', 'airline', '--out', 'airline.tsv')],
    }
  }
  const text = sampleOf(id)
  const out = input.text('out')
  if (out === undefined || out === '-') return { text: text.trimEnd(), data: { id, text } }
  const file = save(out, text)
  return {
    text: `Wrote ${file.path} (${sizeOf(file.bytes)})`,
    data: { id, file },
    next: [run('inspect', out)],
  }
}

const skillNames = () => [
  ...new Set(
    Object.keys(host().texts)
      .filter((p) => p.startsWith('skills/'))
      .map((p) => p.split('/')[1]),
  ),
]
const headOf = (name: string) => {
  const text = host().texts[`skills/${name}/SKILL.md`]
  return /^description: (.+)$/m.exec(text)![1]
}

/** The folders in which assistants look for skills. */
const folders: Readonly<Record<string, readonly string[]>> = {
  claude: ['.claude/skills'],
  agents: ['.agents/skills'],
  all: ['.agents/skills', '.claude/skills'],
}

export function skill(input: Input): Result {
  const [verb, ...names] = input.args
  const known = skillNames()
  if (verb === undefined)
    return {
      text: [
        'A skill tells an AI assistant when and how to use CapViz. This program has:',
        ...known.map((n) => `- ${n}: ${headOf(n).split('. ')[0]}.`),
        '',
        'capviz skill NAME      Read a skill now',
        'capviz skill install   Put the skills in this project, for each assistant',
      ].join('\n'),
      data: { skills: known.map((name) => ({ name, description: headOf(name) })) },
      next: [run('skill', 'install')],
    }
  if (verb !== 'install') {
    if (!known.includes(verb))
      throw new Fail('unknown-skill', `There is no skill ${verb}.${meant(verb, [...known, 'install'])}`, [
        run('skill'),
      ])
    const text = host().texts[`skills/${verb}/SKILL.md`]
    return { text: text.trimEnd(), data: { name: verb, text } }
  }
  const wrong = names.find((n) => !known.includes(n))
  if (wrong)
    throw new Fail('unknown-skill', `There is no skill ${wrong}.${meant(wrong, known)}`, [run('skill')])
  if (input.on('with-cli') && alone())
    throw new Fail(
      'program-too-large',
      `This program has Node.js in it, so it is too large for a copy in each project. The skills do not need a copy: they start capviz when its folder is in the PATH.`,
      [run('skill', ...input.args), run('help', 'cli')],
    )
  const chosen = names.length ? names : known
  const to = input.text('to') ?? 'all'
  const root = input.on('global') ? homedir() : process.cwd()
  const places = Object.hasOwn(folders, to) ? folders[to].map((f) => join(root, f)) : [resolve(to)]
  // The program is large, so only one skill in a folder has it. The other one tells where it is.
  const holder = chosen.includes('capviz') ? 'capviz' : chosen[0]
  const files = places.flatMap((place) =>
    chosen.flatMap((name) => [
      ...Object.entries(host().texts)
        .filter(([path]) => path.startsWith(`skills/${name}/`))
        .map(([path, text]) => ({ path: join(place, path.slice('skills/'.length)), text })),
      ...(input.on('with-cli') && name === holder
        ? [{ path: join(place, name, 'scripts/capviz.mjs'), text: readFileSync(host().file, 'utf8') }]
        : []),
    ]),
  )
  const state = files.map((f) => {
    const old = existsSync(f.path) ? readFileSync(f.path, 'utf8') : undefined
    return { ...f, state: old === undefined ? 'new' : old === f.text ? 'same' : 'changed' }
  })
  const changed = state.filter((f) => f.state === 'changed')
  if (changed.length && !input.on('force'))
    throw new Fail(
      'files-differ',
      `${many(changed.length, 'file')} ${changed.length === 1 ? 'is' : 'are'} there with a different text, from another version or from a person: ` +
        changed.map((f) => relative(process.cwd(), f.path)).join(', ') +
        '. Nothing was written. To replace them, add --force.',
      [run('skill', ...input.args, ...(input.text('to') ? ['--to', to] : []), '--force')],
      exits.no,
    )
  for (const f of state)
    if (f.state !== 'same') {
      mkdirSync(dirname(f.path), { recursive: true })
      writeFileSync(f.path, f.text)
    }
  const done = places.flatMap((place) => chosen.map((name) => join(place, name)))
  const news = state.filter((f) => f.state !== 'same').length
  return {
    text: [
      news
        ? `Installed ${chosen.join(' and ')}: ${many(news, 'file')} written.`
        : 'The skills are already there. Nothing changed.',
      ...done.map((d) => `- ${relative(process.cwd(), d) || d}`),
      news ? 'An assistant finds them when it starts again. To use them now, read SKILL.md.' : '',
      alone() && !inPath()
        ? `The skills start the command capviz. Put this folder in the PATH, so that an assistant finds it: ${dirname(host().file)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    data: { skills: chosen, folders: done, written: news },
  }
}
