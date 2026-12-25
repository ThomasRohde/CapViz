import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { pages } from '../site/content/views.mjs'

// `node tools/words.mjs` writes src/answer/words.ts: the words that people use for each view, from the pages of the
// website. The library needs them to find the view for a question, and it cannot read the website.
export const path = 'src/answer/words.ts'

/** A string as Prettier writes it. */
const quoted = (s) =>
  s.includes("'") && !s.includes('"') ? `"${s}"` : `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

export function text() {
  const views = Object.entries(pages).map(([id, { find = [], not }]) => {
    const odd = find.find((f) => f.includes('|'))
    if (odd) throw new Error(`${id}: the sign | separates the words, so a phrase cannot have it: ${odd}`)
    const lines = [
      `    find: ${quoted(find.join('|'))},`,
      ...(not ? [`    not: ${quoted(not.replace(/<[^>]+>/g, ''))},`] : []),
    ]
    return `  ${id}: {\n${lines.join('\n')}\n  },`
  })
  return `// The program tools/words.mjs makes this file from site/content/views, so do not change it by hand.
/** The words that people use for each view, with | between them, and what the view does not show. */
export const words: Readonly<Record<string, { find: string; not?: string }>> = {
${views.join('\n')}
}
`
}

/** Is the file the same as the pages of the website say? */
export const current = () => readFileSync(path, 'utf8').replace(/\r\n/g, '\n') === text()

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(path, text())
  console.log(path)
}
