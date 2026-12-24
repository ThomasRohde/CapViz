#!/usr/bin/env node
// Tells the shape of a capability model, which views it can fill, and what each view would say.
// It runs on this computer. It sends no data, and it changes no file of the user.
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const help = `Usage:
  node shape.mjs <file>                         The shape of the data, and all views that it can fill
  node shape.mjs <file> --try iris,orchard      All findings of these views, and a page with their pictures

<file> is an Excel workbook, an ArchiMate file, CSV, rows with tabs, or the JSON of CapViz.

  --sheet NAME     The sheet of a workbook. Without it, CapViz finds the list of capabilities
  --focus ID       Only the part of the model below this capability
  --out FILE       The place of the page. Without it, the page goes to the folder for temporary files
  --library PATH   The folder of @trohde/capviz, when the program does not find it
  --install        Get @trohde/capviz from npm into the folder for temporary files, not into this project

A view in --try can have the settings of a link to Atlas:
  --try "territory?by-size=staff,shockwave?capability=payments&hours=12"`

const temporary = join(tmpdir(), 'capviz-skill')

function stop(message) {
  console.error(message)
  process.exit(1)
}

/** The main file of CapViz: in a project that uses it, in its own repository, or from an earlier --install. */
function library({ library: given, install }) {
  const inside = (folder) => join(folder, 'dist/capviz.js')
  const installed = join(temporary, 'node_modules/@trohde/capviz')
  if (given) return existsSync(inside(given)) ? inside(given) : stop(`${given} has no dist/capviz.js`)
  let source
  for (const start of [process.cwd(), dirname(fileURLToPath(import.meta.url))])
    for (let folder = start; ; folder = dirname(folder)) {
      const used = join(folder, 'node_modules/@trohde/capviz')
      if (existsSync(inside(used))) return inside(used)
      const about = join(folder, 'package.json')
      if (existsSync(about) && /"name":\s*"@trohde\/capviz"/.test(readFileSync(about, 'utf8'))) {
        if (existsSync(inside(folder))) return inside(folder)
        source = folder
      }
      if (folder === dirname(folder)) break
    }
  if (!existsSync(inside(installed))) {
    if (!install)
      stop(
        source
          ? `CapViz is not built. Run this in ${source}: npm ci`
          : 'CapViz is not in this project. Run the same command again with --install. ' +
              `It gets @trohde/capviz from npm into ${temporary}, and does not change this project.`,
      )
    mkdirSync(temporary, { recursive: true })
    writeFileSync(join(temporary, 'package.json'), '{ "private": true }\n')
    execSync('npm install @trohde/capviz --ignore-scripts --no-audit --no-fund', {
      cwd: temporary,
      stdio: ['ignore', 'ignore', 'inherit'],
    })
  }
  return inside(installed)
}

const number = (v) => v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 1 ? 2 : 1 })
const percent = (part) => Math.round(part * 100) + '%'
const many = (n, one, more = one + 's') => `${number(n)} ${n === 1 ? one : more}`
const listed = (names) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
const short = (text) => (text.length > 60 ? text.slice(0, 59) + '…' : text)
/** The first names of a long list. */
const some = (names, most = 12) =>
  names.length > most
    ? `${names.slice(0, most).map(short).join(', ')} and ${number(names.length - most)} more`
    : listed(names.map(short))

/** The items of a set that have capabilities, and how many capabilities are in more than one of them. */
function sharing(set) {
  const items = set.items.filter((i) => i.nodes.length)
  const times = new Map()
  for (const item of items) for (const node of item.nodes) times.set(node, (times.get(node) ?? 0) + 1)
  return { items: items.length, shared: [...times.values()].filter((n) => n > 1).length }
}

