import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { families, views } from '../dist/capviz.js'
import { pages } from '../site/content/views.mjs'

// `node tools/skill.mjs` writes the parts of the skills that repeat what the library and the website say:
// the list of questions in pick-capability-view, the notes about each view, and the files that lead an assistant
// to each skill.
export const names = ['capviz', 'pick-capability-view']
const name = 'pick-capability-view'
const folder = `skills/${name}`
const main = `${folder}/SKILL.md`
const [start, end] = ['<!-- questions -->', '<!-- end of the questions -->']

const code = (list) => list.map((x) => '`' + x + '`')
const or = (list) => (list.length < 2 ? list[0] : list.slice(0, -1).join(', ') + ' or ' + list.at(-1))
/** The end of a sentence that started before it. */
const inside = (text) => text[0].toLowerCase() + text.slice(1).replace(/\.$/, '')
export const plain = (html) => html.replace(/<[^>]+>/g, '')

/** What a channel takes, in the words of the guide to the model. */
function data(c) {
  if (c.kind === 'links') return 'links'
  if (c.kind === 'baseline') return 'an earlier version of the model'
  const roles = c.roles?.length ? or(code(c.roles)) : ''
  if (c.kind === 'set')
    return roles ? 'a set of ' + roles : `a list such as the owners, with \`--by ${c.key}=owners\``
  if (c.kind === 'measure' && !roles) return `a score such as the maturity, with \`--by ${c.key}=maturity\``
  if (c.kind === 'measures') return 'three values or more on one scale, with the role ' + roles
  return roles
}

/** The notes about one view, for the skill and for `capviz help`. */
export function about(view) {
  const page = pages[view.id] ?? {}
  const [must, can] = [false, true].map((optional) =>
    view.channels.filter((c) => !!c.optional === optional),
  )
  const columns = page.columns?.filter((c) => !page.optional?.includes(c))
  const lines = [
    `## \`${view.id}\`: ${view.title}`,
    '',
    `**${view.question}** ${view.guide}`,
    '',
    ...(page.lead ? ['- **For whom.** ' + plain(page.lead)] : []),
    `- **Needs.** ${must.length ? must.map((c) => `${c.label}: ${data(c)}`).join('. ') : 'Only names'}.`,
    ...(can.length ? [`- **Better with.** ${can.map((c) => `${c.label}: ${data(c)}`).join('. ')}.`] : []),
    ...(must.length ? [`- **How to add it.** ${must.map((c) => c.hint).join(' ')}`] : []),
    ...(columns ? [`- **Columns of a sheet that open it.** ${columns.join(', ')}.`] : []),
    ...(page.model ? ['- **In a sheet.** One cell cannot hold this data. Use JSON.'] : []),
    ...(page.not ? ['- **Does not show.** ' + plain(page.not)] : []),
    ...(page.other ?? []).map(([id, when]) => `- **\`${id}\` is better** when ${inside(plain(when))}.`),
    ...(page.find ? [`- **People say.** ${page.find.join(', ')}.`] : []),
  ]
  return lines.join('\n')
}

const familyOf = (id) => views.filter((v) => v.family === id)

/** The list of questions for SKILL.md. */
export const questions = () =>
  Object.entries(families)
    .map(
      ([id, title]) =>
        `**${title}** ([notes](references/${id}.md))\n\n` +
        familyOf(id)
          .map((v) => `- \`${v.id}\` ${v.question}`)
          .join('\n'),
    )
    .join('\n\n')

/** An assistant looks for skills in its own folder. This file leads it to the only copy of the text. */
function pointer(name, text) {
  const folder = `skills/${name}`
  const main = `${folder}/SKILL.md`
  const head = /^---\n[\s\S]*?\n---\n/
    .exec(text)[0]
    .replace(/\n---\n$/, '\nmetadata:\n  internal: "true"\n---\n')
  return `${head}
<!-- node tools/skill.mjs writes this file. Change ${main}. -->

Read \`${main}\` from the root of this repository now, and do what it says. The paths in it start at \`${folder}/\`.
`
}

/** Each file that this program writes, with its text. */
export function files() {
  const before = readFileSync(main, 'utf8')
  const [a, b] = [before.indexOf(start), before.indexOf(end)]
  if (a < 0 || b < a) throw new Error(`${main} has no place for the questions: ${start} … ${end}`)
  const text = before.slice(0, a + start.length) + '\n\n' + questions() + '\n\n' + before.slice(b)
  return [
    { path: main, text },
    ...Object.entries(families).map(([id, title]) => ({
      path: `${folder}/references/${id}.md`,
      text: `# ${title}\n\n${familyOf(id).map(about).join('\n\n')}\n`,
    })),
    ...['.agents', '.claude'].flatMap((f) =>
      names.map((n) => ({
        path: `${f}/skills/${n}/SKILL.md`,
        text: pointer(n, n === name ? text : readFileSync(`skills/${n}/SKILL.md`, 'utf8')),
      })),
    ),
  ]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const { path, text } of files()) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
    console.log(path + ': ' + text.length + ' characters')
  }
