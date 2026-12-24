// The part of the home page in which an assistant uses the command line. The commands run here, on the
// workbook that people can download, so the page always has the answers of this version.
import { execFile } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { file, talks } from '../../site/content/ask.mjs'
import { escape } from './shell.mjs'

const start = promisify(execFile)
const program = resolve('dist/bin/capviz.mjs')

/** The lines of an answer that the page shows. A line with three dots stands for the lines between them. */
function part(answer, keep, command) {
  const lines = answer.split('\n').filter((line) => line.trim())
  const at = keep.map((text) => {
    const i = lines.findIndex((line) => line.startsWith(text))
    if (i < 0)
      throw new Error(`site/content/ask.mjs: "capviz ${command}" has no line that starts with "${text}"`)
    return i
  })
  return at.flatMap((i, n) => (n && i > at[n - 1] + 1 ? ['…', lines[i]] : [lines[i]]))
}
/** A line can end between two words of a command, but not after the dash of an option. */
const command = (run) => escape(run).replace(/(?<= )-\S+/g, '<i>$&</i>')
const numbers = (text) => text.match(/\d+(?:\.\d+)?/g) ?? []

async function talk({ id, turns, picture }, folder, first) {
  // A line comes a short time after the line before it.
  let at = 0
  const late = (wait) => ` style="--at:${(at += wait).toFixed(2)}s"`
  const known = new Set()
  const parts = []
  for (const { you, run, keep, says } of turns)
    if (you) parts.push(`<p class="you"${late(parts.length ? 0.9 : 0)}><b>You</b> ${escape(you)}</p>`)
    else if (run) {
      const { stdout } = await start(process.execPath, [program, ...run.split(' ')], { cwd: folder })
      const lines = part(stdout.replaceAll(folder + '/', '').replaceAll(folder + '\\', ''), keep, run)
      for (const n of numbers(lines.join(' '))) known.add(n)
      parts.push(
        `<pre class="run" tabindex="0"><code><b${late(0.6)}>capviz ${command(run)}</b>` +
          lines.map((line) => `<span${late(0.09)}>${escape(line)}</span>`).join('') +
          '</code></pre>',
      )
    } else {
      const wrong = numbers(says).filter((n) => !known.has(n))
      if (wrong.length)
        throw new Error(`site/content/ask.mjs: ${wrong} is not in an answer above "${says}"`)
      parts.push(`<p class="says"${late(0.6)}><b>Your assistant</b> ${escape(says)}</p>`)
    }
  return `<div class="talk" id="ask-${id}" data-picture="${escape(JSON.stringify({ at, ...picture }))}"${first ? '' : ' data-off'}>
            ${parts.join('\n            ')}
          </div>`
}

/** `book` is the path of the workbook. */
export async function ask(book) {
  const folder = mkdtempSync(join(tmpdir(), 'capviz-ask-'))
  try {
    copyFileSync(book, join(folder, file))
    const html = await Promise.all(talks.map((t, i) => talk(t, folder, i === 0)))
    const buttons = talks.map(
      ({ id, label }, i) =>
        `<button type="button" value="${id}" aria-pressed="${i === 0}">${escape(label)}</button>`,
    )
    return { buttons: buttons.join('\n            '), talks: html.join('\n          ') }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
