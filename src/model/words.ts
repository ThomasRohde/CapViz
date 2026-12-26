/** The letters and the digits of a text. So `Check-in` and `check in` are the same word. */
export const plain = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Add a value to the list of a key. A copy of the list for each value makes a large file slow. */
export function put<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

/** The control characters of old systems, and halves of letters. No SVG and no Office file can have them. */
const unseen =
  /[\u0000-\u0008\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
/** A text that every file and picture can have. The line break inside a cell of PowerPoint is a space. */
export const visible = (s: string) => s.replace(/[\u000B\u000C]/g, ' ').replace(unseen, '')

/**
 * A text for a CSV file or for the clipboard. Excel calculates `=1+1` there, and makes a link from `=HYPERLINK(...)`.
 * An apostrophe is its own sign for a text. A number, such as `-5` or `+3.2%`, stays as it is.
 */
export const withoutFormula = (s: string) =>
  /^'*[=+@-]./s.test(s) && !/^[+-][\d.,\s]+(e[+-]?\d+)?\s*%?$/i.test(s) ? "'" + s : s
/** The text that `withoutFormula` got. */
export const fromCell = (s: string) => s.replace(/^'(?='*[=+@-].)/s, '')
