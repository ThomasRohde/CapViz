// Words for numbers and lists, the same ones as in the command line.

export const number = (v: number) =>
  v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 1 ? 2 : 1 })
export const percent = (part: number) => Math.round(part * 100) + '%'
export const many = (n: number, one: string, more = one + 's') => `${number(n)} ${n === 1 ? one : more}`
export const listed = (names: readonly string[], word = 'and') =>
  names.length < 2
    ? (names[0] ?? '')
    : names.slice(0, -1).join(', ') + ` ${word} ` + names[names.length - 1]
