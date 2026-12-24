// A small converter for the Markdown of the guides. It knows only the forms that the guides use:
// headings, paragraphs, lists, tables, code, pictures, links, bold and italic text. It stops the
// build when it finds HTML, because GitHub and this site would show that in different ways.
import { escape } from './shell.mjs'

/** The id that GitHub gives to a heading. */
export const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-')

/** The text without the signs of Markdown. */
export const plain = (text) =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|`/g, '')

/**
 * Convert a guide.
 * - `link(address)` gives the address on the site.
 * - `picture(address, alt)` and `code(text, info)` give HTML.
 * The result has the title, the first paragraph, the HTML of the rest, and the parts of the guide
 * with their plain text for the search.
 */
export function convert(source, { link, picture, code }) {
  const used = new Map()
  const parts = [{ id: '', level: 1, title: '', text: '' }]
  const say = (text) => (parts.at(-1).text += plain(text) + ' ')

  function inline(text) {
    // Code and pictures go away first, so that nothing inside them changes.
    const kept = []
    const keep = (html) => `\u0001${kept.push(html) - 1}\u0002`
    const marked = text
      .replace(/(`+)(.+?)\1/g, (_, __, c) => keep(`<code>${escape(c)}</code>`))
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, to) => keep(picture(to, alt)))
      .replace(/\]\(([^)\s]+)\)/g, (_, to) => `](${keep(escape(link(to)))})`)
    return escape(marked)
      .replace(/\[([^\]]+)\]\((\u0001\d+\u0002)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '<em>$1</em>')
      .replace(/\u0001(\d+)\u0002/g, (_, i) => kept[i])
  }

  const cells = (row) =>
    row
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replaceAll('\\|', '|'))

  function table(rows) {
    const [head, line, ...body] = rows.map(cells)
    const side = line.map((c) => (/^-+:$/.test(c) ? ' class="number"' : ''))
    const row = (tag) => (list) =>
      `<tr>${head.map((_, i) => `<${tag}${side[i]}>${inline(list[i] ?? '')}</${tag}>`).join('')}</tr>`
    for (const list of [head, ...body]) say(list.join(' '))
    const names = head.some(Boolean) ? `<thead>${row('th')(head)}</thead>` : ''
    return `<div class="scroll" tabindex="0"><table>${names}<tbody>${body.map(row('td')).join('')}</tbody></table></div>`
  }

  const item = /^(\s*)([-*]|\d+\.)(\s+)/
  function list(lines) {
    const [, edge, sign] = item.exec(lines[0])
    const items = []
    for (const line of lines) {
      const m = item.exec(line)
      if (m && m[1].length === edge.length) items.push([line.slice(m[0].length)])
      else items.at(-1).push(line.replace(new RegExp(`^\\s{0,${edge.length + sign.length + 1}}`), ''))
    }
    const tag = /\d/.test(sign) ? 'ol' : 'ul'
    const start = tag === 'ol' && sign !== '1.' ? ` start="${parseInt(sign)}"` : ''
    const inner = items.map((i) => `<li>${blocks(i).replace(/^<p>(.*?)<\/p>/s, '$1')}</li>`)
    return `<${tag}${start}>${inner.join('')}</${tag}>`
  }

  function heading(level, text) {
    const base = slug(plain(text))
    const n = used.get(base) ?? 0
    used.set(base, n + 1)
    const id = n ? `${base}-${n}` : base
    parts.push({ id, level, title: plain(text), text: '' })
    return `<h${level} id="${id}"><a href="#${id}">${inline(text)}</a></h${level}>`
  }

  function blocks(lines) {
    const out = []
    for (let i = 0; i < lines.length; ) {
      const line = lines[i]
      const from = i
      const until = (test) => {
        while (i < lines.length && test(lines[i], i)) i++
        return lines.slice(from, i)
      }
      const fence = /^(`{3,})(.*)$/.exec(line)
      const head = /^(#{1,4}) (.+)$/.exec(line)
      if (!line.trim()) i++
      else if (fence) {
        i++
        until((l) => l.trimEnd() !== fence[1])
        i++
        const text = lines.slice(from + 1, i - 1).join('\n')
        say(text)
        out.push(code(text, fence[2].trim()))
      } else if (head) {
        i++
        out.push(heading(head[1].length, head[2]))
      } else if (/^\|/.test(line)) out.push(table(until((l) => l.startsWith('|'))))
      else if (item.test(line))
        // A list goes on over an empty line when the next line is an item or has a margin.
        out.push(list(until((l, k) => l.trim() || /^\s+\S|^([-*]|\d+\.)\s/.test(lines[k + 1] ?? ''))))
      else if (/^</.test(line)) throw new Error('A guide cannot have HTML: ' + line)
      else {
        const text = until((l, k) => l.trim() && (k === from || !/^(#{1,4} |```|\|)/.test(l))).join('\n')
        say(text)
        const only = /^!\[[^\]]*\]\([^)]*\)$/.test(text)
        out.push(only ? `<figure>${inline(text)}</figure>` : `<p>${inline(text)}</p>`)
      }
    }
    return out.join('\n')
  }

  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const at = lines.findIndex((l) => l.startsWith('# '))
  const title = plain(lines[at].slice(2))
  const start = lines.findIndex((l, i) => i > at && l.trim())
  const end = lines.findIndex((l, i) => i > start && !l.trim())
  const lead = lines.slice(start, end).join('\n')
  say(lead)
  const html = blocks(lines.slice(end))
  parts[0].title = title
  return { title, lead: inline(lead), summary: plain(lead), html, parts }
}
