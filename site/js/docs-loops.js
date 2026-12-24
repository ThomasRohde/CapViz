// A loop without an end in an example stops the whole page, because the frame of the example runs in
// the same thread. A half-written `for` is enough for that. So each loop first asks `capvizGoesOn`,
// and that function stops a loop that runs too long.
const text = [
  /\/\/.*|\/\*[\s\S]*?\*\//, // a comment
  /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/,
]
  .map((r) => r.source)
  .join('|')

/** The place of the closing bracket, and of each semicolon before it. `at` is after the open bracket. */
function head(code, at) {
  const find = new RegExp(`(${text})|[()[\\]{};]`, 'g')
  find.lastIndex = at
  const stops = []
  let depth = 1
  for (let m; (m = find.exec(code)); ) {
    if (m[1]) continue
    if ('([{'.includes(m[0])) depth++
    else if (m[0] === ';') depth === 1 && stops.push(m.index)
    else if (!--depth) return { stops, end: m.index }
  }
}

/** The same code with a question in each `while` and `for`. The lines keep their numbers. */
export function guard(code) {
  const find = new RegExp(`(${text})|(?<![.\\w$])(while|for)\\s*\\(`, 'g')
  let out = ''
  let done = 0
  for (let m; (m = find.exec(code)); ) {
    if (m[1]) continue
    const found = head(code, find.lastIndex)
    // The brackets are not complete. The browser tells the reader.
    if (!found) break
    // `for … of` goes through a list, and a list has an end.
    if (m[2] === 'for' && found.stops.length !== 2) continue
    const [from, to] = m[2] === 'for' ? [found.stops[0] + 1, found.stops[1]] : [find.lastIndex, found.end]
    const test = code.slice(from, to)
    out += code.slice(done, from) + `capvizGoesOn() && (${test.trim() || m[2] === 'while' ? test : true})`
    done = to
    find.lastIndex = found.end
  }
  return out + code.slice(done)
}