/** One line for each attribute, set and list of links. */
function contents(atlas) {
  const lines = []
  const depth = (what) => {
    const deepest = atlas.deepest(what)
    return deepest < atlas.levels.length ? `, given down to level ${deepest}` : ''
  }
  for (const m of atlas.measures.values()) {
    const facts = [m.type + (m.unit ? ` in ${m.unit}` : '')]
    if (m.type === 'number' || m.type === 'date') {
      const values = atlas.leaves.map((l) => atlas.number(m, l)).filter((v) => v !== undefined)
      const [low, high] = [Math.min(...values), Math.max(...values)]
      const of = m.type === 'date' ? ' months old' : ''
      if (values.length)
        facts.push(low === high ? `always ${number(low)}${of}` : `${number(low)} to ${number(high)}${of}`)
      if (m.aggregate === 'sum') facts.push(`${number(values.reduce((a, b) => a + b, 0))} in total`)
    }
    if (m.type === 'category')
      facts.push(
        some(
          m.categories.map((c) => c.label),
          8,
        ),
      )
    facts.push(m.role ? `read as \`${m.role}\`` : 'no role')
    if (m.coverage < 1) facts.push(`known for ${percent(m.coverage)}`)
    lines.push(`- ${m.label}: ${facts.join(', ')}${depth({ measure: m.id })}`)
  }
  for (const s of atlas.sets.values()) {
    const { items, shared } = sharing(s)
    lines.push(
      `- ${s.label}: a set with ${many(items, 'item')}, ${s.role ? `read as \`${s.role}\`` : 'no role'}, ` +
        `${many(shared, 'capability', 'capabilities')} in more than one${depth({ set: s.id })}`,
    )
  }
  if (atlas.links.length) {
    const timed = atlas.links.filter((l) => l.delay !== undefined).length
    lines.push(
      `- Links: ${number(atlas.links.length)}, ${number(timed)} with a delay${depth({ links: true })}`,
    )
  }
  if (atlas.input.baseline) lines.push('- An earlier version of the model')
  return lines.length ? lines : ['- Only names']
}

// A view can have all its data and still tell the wrong story, or none. These views need two items or more.
const compares = ['periodic', 'patchwork', 'spectrum', 'transit', 'loom', 'receipt']
// And these look for capabilities that are in two items.
const shares = ['periodic', 'patchwork', 'spectrum', 'transit']
const times = ['shockwave', 'outage']

/** What a person must know before they trust a view that is ready. */
function doubts(atlas, view, { encoding }) {
  const out = []
  for (const c of view.channels) {
    const id = encoding[c.key]
    if (id === undefined || (c.optional && view.channels.length > 1)) continue
    const best = c.roles?.[0]
    if (c.kind === 'measure') {
      const m = atlas.measures.get(id)
      if (best && m.role !== best) out.push(`it shows ${m.label}, and its question is about ${best}`)
      if (m.coverage < 0.8) out.push(`${m.label} is known for ${percent(m.coverage)} only`)
      if (m.type === 'number' || m.type === 'date') {
        const values = new Set(atlas.leaves.map((l) => atlas.number(m, l)).filter((v) => v !== undefined))
        if (values.size === 1) out.push(`${m.label} is the same for all`)
      }
    }
    if (c.kind === 'measures' && id.some((k) => atlas.measures.get(k).role !== best))
      out.push(
        `it compares ${listed(id.map((k) => atlas.measures.get(k).label))}, which are not parts of one quality`,
      )
    if (c.kind === 'set') {
      const set = atlas.sets.get(id)
      const { items, shared } = sharing(set)
      if (best && set.role !== best) out.push(`it shows ${set.label}, and its question is about ${best}`)
      if (items < 2 && compares.includes(view.id)) out.push(`${set.label} has one item only`)
      else if (!shared && shares.includes(view.id)) out.push(`no capability is in two of ${set.label}`)
    }
    if (c.kind === 'links' && times.includes(view.id)) {
      const untimed = atlas.links.filter((l) => l.delay === undefined).length
      if (untimed)
        out.push(
          `${number(untimed)} of ${many(atlas.links.length, 'link')} have no delay, so the hours are a guess`,
        )
    }
  }
  return out
}

/** The data that a view waits for, by its role. */
const needs = (atlas, view, missing) =>
  missing.map(({ channel }) => {
    const c = view.channels.find((x) => x.key === channel)
    if (c.kind === 'baseline') return 'an earlier version'
    if (c.kind === 'links') return 'links'
    const role = c.roles?.[0]
    // The set is there, but the view needs more from it, such as times.
    const there = c.kind === 'set' && [...atlas.sets.values()].some((s) => s.role === role)
    return there ? `more in \`${role}\` (${c.hint.replace(/\.$/, '')})` : `\`${role ?? c.key}\``
  })

