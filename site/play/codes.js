// Codes for "Head to head" and "The quiet vote": the answers of one person as a short text for a chat.
// Nothing is sent. A person copies a code, and another person pastes it in the same game.
//
//   const code = write({ game: 'duel', invite: false, question: 1, ask: '', model, deck, name: 'Anna' }, (w) => w.put(5, 3))
//   for (const c of find(chat)) { c.fault || refuse(c, want) || c.read((r) => r.get(3)) }
//
// A code is a word, groups of letters and digits, and a check: DUEL-04K2M-...
// It holds no free text. A name, and the words of an own question, can only have the signs of SIGNS. None of them can make HTML.

const DIGITS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // without I, L, O and U, because people mix them up
const VERSION = 1
/** The games that use codes, with their names for a reader. */
export const GAMES = { duel: 'Head to head', vote: 'The quiet vote' }
/** The number of an own question. The numbers from 0 to 14 are the questions of the game. */
export const OWN = 15
/** All the signs that a name or an own question can have. A sign takes 6 bits, and SHIFT makes the next letter a capital. */
export const SIGNS = ' abcdefghijklmnopqrstuvwxyz0123456789-.,’æøåäöüéèáàíóúñçßôêðþł'
const SHIFT = 63

/** A short number for a text. The same text always gives the same number. */
export function print(text, bits = 20) {
  let h = 0x811c9dc5
  for (const s of text) {
    h ^= s.codePointAt(0)
    h = Math.imul(h, 0x01000193)
    h ^= h >>> 13
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  return ((h ^ (h >>> 13)) >>> 0) % 2 ** bits
}
/** The number of a model: the names of its capabilities in their row. New scores do not change it. */
export const printOf = (nodes, bits = 20) =>
  print(nodes.map((c) => c.name.trim().toLowerCase()).join('\n'), bits)

const signs = (text) =>
  [...text].flatMap((s) => {
    const low = s.toLowerCase()
    return s === low ? [SIGNS.indexOf(s)] : [SHIFT, SIGNS.indexOf(low)]
  })
/** A text as a code can hold it: other signs become the nearest letter or go away. `max` counts signs, and a capital counts as two. */
export function clean(text, max = 24) {
  const all = [
    ...text
      .normalize('NFC')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/['`´‘]/g, '’')
      .replace(/[–—_/]/g, '-')
      .replace(/&/g, ' and ')
      .replace(/\s+/g, ' '),
  ]
  const kept = all
    .map((s) => (SIGNS.includes(s.toLowerCase()) ? s : s.normalize('NFD').replace(/[^a-z]/gi, '')))
    .join('')
    .replace(/ +/g, ' ')
    .trim()
  let out = ''
  for (const s of kept) {
    if (signs(out + s).length > max) break
    out += s
  }
  return out.trim()
}

class Writer {
  bits = []
  put(value, width) {
    for (let i = width - 1; i >= 0; i--) this.bits.push(Math.floor(value / 2 ** i) % 2)
  }
  text(text, width) {
    const s = signs(text)
    this.put(s.length, width)
    for (const x of s) this.put(x, 6)
  }
}
class Reader {
  at = 0
  constructor(bits) {
    this.bits = bits
  }
  get(width) {
    if (this.at + width > this.bits.length) throw new Error('short')
    let v = 0
    for (let i = 0; i < width; i++) v = v * 2 + this.bits[this.at++]
    return v
  }
  text(width) {
    let out = '',
      up = false
    for (let n = this.get(width); n > 0; n--) {
      const s = this.get(6)
      if (s === SHIFT) {
        up = true
        continue
      }
      const sign = SIGNS[s] ?? ''
      out += up ? sign.toUpperCase() : sign
      up = false
    }
    return out
  }
}
const check = (word, body) => {
  let v = print(word + body),
    out = ''
  for (let i = 0; i < 4; i++) {
    out = DIGITS[v % 32] + out
    v = Math.floor(v / 32)
  }
  return out
}

/**
 * Make a code. `deck` says what the people compare: { rule, at } for a rule of the game, or { rule: 0, list } with the
 * numbers of the capabilities, and `print` for the result. An invitation has no answers, but it holds the words of an own question.
 */
export function write({ game, invite = false, question, ask = '', model, deck, name = '' }, answers) {
  const w = new Writer()
  w.put(VERSION, 3)
  w.put(+invite, 1)
  w.put(question, 4)
  if (question === OWN) invite ? w.text(ask, 7) : w.put(print(ask.toLowerCase(), 16), 16)
  w.put(model, 20)
  w.put(deck.rule, 4)
  if (deck.rule) w.put(deck.at ?? 0, 8)
  else {
    const width = Math.max(1, Math.ceil(Math.log2(Math.max(...deck.list) + 1)))
    w.put(width, 4)
    w.put(deck.list.length, 6)
    for (const i of deck.list) w.put(i, width)
  }
  w.put(deck.print, 16)
  if (!invite) {
    w.text(name, 5)
    answers(w)
  }
  while (w.bits.length % 5) w.bits.push(0)
  let body = ''
  for (let i = 0; i < w.bits.length; i += 5) body += DIGITS[parseInt(w.bits.slice(i, i + 5).join(''), 2)]
  body += check(game, body)
  return `${game.toUpperCase()}-${body.match(/.{1,5}/g).join('-')}`
}

/** All codes in a text, for example a whole chat. A code that the page cannot read gets a `fault`: a sentence for the reader. */
export function find(text) {
  const out = [],
    seen = new Set()
  for (const [raw, word, tail] of text.matchAll(
    /\b(DUEL|VOTE)((?:[-‐-―]\s*[0-9A-Z]{1,5}(?![0-9A-Z]))+)/gi,
  )) {
    const game = word.toLowerCase(),
      body = tail
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, '')
        .replace(/O/g, '0')
        .replace(/[IL]/g, '1')
    if (seen.has(game + body)) continue
    seen.add(game + body)
    out.push(decode(game, body, raw))
  }
  return out
}
function decode(game, body, raw) {
  const start = raw.slice(0, 10),
    broken = { game, start, fault: `The code ${start}… is not complete, or a sign changed. Copy it again.` }
  if (check(game, body.slice(0, -4)) !== body.slice(-4)) return broken
  const r = new Reader(
    [...body.slice(0, -4)].flatMap((s) =>
      DIGITS.indexOf(s).toString(2).padStart(5, '0').split('').map(Number),
    ),
  )
  try {
    if (r.get(3) !== VERSION)
      return {
        game,
        start,
        fault: `The code ${start}… comes from another version of the game. Load the page again on both devices.`,
      }
    const c = { game, start, invite: !!r.get(1), question: r.get(4), ask: '' }
    if (c.question === OWN) c.invite ? (c.ask = r.text(7)) : (c.askPrint = r.get(16))
    c.model = r.get(20)
    const rule = r.get(4)
    if (rule) c.deck = { rule, at: r.get(8) }
    else {
      const width = r.get(4)
      c.deck = { rule, list: Array.from({ length: r.get(6) }, () => r.get(width)) }
    }
    c.deck.print = r.get(16)
    c.name = c.invite ? '' : r.text(5)
    const at = r.at
    c.read = (f) => {
      r.at = at
      return f(r)
    }
    return c
  } catch {
    return broken
  }
}

/**
 * Why a game cannot use a code, as one sentence. Empty when it can. `want` is the game on the page: { game, question, ask, model, deck },
 * and `say(number)` gives the words of a question.
 */
export function refuse(code, want, say = () => '') {
  if (code.fault) return code.fault
  const who = code.name ? `The code of ${code.name}` : `The code ${code.start}…`
  if (code.game !== want.game) return `${who} is from “${GAMES[code.game]}”. This is “${GAMES[want.game]}”.`
  if (code.model !== want.model)
    return `${who} is from another model. All people must use the same model, and the same part of it.`
  const other =
    code.question !== want.question ||
    (code.question === OWN &&
      (code.invite ? print(code.ask.toLowerCase(), 16) : code.askPrint) !==
        print(want.ask.toLowerCase(), 16))
  if (other)
    return `${who} answers another question${code.question === OWN ? '. It is a question that somebody wrote' : say(code.question) ? `: “${say(code.question)}”` : ''}.`
  if (code.deck.print !== want.deck.print) return `${who} is about other capabilities of this model.`
  return ''
}
