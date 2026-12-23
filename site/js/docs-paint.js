// Colour the comments and the strings of an example. The build and the page use the same function,
// so the code looks the same before and after a reader changes it.
const plain = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

const text = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/.source
const parts = {
  js: new RegExp(/(\/\/.*|\/\*[\s\S]*?\*\/)/.source + '|' + text, 'g'),
  html: /(<!--[\s\S]*?-->|(?<=^\s*)\/\/.*)|("[^"\n]*"|'[^'\n]*'|`[^`]*`)/gm,
  sh: /((?<=^|\s)#.*)|('[^'\n]*'|"[^"\n]*")/gm,
  // JSON has no comments. The second part finds a key, which keeps the colour of the text.
  json: /((?!))|"(?:[^"\\\n]|\\.)*"(?=\s*:)|("(?:[^"\\\n]|\\.)*")/g,
}
Object.assign(parts, { ts: parts.js, tsx: parts.js, vue: parts.html, svelte: parts.html, yaml: parts.sh })

/** HTML for the code: `s` holds a comment, `i` holds a string. */
export function paint(code, language) {
  const find = parts[language]
  if (!find) return plain(code)
  let html = ''
  let at = 0
  for (const m of code.matchAll(find)) {
    if (!m[1] && !m[2]) continue
    const kind = m[1] ? 's' : 'i'
    html += `${plain(code.slice(at, m.index))}<${kind}>${plain(m[0])}</${kind}>`
    at = m.index + m[0].length
  }
  return html + plain(code.slice(at))
}