const size = { width: 1200, height: 800 }

function report({ draw, families, overview, views }, atlas) {
  const viewOf = (id) => views.find((v) => v.id === id)
  const all = overview(atlas)
  const ready = all.filter((s) => s.ready)
  const levels = atlas.levels.length
  const out = [
    `# ${atlas.name}`,
    '',
    `${many(atlas.total, 'name')} in ${many(atlas.domains.length, 'domain')} and ${many(levels, 'level')}. ` +
      `${number(atlas.leaves.length)} of them are capabilities at the end of a branch.` +
      (levels > 1 ? ` Visible with 1, 2 … levels: ${atlas.levels.map(number).join(', ')}.` : ''),
    `Domains: ${some(atlas.domains.map((d) => d.name))}.`,
    ...(levels < 2 && atlas.domains.length > 5
      ? ['Look out: each name is a domain. CapViz found no tree in this file.']
      : []),
    '',
    '## What the model has',
    '',
    ...contents(atlas),
  ]
  if (atlas.issues.length) {
    out.push('', `## Faults and choices in the data: ${atlas.issues.length}`, '')
    out.push(...atlas.issues.slice(0, 10).map((i) => '- ' + i.message))
    if (atlas.issues.length > 10) out.push(`- and ${atlas.issues.length - 10} more`)
  }
  out.push('', `## Views that this data fills: ${ready.length} of ${all.length}`)
  for (const [family, title] of Object.entries(families)) {
    const mine = ready.filter((s) => viewOf(s.view).family === family)
    if (mine.length) out.push('', '### ' + title, '')
    for (const s of mine) {
      const view = viewOf(s.view)
      const label = (id) => (atlas.measures.get(id) ?? atlas.sets.get(id))?.label ?? id
      const uses = Object.values(s.encoding).flat().map(label)
      const [first] = draw(atlas, view, size).findings
      out.push(`- \`${s.view}\` ${view.question}${uses.length ? ` Uses ${listed(uses)}.` : ''}`)
      if (first) out.push(`  - Says: ${first.text}`)
      const less = doubts(atlas, view, s)
      if (less.length) out.push(`  - Doubt: ${less.join('; ')}.`)
    }
  }
  const waiting = new Map()
  for (const s of all.filter((s) => !s.ready)) {
    const key = listed(needs(atlas, viewOf(s.view), s.missing))
    waiting.set(key, [...(waiting.get(key) ?? []), s])
  }
  if (waiting.size) out.push('', '## What more data opens', '')
  for (const [key, views] of [...waiting].sort(
    ([, a], [, b]) => a[0].missing.length - b[0].missing.length || b.length - a.length,
  ))
    out.push(`- With ${key}: ${views.map((s) => `\`${s.view}\``).join(', ')}`)
  return out.join('\n')
}

/** The fonts of CapViz as a part of the page, so that the page is one file. */
function fonts(main) {
  const folder = join(dirname(main), '../fonts')
  const file = join(folder, 'fonts.css')
  if (!existsSync(file)) return undefined
  return readFileSync(file, 'utf8').replace(
    /url\('\.\/([^']+)'\)/g,
    (_, name) => `url(data:font/woff2;base64,${readFileSync(join(folder, name), 'base64')})`,
  )
}

const escape = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** One page with the pictures below each other, so that a person can choose with their own eyes. */
const page = (name, css, parts) => `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width" />
<title>${escape(name)}: choose a view</title>
<style>
${css ?? ''}
body { margin: 0; background: #eef3f2; color: #102b35; font: 17px/1.5 'DM Sans', Arial, sans-serif; }
header, article { max-width: 1200px; margin: 32px auto; padding: 0 24px; }
article { background: #fff; padding: 28px 24px; border-radius: 10px; }
h1, h2 { line-height: 1.2; margin: 0 0 4px; }
p { margin: 0 0 12px; max-width: 70ch; }
svg { width: 100%; height: auto; display: block; margin: 16px 0; }
li { margin: 4px 0; max-width: 80ch; }
.doubt { border-left: 4px solid #b3261e; padding-left: 12px; }
</style>
<header>
<h1>${escape(name)}</h1>
<p>Which picture answers your question? All of them show the same data.</p>
</header>
${parts.join('\n')}
</html>
`

function attempt(capviz, main, atlas, wishes, out) {
  const { draw, overview, toSvg, viewOf } = capviz
  const css = fonts(main)
  const said = []
  const parts = wishes.map((wish, i) => {
    const [id, query = ''] = wish.trim().split('?')
    const view = viewOf(id)
    const settings = [...new URLSearchParams(query)]
    const encode = Object.fromEntries(
      settings.flatMap(([k, v]) => (k.startsWith('by-') ? [[k.slice(3), v]] : [])),
    )
    const params = Object.fromEntries(settings.filter(([k]) => !k.startsWith('by-')))
    const known = [...view.channels.map((c) => 'by-' + c.key)]
    const [support] = overview(atlas, [view], () => encode)
    if (!support.ready) {
      said.push(
        `## ${view.title} (\`${id}\`)`,
        '',
        'It needs more data:',
        ...support.missing.map((m) => '- ' + m.hint),
        '',
      )
      return ''
    }
    const scene = draw(atlas, view, {
      ...size,
      encode,
      params,
      uid: 'v' + i,
      ...(css && { fonts: 'atlas' }),
    })
    known.push(...scene.params.map((p) => p.key))
    const wrong = settings.map(([k]) => k).find((k) => !known.includes(k))
    if (wrong) stop(`${view.title} has no setting ${wrong}. It has: ${known.join(', ')}`)
    const less = doubts(atlas, view, support)
    said.push(`## ${view.title} (\`${id}\`)`, '', view.question, '')
    said.push(...scene.findings.map((f) => '- ' + f.text), ...less.map((d) => '- Doubt: ' + d))
    if (scene.params.length)
      said.push(`- Settings now: ${scene.params.map((p) => `${p.key}=${scene.values[p.key]}`).join(', ')}`)
    said.push('')
    return `<article>
<h2>${escape(view.question)}</h2>
<p>${escape(view.title)}. ${escape(view.guide)}</p>
${toSvg(scene)}
<ul>${scene.findings.map((f) => `<li>${escape(f.text)}</li>`).join('')}</ul>
${less.length ? `<p class="doubt">Look out: ${escape(less.join('; '))}.</p>` : ''}
</article>`
  })
  if (parts.some(Boolean)) {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, page(atlas.name, css, parts.filter(Boolean)))
    said.push(`The pictures are in ${out}`, pathToFileURL(out).href)
  }
  return said.join('\n')
}

async function main() {
  const text = { type: 'string' }
  const { values, positionals } = parseArgs({
    options: {
      sheet: text,
      focus: text,
      try: text,
      out: text,
      library: text,
      install: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  })
  const [file, ...rest] = positionals
  if (values.help || !file) return console.log(help)
  if (rest.length) stop('Give one file. Put quotation marks around a name with spaces.')
  if (!existsSync(file)) stop(`There is no file ${resolve(file)}`)
  const main = library(values)
  const capviz = await import(pathToFileURL(resolve(main)).href)
  const name = basename(file, extname(file))
  const { model, kind, sheet, sheets } = await capviz.openFile(readFileSync(file), {
    name,
    ...(values.sheet && { sheet: values.sheet }),
  })
  const atlas = capviz.createAtlas(model, values.focus ? { focus: values.focus } : {})
  if (values.try) {
    const out = resolve(values.out ?? join(temporary, `${name}.html`))
    return console.log(attempt(capviz, main, atlas, values.try.split(','), out))
  }
  console.log(report(capviz, atlas))
  if (sheet)
    console.log(`\nThis is the sheet ${sheet}. The workbook has: ${listed(sheets.map((s) => s.name))}.`)
  if (kind === 'archimate') console.log('\nThis is an ArchiMate file.')
}

main().catch((error) => stop(error.message))
