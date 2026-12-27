import { momentOf } from './moments.js'
import { colorOf } from './bands.js'
import { guessRole, setRoles } from './roles.js'
import { ModelError } from './types.js'
import type { CapabilityInput, Issue, LinkInput, MeasureInput, ModelInput, SetInput } from './types.js'
import { Places } from './places.js'
import { fromCell, plain, put } from './words.js'

export type Row = Record<string, unknown>

/** What the reader tells about a sheet: a value that it left out, or a choice that it made. */
export interface TableNotes {
  note?: (message: string) => void
  /** Gets the names of all columns, and which of them make the tree. */
  columns?: (names: readonly string[], tree: TableOptions) => void
  /** Gets the id of the capability in each row. A row without a capability has nothing. */
  placed?: (ids: readonly (string | undefined)[]) => void
}

/** The cells of comma, semicolon or tab separated text, with the spaces before and after a value. */
export function splitText(text: string): { cells: string[][]; sep: string } {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const head = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'))
  const sep = ['\t', ';', ',']
    .map((s) => [head.split(s).length, s] as const)
    .sort((a, b) => b[0] - a[0])[0][1]
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (src[i + 1] === '"') cell += src[++i]
      else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === sep || c === '\n') {
      row.push(cell)
      cell = ''
      if (c === '\n') {
        rows.push(row)
        row = []
      }
    } else cell += c
  }
  row.push(cell)
  rows.push(row)
  return { cells: rows, sep }
}

/** True when a row has values and not the names of columns: it has a number, or a word that comes again below it. */
export const looksLikeData = (first: readonly string[], below: readonly (readonly string[])[]) =>
  !first.some(isHeading) &&
  first.some((v, i) => v && ((amount(v, '.') && !/^(19|20)\d\d$/.test(v)) || below.some((r) => r[i] === v)))

/** Read comma, semicolon or tab separated text. The first row holds the names of the columns. */
export function parseTable(text: string, { note }: TableNotes = {}): Row[] {
  const { cells, sep } = splitText(text)
  const full = cells.map((r) => r.map((v) => fromCell(v.trim()))).filter((r) => r.some(Boolean))
  const first = full[0] ?? []
  let grid = full
  if (full.length > 1 && !first.some(isHeading)) {
    if (looksLikeData(first, full.slice(1))) {
      grid = [first.map(() => ''), ...full]
      note?.('The first row looks like data, so the columns have the names Column 1, Column 2 and so on')
    } else
      note?.(
        'The first row gives the names of the columns: ' +
          first.filter(Boolean).join(', ') +
          '. If these are capabilities, add a row with names above them',
      )
  }
  return toRows(grid, { mark: markOf(full.flat(), sep === ';' ? ',' : '.'), note })
}

export interface GridOptions extends TableNotes {
  /** The sign before the decimals. `both` reads `3.5` and `3,5` as the same number. */
  mark?: Decimal
  /** The type of a column, when the file knows it. */
  typeOf?: (column: string) => string | undefined
}

/** Make rows from a grid of cells. The first line holds the names of the columns. */
export function toRows(
  cells: readonly (readonly string[])[],
  { mark = 'both', typeOf, note }: GridOptions = {},
): Row[] {
  const [head = [], ...lines] = cells
  const names: string[] = []
  for (const [i, n] of head.entries()) {
    const base = n || 'Column ' + (i + 1)
    let name = base
    for (let k = 2; names.includes(name); k++) name = base + ' ' + k
    names.push(name)
  }
  // The capability of a row stands in the last column of the tree that has a name.
  const tree = names.flatMap((n, i) => (columnKind(n) === 'level' ? [i] : []))
  const who = (row: number) => tree.reduce((name, i) => lines[row][i] || name, '')
  const columns = names.map((n, i) => {
    const texts = lines.map((r) => r[i] ?? '')
    const type = typeOf?.(n)
    if (type === 'series')
      return texts.map((t) => {
        const list = t.split(';').map((v) => Number(v))
        return t && list.every(Number.isFinite) ? list : undefined
      })
    return type && type !== 'number' ? texts.map((t) => t || undefined) : values(n, texts, mark, note, who)
  })
  return lines.map((_, y) => Object.fromEntries(names.map((n, x) => [n, columns[x][y]])))
}

/** The sign before the decimals. */
type Decimal = '.' | ',' | 'both'

/** Find the sign before the decimals. A sheet with `3,5` uses a point in `1.200` for the thousands. */
export function markOf(cells: readonly string[], usual: '.' | ',' = '.'): Decimal {
  const all = cells.map(bare)
  const point = all.some((v) => /^-?(\d+\.(\d{1,2}|\d{4,})|0\.\d+|\d{1,3}(,\d{3})+\.\d+)$/.test(v))
  const comma = all.some((v) => /^-?(\d+,(\d{1,2}|\d{4,})|0,\d+|\d{1,3}(\.\d{3})+,\d+)$/.test(v))
  return point && comma ? 'both' : comma ? ',' : point ? '.' : usual
}

const money = '(?:[€$£¥]|kr\\.?|eur|usd|gbp|dkk|sek|nok|chf)'
const around = new RegExp('^(-?)\\s*' + money + '\\s*|\\s*' + money + '$', 'gi')
/** Words before a number that is not exact, such as `ca. 7000`. */
export const nearly = /^(?:ca\.?|circa|cirka|approx\.?|approximately|about|around|est\.?|~|≈)\s*(?=\S*\d)/i
const sizes: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, mio: 1e6, million: 1e6, bn: 1e9, mia: 1e9 }
/** A number without its currency and without the spaces between thousands. */
const bare = (v: string) =>
  v
    .replace(nearly, '')
    .replace(around, '$1')
    .replace(/(\d)[\s\u00a0\u202f'’](?=\d{3}(?!\d))/g, '$1')
    .replace(/\s*%$/, '')
    .replace(/(\d)\s*(k|mn|mio|million|m|bn|mia)\.?$/i, '$1')

function amount(v: string, mark: Decimal): { value: number; size: number } | undefined {
  const text = v.replace(nearly, '').replace(around, '$1')
  const size = sizes[/\d\s*(k|mn|mio|million|m|bn|mia)\.?$/i.exec(text)?.[1].toLowerCase() ?? ''] ?? 1
  const s = bare(v)
  const read = (group: string, point: string) =>
    new RegExp('^-?(\\d+|\\d{1,3}(\\' + group + '\\d{3})+)(\\' + point + '\\d+)?$').test(s)
      ? Number(s.replaceAll(group, '').replace(point, '.'))
      : undefined
  const value =
    mark === ',' ? read('.', ',') : (read(',', '.') ?? (mark === 'both' ? read('.', ',') : undefined))
  return value === undefined ? undefined : { value, size }
}

/** Words that people write in a cell that has no value. */
export const blank =
  /^(n\/?a|n\.a\.|nil|null|tb[acd]|unknown|not (applicable|assessed|known)|\?+|[-–—.]+|#(n\/a|value!|ref!|div\/0!|name\?))$/i
/** A level with its name, such as `3 - Defined`, `Level 3` or `3/5`. */
export const level = /^(?:level|lvl|l)?\s*(\d(?:[.,]\d+)?)(?:\s*(?:[-–—:=/(]|\s)\s*\S.*)?$/i
/** A number such as `1.900`, which can be 1.9 or 1900. */
const unclear = /^-?[1-9]\d{0,2}[.,]\d{3}$/

/**
 * One `1.900` between numbers such as 4200 and 800 is 1900. When the other numbers have no decimals and are much
 * nearer to 1900 than to 1.9, the sign stands between the thousands.
 */
function thousands(
  cells: readonly string[],
  read: readonly ({ value: number; size: number } | undefined)[],
) {
  const known = read.flatMap((n, i) => (n && !unclear.test(bare(cells[i])) ? [Math.abs(n.value)] : []))
  if (known.length < 2 || known.some((v) => v % 1)) return read
  const middle = known.sort((a, b) => a - b)[known.length >> 1]
  return read.map((n, i) =>
    n && unclear.test(bare(cells[i])) && n.value % 1 && middle > Math.abs(n.value) * Math.sqrt(1000)
      ? { ...n, value: Math.round(n.value * 1000) }
      : n,
  )
}

export const graded = ['maturity', 'target', 'importance', 'advantage', 'risk', 'partner']

/**
 * The values of one column or one property. All of them are text at the start. Most of them must be numbers
 * before the column holds numbers.
 */
export function values(
  name: string,
  cells: readonly string[],
  mark: Decimal = markOf(cells),
  note?: (message: string) => void,
  /** The capability of each cell, for the notes. */
  who?: (row: number) => string | undefined,
): unknown[] {
  const at = (i: number) => {
    const name = who?.(i)
    return name ? ' (' + name + ')' : ''
  }
  const keep = cells.map((v) => v || undefined)
  // An id is a name, not a number: 1.10 is not the same as 1.1.
  // The same is true for a colour such as 112233.
  if ([...idNames, ...parentNames, ...colourNames].includes(plain(name)) || rank(name)) return keep
  const grade = graded.includes(guessRole(name, undefined) ?? '')
  const first = cells.map((v) => {
    if (!v) return undefined
    const found = amount(v, mark)
    const step = found || !grade || blank.test(v) ? undefined : level.exec(v)
    return step ? { value: Number(step[1].replace(',', '.')), size: 1 } : found
  })
  const read = grade ? first : thousands(cells, first)
  const numbers = read.filter((n) => n !== undefined)
  const lost = cells.flatMap((v, i) => (v && !read[i] ? [i] : []))
  const other = lost.map((i) => cells[i])
  const words = other.filter((v) => !blank.test(v))
  if (!numbers.length || numbers.length < 1.5 * words.length) return keep
  if (other.length)
    note?.(
      name +
        ': ' +
        (other.length === 1 ? 'one value is not a number' : other.length + ' values are not numbers') +
        ', and CapViz leaves ' +
        (other.length === 1 ? 'it' : 'them') +
        ' empty: ' +
        (lost.length < 4
          ? lost.map((i) => cells[i] + at(i)).join(', ')
          : [...new Set(other)].slice(0, 4).join(', ')),
    )
  // One example of each kind is sufficient.
  for (const kind of [unclear, nearly]) {
    const doubt = cells.findIndex((v, i) => read[i] && kind.test(v))
    if (doubt >= 0) note?.(name + ': ' + cells[doubt] + ' is read as ' + read[doubt]!.value + at(doubt))
  }
  // Amounts such as 5m and 500k get one size.
  const least = numbers.reduce((a, q) => Math.min(a, q.size), Infinity)
  if (least > 1)
    note?.(name + ': the numbers are in ' + { 1e3: 'thousands', 1e6: 'millions', 1e9: 'billions' }[least])
  return read.map((q) => q && Number(((q.value * q.size) / least).toPrecision(12)))
}

export interface TableOptions {
  /** The name of the model. */
  name?: string
  /** The columns that hold the levels, from the top down. */
  levels?: readonly string[]
  id?: string
  parent?: string
  /** The column with the name, for a table with a parent column. */
  label?: string
  /** The column with the number of the level, for a table with its rows in the order of the tree. */
  outline?: string
  /** True when the ids hold the tree: `1.2` is below `1`. */
  coded?: boolean
}

/** A column that holds a list, such as the systems of a capability. */
export interface ListColumn {
  id: string
  label: string
  role?: string
}
/** What a file says about its columns, so that nothing has to come from the names. */
export interface KnownColumns {
  measures: Readonly<Record<string, MeasureInput>>
  lists: ReadonlyMap<string, ListColumn>
  /** The columns with other capabilities: those that the row needs, or those that it feeds. */
  links?: ReadonlyMap<string, 'needs' | 'feeds'>
}

export const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'item'

const idNames = ['id', 'key', 'code', 'ref', 'reference', 'capabilityid', 'capabilitycode', 'capabilityref']
const parentNames = [
  'parent',
  'parentid',
  'parentcode',
  'parentcapability',
  'parentname',
  'parentcapabilityid',
  'overordnet',
  'übergeordnet',
]
const labelNames = ['name', 'capability', 'capabilityname', 'businesscapability', 'title']
const outlineNames = [
  'level',
  'lvl',
  'depth',
  'tier',
  'capabilitylevel',
  'hierarchylevel',
  'levelnumber',
  'levelno',
  'outlinelevel',
  'niveau',
  'ebene',
  'nivå',
]
const colourNames = ['color', 'colour', 'domaincolor', 'domaincolour', 'colorofdomain', 'colourofdomain']
const pathNames = ['path', 'fullpath', 'fullname']
const above =
  /^(business|core|main|top|capability|forretnings?|geschäfts)?(domain|area|category|function|domæne|område|kategori|funktion|domäne|bereich|kategorie)(name|navn)?$/
const middle =
  /^(sub|business|capability|under)?(group|subdomain|subarea|subfunction|domain|domæne|område|gruppe)(name|navn)?$/
const itself =
  /^(business|core|forretnings?|geschäfts)?(capability|capabilities|kapabilitet|kapabiliteter|kapacitet|fähigkeit|förmåga|kompetence)(name|navn)?$/
const below =
  /^(?:sub|under|deel|sous|teil)+(?:business|forretnings)?(?:capabilit(?:y|ies)|kapabilitet|fähigkeit|förmåga|evne|capaciteit|capacité|capacidad)(?:name|navn)?$/
/** The same words in Swedish, Norwegian, Dutch, French and Spanish, from the top level down. */
const abroad: readonly RegExp[] = [
  /^(?:huvud|hoved|hoofd|affärs|verksamhets)?(?:domän|domene|domein|domaine|dominio|område|gebied|área|kategori|categorie|catégorie|categoría)$/,
  /^(?:grupp|groep|groupe|grupo|under(?:område|domene|domän)|del(?:område|domän)|subdomein|deelgebied|deeldomein|sousdomaine|subdominio|subárea)$/,
  /^(?:affärs|verksamhets|bedrijfs|virksomhets|forretnings)?(?:förmåga|förmågor|kapabilitet|kapabiliteter|evne|evner|capaciteit|capaciteiten|bekwaamheid|vermogen|capability)$|^capacités?(?:métier)?$|^capacidad(?:es)?(?:denegocio)?$/,
]
/** How deep a column stands in the tree, by its name. 0 is a column with something else. */
function rank(column: string): number {
  const p = plain(column)
  if (['name', 'navn'].includes(p)) return 5
  return below.test(p)
    ? 4
    : itself.test(p)
      ? 3
      : above.test(p)
        ? 1
        : middle.test(p)
          ? 2
          : abroad.findIndex((words) => words.test(p)) + 1
}
/** The number in a name such as `L2`, `Level 2 capability` or `Capability (L2)`. */
function numbered(column: string): number {
  const m = /(?:^|[^\p{L}])(?:l|level|lvl|tier|niveau|ebene|stufe|nivå)[\s_-]*(\d)(?!\d)/iu.exec(column)
  const near =
    m ??
    /^(?:business)?(?:capability)?(?:level|lvl|tier|niveau|ebene|stufe|nivå|l)(\d)(?!\d)/i.exec(
      plain(column),
    )
  if (!near) return NaN
  const rest = (m ? column : plain(column)).replace(near[0], ' ')
  return !plain(rest) || rank(rest) ? Number(near[1]) : NaN
}
export const prose =
  /^(short|shortname|description|beskrivelse|beschreibung|definition|comments?|notes?|remarks?|title)$/
/** Words for a role that the list of roles does not have, also in the languages near this one. */
const roleWords: readonly [RegExp, string][] = [
  [/bedeutung|relevanz|kritikalit|betydning|væsentlighed|strategic value|business impact/i, 'importance'],
  [
    /^(?:viktighet|betydelse|prioriter?ing|belang|prioriteit|importance|importancia|prioridad|priorité)$/i,
    'importance',
  ],
  [/risiko|^risico$|^risque$|^riesgo$/i, 'risk'],
  [/mitarbeiter|ansatte|^vzä$|^(?:anställda|årsverk|medewerkers|effectifs?|empleados)$/i, 'people'],
  [/^(?:mål|doel|streef|objectif|objetivo)[\s-]?(?:mognad|modenhet|volwassenheid|niveau|nivå)$/i, 'target'],
  [/mognad|modenhet|volwassenheid|^maturité(?!\p{L})|^madurez\b/iu, 'maturity'],
  [/^(?:års|drifts?)?kostnad(?:er)?\b|^coûts?(?![\p{L}])|^costos?\b|^costes?\b/iu, 'cost'],
]
/** The role that the name of a column tells. */
export const roleWord = (c: string): string | undefined =>
  guessRole(c, undefined) ?? roleWords.find(([words]) => words.test(c))?.[1]

export const ident =
  /(^|[^\p{L}])(cent(?:re|er)|kostenstelle|omkostningssted|account|konto|phone|telefon|zip|postcode|post code|code|nummer|nr|no|id)\.?$/iu
export const comment =
  /(comments?|remarks?|notes?|kommentar(?:er|e)?|bemærkning(?:er)?|bemerkung(?:en)?|notiz(?:en)?|rationale|reason|explanation|evidence|begrundelse|begründung|url|link|e-?mail|source|kilde|quelle)$/i
/** Words for one person at the end of the name of a column, also when a role stands before it: `Risk owner`. */
const oneName =
  /(^|[\s_-])(owners?|leads?|managers?|responsible|sponsors?|stewards?|contacts?|heads?|smes?|ejere?|leder|ansvarlige?|verantwortlicher?|leiter|eigentümer|inhaber|accountable|ansvarige?|ägare|eiere?|eigenaar|eigenaren|verantwoordelijken?|responsables?|propriétaires?|propietarios?|dueños?)$|^owned by$/i
/** The same in more words: `Accountable person`, `Owner's name`, `Who answers for it`. */
const inWords = [
  /(^|[\s_-])(accountable|responsible|answerable|owning|ansvarlige?|ansvarige?|verantwortliche[nrs]?|zuständige[nrs]?)\s+(person|people|party|role|executive|exec|manager|director|leader|officer|unit|team|department|area|function|chef|leder|enhed|afdeling|stelle|einheit|abteilung|bereich)s?$/iu,
  /(^|[\s_-])owner(['’]?s)?\s+(name|unit|team|department)$/iu,
  /^who\s+(owns?|answers?|runs?|leads?|manages?|heads?|decides?|looks\s+after|takes\s+care|(is|are)\s+(the\s+)?(owners?|accountable|responsible|answerable|in\s+charge))(?!\p{L})/iu,
  /^(hvem|wer|vem)\s+(ejer|eier|äger|leder|leitet|ansvarar|verantwortet|svarer\s+for|har\s+ansvaret?|(er|är|ist)\s+(ansvarlig|ansvarig|verantwortlich|zuständig))(?!\p{L})/iu,
]
/** True for the name of a column that tells who answers for something. */
export const personal = {
  test: (name: string) => oneName.test(name) || inWords.some((words) => words.test(name)),
}
/** True for a column that no level can be: a value, a person, a code or a comment. */
const notLevel = (c: string) => other(c) || personal.test(c) || ident.test(c) || comment.test(c)
/** A column that holds something about a capability, and not a name in the tree. */
const other = (c: string) => {
  const p = plain(c)
  return (
    [...idNames, ...parentNames, ...outlineNames, ...pathNames, ...needs].includes(p) ||
    prose.test(p) ||
    !!roleWord(c) ||
    !!setRole(c)
  )
}
export const isHeading = (c: string) => !!c && (rank(c) > 0 || !Number.isNaN(numbered(c)) || other(c))

/** What a column is for, from its name. Without a result, the column is an attribute. */
export function columnKind(
  name: string,
): 'level' | 'id' | 'parent' | 'needs' | 'measure' | 'set' | undefined {
  const n = plain(name)
  if (rank(name) || labelNames.includes(n) || !Number.isNaN(numbered(name))) return 'level'
  if (idNames.includes(n)) return 'id'
  if (parentNames.includes(n)) return 'parent'
  if (needs.includes(n)) return 'needs'
  if (setNames.includes(n)) return 'set'
  if (roleWord(name)) return 'measure'
  return setRole(name) ? 'set' : undefined
}

/** The number of a level, such as 2, `2`, `L2` or `Level 2`. */
export const depthOf = (v: unknown) =>
  Number(/^(?:level|lvl|tier|l)?\s*(\d)$/i.exec(String(v ?? '').trim())?.[1] ?? NaN)

/** The key of an id in a tree of numbers. In some lists, `1.0` is the parent of `1.1`. */
export const codeOf = (v: unknown) => String(v ?? '').replace(/(\.0+)+$/, '')
export const upper = (code: string) => code.replace(/[.\-/_]?[^.\-/_]+$/, '')

/** The names of the tree for each row. A sheet often leaves a cell empty when it repeats the cell above it. */
function pathsOf(rows: readonly Row[], levels: readonly string[]): (string[] | undefined)[] {
  let last: string[] = []
  return rows.map((r) => {
    const cells = levels.map((c) => (r[c] === undefined ? '' : String(r[c])))
    const deepest = cells.reduce((d, v, i) => (v ? i : d), -1)
    if (deepest < 0) return undefined
    const first = cells.findIndex(Boolean)
    for (let i = 0; i < first; i++) cells[i] = last[i] ?? ''
    last = cells.slice(0, deepest + 1)
    return last.filter(Boolean)
  })
}
/** The number of capabilities that some columns give. */
export function sizeOf(rows: readonly Row[], levels: readonly string[]): number {
  const all = new Set<string>()
  for (const path of pathsOf(rows, levels))
    path?.forEach((_, i) => all.add(path.slice(0, i + 1).join('\n')))
  return all.size
}
/** The number of rows that have the same names as another row. */
const repeats = (rows: readonly Row[], levels: readonly string[]) => {
  const paths = pathsOf(rows, levels).filter((p) => p !== undefined)
  return paths.length - new Set(paths.map((p) => p.join('\n'))).size
}

/** A number with a unit, such as `€ 0.28m`. */
const sum = /^\D{0,2}\d[\d.,\s]*\p{L}{0,4}\.?$/u
/** True for a text that can be the name of a capability. A number, a date and a sentence are not. */
const canName = (text: string) =>
  /\p{L}/u.test(text) && text.length <= 80 && !sum.test(text) && !momentOf(text)
/** True for a column with names. It can have some empty cells, or be empty in most rows. */
const hasNames = (rows: readonly Row[], c: string) => {
  const cells = rows.flatMap((r) => (r[c] === undefined ? [] : [String(r[c])]))
  return cells.length > 0 && cells.filter(canName).length >= cells.length * 0.9
}

export const mayBeLevel = (rows: readonly Row[], c: string) => !notLevel(c) && hasNames(rows, c)

/**
 * How well a column fits below the levels. `sure` is for names that each stand in one place. With `maybe`, the same
 * words come back in different places, as persons do, so a person must tell what they are.
 */
export function fitBelow(
  rows: readonly Row[],
  levels: readonly string[],
  c: string,
): 'sure' | 'maybe' | undefined {
  if (!levels.length || !hasNames(rows, c)) return undefined
  const count = new Map<string, number>()
  const found: { path: string; name: string; alone: boolean }[] = []
  let last: string[] = []
  let inside = 0
  for (const r of rows) {
    const cells = levels.map((l) => (r[l] === undefined ? '' : String(r[l])))
    const name = r[c] === undefined ? '' : String(r[c])
    const first = cells.findIndex(Boolean)
    if (first < 0 && !name) continue
    if (first < 0) cells.splice(0, cells.length, ...last)
    else {
      for (let i = 0; i < first; i++) cells[i] = last[i] ?? ''
      last = [...cells]
    }
    const path = cells.join('\n')
    count.set(path, (count.get(path) ?? 0) + 1)
    if (!name) continue
    found.push({ path, name, alone: first < 0 })
    if (cells.at(-1)) inside++
  }
  // Without this column, its rows have the same names as other rows, or no name.
  const lower = found.filter((f) => f.alone || count.get(f.path)! > 1).length
  if (inside < found.length * 0.9 || lower < found.length * 0.5) return undefined
  const names = new Set(found.map((f) => f.name)).size
  return new Set(found.map((f) => f.path + '\n' + f.name)).size <= names * 1.5 ? 'sure' : 'maybe'
}

/** The names of a domain stand together and come again. The names of the persons at the left of it do not. */
function inBlocks(rows: readonly Row[], c: string): boolean {
  const cells = rows.flatMap((r) => (r[c] === undefined ? [] : [String(r[c])]))
  const own = new Set(cells).size
  return own < cells.length && cells.filter((v, i) => v !== cells[i - 1]).length <= own * 1.2
}

/** The levels of a table when no heading names one: from the left, as long as the names stand in one place each. */
function guessLevels(rows: readonly Row[], columns: readonly string[]): string[] {
  const names = [...columns]
  const start = names.findIndex((c) => inBlocks(rows, c))
  const levels = names.splice(0, Math.max(0, start) + 1).slice(-1)
  for (const c of names) {
    if (levels.length === 5) break
    if (fitBelow(rows, levels, c) === 'sure') levels.push(c)
  }
  return levels
}

/** Find the columns that describe the tree. */
export function detectColumns(rows: readonly Row[]): TableOptions {
  const columns = Object.keys(rows[0] ?? {})
  const match = (words: readonly string[]) =>
    words.map((w) => columns.find((c) => plain(c) === w)).find((c) => c !== undefined)
  const parent = match(parentNames)
  const label = match(labelNames) ?? columns.find((c) => c !== parent && rank(c) === 3)
  const id = match(idNames)
  if (parent && label) return { id, parent, label }
  let levels = columns.filter((c) => !Number.isNaN(numbered(c))).sort((a, b) => numbered(a) - numbered(b))
  // Only the last heading can have a number: `Domain`, `Group`, `Capability`, `Level 4`.
  if (levels.length && numbered(levels[0]) > 1) {
    const words = columns.slice(0, columns.indexOf(levels[0])).filter((c) => !levels.includes(c) && rank(c))
    levels.unshift(...words.slice(0, numbered(levels[0]) - 1))
  }
  if (!levels.length) {
    levels = columns.filter((c) => rank(c))
    // A group after the capability is only a level when no level stands before the capability.
    const own = levels.findIndex((c) => rank(c) >= 3)
    if (own > 0 && levels.slice(0, own).some((c) => rank(c) < 3))
      levels = levels.filter((c, i) => i <= own || rank(c) >= 3)
    if (own >= 0) levels.sort((a, b) => Math.max(2, rank(a)) - Math.max(2, rank(b)))
    if (label && levels.length < 2) {
      // One column has all names, so another column can tell the tree.
      const coded = (c: string) => {
        const codes = new Set(rows.map((r) => codeOf(r[c])))
        const deep = [...codes].filter(upper)
        return deep.length > 0 && deep.filter((x) => codes.has(upper(x))).length > deep.length / 2
      }
      if (id && coded(id)) return { id, label, coded: true }
      // `No.` or `#` with 1, 1.1 and 1.1.1 also tells the tree. Each row has a code of its own.
      const own = id
        ? undefined
        : columns.find(
            (c) =>
              c !== label &&
              rows.every((r) => r[c] === undefined || /^\w+([.\-/_]\w+)*\.?$/.test(String(r[c]))) &&
              new Set(rows.map((r) => String(r[c]))).size > rows.length * 0.8 &&
              coded(c),
          )
      if (own) return { id: own, label, coded: true }
      const outline = match(outlineNames)
      if (outline) {
        const depths = rows.map((r) => depthOf(r[outline]))
        const wrong = depths.filter((d, i) => !(d >= depths[0] && (i === 0 || d <= depths[i - 1] + 1)))
        // Some rows can jump over a level, or have no number.
        if (wrong.length <= depths.length * 0.05 && new Set(depths).size > 1) return { id, label, outline }
      }
      if (!levels.length) levels = [label]
      // `Theme` at the left of `Capability`, with the same word in the rows of one part, is the level above it.
      const left = columns[columns.indexOf(levels[0]) - 1]
      if (levels.length === 1 && left && !notLevel(left)) {
        if (hasNames(rows, left) && inBlocks(rows, left) && fitBelow(rows, [left], levels[0]) === 'sure')
          levels = [left, ...levels]
      }
    }
  }
  if (!levels.length)
    levels = guessLevels(
      rows,
      columns.filter((c) => mayBeLevel(rows, c)),
    )
  // A list of projects or systems can be the only list that there is.
  if (!levels.length)
    levels = guessLevels(
      rows,
      columns.filter((c) => hasNames(rows, c)),
    )
  if (!levels.length) levels = columns.filter((c) => typeof rows[0][c] === 'string').slice(0, 3)
  // The next column can be one more level, also when only some branches have it.
  for (;;) {
    const next = columns[columns.indexOf(levels.at(-1)!) + 1]
    if (!next || levels.includes(next) || notLevel(next) || fitBelow(rows, levels, next) !== 'sure') break
    levels = [...levels, next]
  }
  // Many rows with the same names show that the column with the capability has a name that is not known.
  const same = repeats(rows, levels)
  if (same > rows.length * 0.2) {
    const [best] = columns
      .filter((c) => !levels.includes(c) && !notLevel(c) && fitBelow(rows, levels, c) === 'sure')
      .map((c) => ({ c, left: repeats(rows, [...levels, c]) }))
      .sort((a, b) => a.left - b.left)
    if (best && best.left <= same * 0.2) levels = [...levels, best.c]
  }
  return { id, levels }
}

type Draft = Omit<CapabilityInput, 'children'> & { id: string; name: string; children?: Draft[] }

/**
 * Take the unit out of the name of a column with numbers: `Cost (million euro)` or `Maturity (1-5)`.
 * Without this, the role of the column is not clear from its name.
 */
export function readUnits(rows: readonly Row[]) {
  const names = Object.keys(rows[0])
  const measures: Record<string, MeasureInput> = {}
  const renamed = new Map<string, string>()
  for (const name of names) {
    const m = /^(.+?)\s*[([]([^()[\]]+)[)\]]$/.exec(name)
    if (!m) continue
    // `as-is` and `to-be` are no units, so `Maturity (as-is, 1-5)` is the maturity on a scale from 1 to 5.
    const parts = m[2].split(/\s*[,;]\s*/)
    const goal = parts.find((p) => /^(?:to[- ]?be|target|future|desired)$/i.test(p))
    const own = goal ? `${m[1]} (${goal})` : m[1]
    if (names.includes(own) || Object.hasOwn(measures, own) || own === '__proto__') continue
    const cells = rows.map((r) => r[name]).filter((v) => v !== undefined)
    if (!cells.length || cells.some((v) => typeof v !== 'number')) continue
    let domain: [number, number] | undefined
    const unit = parts.filter((p) => {
      const scale = /^(\d+)\s*(?:-|–|to|\.\.)\s*(\d+)$/.exec(p)
      if (scale && Number(scale[1]) < Number(scale[2])) {
        domain = [Number(scale[1]), Number(scale[2])]
        return false
      }
      return p !== goal && !/^(?:as[- ]?is|current|now|today)$/i.test(p)
    })
    renamed.set(name, own)
    measures[own] = { ...(domain && { domain }), ...(unit.length && { unit: unit.join(', ') }) }
  }
  if (!renamed.size) return { rows, measures }
  const rename = (r: Row) => Object.fromEntries(Object.entries(r).map(([k, v]) => [renamed.get(k) ?? k, v]))
  return { rows: rows.map(rename), measures }
}

/** Names that are a question. They tell the role, but they do not fit in the text of a picture. */
const asked: readonly [RegExp, string, string][] = [
  [/^how (?:good|well|mature|strong|capable)\b.*\b(?:should|must|want|need)\b/i, 'target', 'Target'],
  [/^how (?:good|well|mature|strong|capable)\b/i, 'maturity', 'Maturity'],
  [/^how (?:important|critical|strategic|vital)\b/i, 'importance', 'Importance'],
  [/^how (?:expensive\b|much\b.*\b(?:cost|costs|spend|pay)\b)/i, 'cost', 'Cost'],
  [/^how many (?:people|persons|employees|staff)\b/i, 'people', 'People'],
]
const years = /\bnext year\b|\bin (?:\d+|two|three|four|five|ten|some|a few) years\b/i
/** True for a name about a later year, such as `Maturity 2030`. A grade for that year is a target. */
export const isLater = (name: string) =>
  years.test(name) || (name.match(/\b20\d\d\b/g) ?? []).some((y) => Number(y) > new Date().getFullYear())
/** The role and the short name of a question, such as `How good today`. */
export function questionOf(name: string): { role: string; label: string } | undefined {
  const [, role, label] = asked.find(([words]) => words.test(name)) ?? []
  if (!role) return undefined
  return role === 'maturity' && isLater(name)
    ? { role: 'target', label: 'Target' }
    : { role, label: label! }
}
const currency =
  /^(?:k|t|m|mn|mio\.?|million|millions|thousand|bn|billion)?\s*(?:of\s+)?(?:€|\$|£|¥|euros?|dollars?|pounds?|kroner|kr\.?|eur|usd|gbp|dkk|sek|nok|chf)$/i
export const earned =
  /revenue|income|sales|turnover|profit|margin|benefit|saving|value|price|omsætning|indtægt|umsatz|ertrag|gewinn/i

/** The roles that a name does not say, but a question or an amount of money does. A role that a column has stays. */
function roles(rows: readonly Row[], measures: Record<string, MeasureInput>) {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const numbers = names.filter((n) => {
    const cells = rows.map((r) => r[n]).filter((v) => v !== undefined)
    return cells.length > 0 && cells.every((v) => typeof v === 'number') && columnKind(n) === undefined
  })
  const taken = new Set(names.map((n) => measures[n]?.role ?? guessRole(n, undefined)))
  const add = (name: string, role: string, label?: string) => {
    if (taken.has(role)) return
    taken.add(role)
    measures[name] = { ...measures[name], role, ...(label && { label }) }
  }
  for (const name of numbers) {
    const question = questionOf(name)
    if (question) add(name, question.role, question.label)
  }
  const money = numbers.filter(
    (n) => !measures[n]?.role && currency.test(measures[n]?.unit?.trim() ?? '') && !earned.test(n),
  )
  if (money.length === 1) add(money[0], 'cost')
  return measures
}

/** Make a model from rows, such as a sheet that a person pasted. All other columns become attributes. */
export function fromTable(
  given: readonly Row[],
  { note, columns, placed, ...options }: TableOptions & TableNotes = {},
  known?: KnownColumns,
): ModelInput {
  if (!given.length) throw new ModelError('empty-table', 'The table has no rows')
  // The columns that are known have their names and their units already.
  const { rows, measures: units } = known ? { rows: given, measures: {} } : readUnits(given)
  const measures = { ...roles(rows, units), ...known?.measures }
  const about = {
    ...(options.name ? { name: options.name } : {}),
    ...(Object.keys(measures).length ? { measures } : {}),
  }
  const own = options.levels || options.parent || options.outline || options.coded
  const cols = own ? options : { ...detectColumns(rows), ...options }
  columns?.(Object.keys(rows[0]), cols)
  const roots: Draft[] = []
  const used = new Set<string>()
  const unique = (base: string) => {
    let id = base
    for (let i = 2; used.has(id); i++) id = base + '-' + i
    used.add(id)
    return id
  }
  const issues: Issue[] = []
  // Without a function that listens, the sentence is in the issues of the atlas.
  const say =
    note ?? ((message: string) => void issues.push({ code: 'repeated-row', severity: 'warning', message }))
  /** The id in a row. When another row has it, the capability gets a new one, and the user hears about it. */
  const ownId = (base: string, name: string) => {
    const id = unique(base)
    if (id !== base)
      issues.push({
        code: 'duplicate-id',
        severity: 'warning',
        id,
        message: 'Two rows have the ID ' + base + '. CapViz uses ' + id + ' for ' + name,
      })
    return id
  }
  if (cols.parent || cols.outline || cols.coded) {
    const label = cols.label ?? 'name'
    const nodes = new Map<string, Draft>()
    /** The rows with each name. */
    const names = new Map<string, number[]>()
    const made = rows.map((r, i) => {
      const { [label]: name, ...rest } = r
      const code = cols.id && r[cols.id]
      const id =
        code === undefined ? unique(slug(String(name ?? ''))) : ownId(String(code), String(name ?? code))
      if (cols.id) delete rest[cols.id]
      if (cols.parent) delete rest[cols.parent]
      if (cols.outline) delete rest[cols.outline]
      const n: Draft = { ...clean(rest), id, name: String(name ?? id) }
      nodes.set(id, n)
      const same = names.get(n.name)
      if (same) same.push(i)
      else names.set(n.name, [i])
      return n
    })
    const codes = new Map(cols.coded && cols.id ? rows.map((r, i) => [codeOf(r[cols.id!]), made[i]]) : [])
    const open: Draft[] = []
    const unclear = new Set<string>()
    /** The parent with this name. When some rows have it, the last one above the row is the most likely one. */
    const byParent = (name: string, i: number): Draft | undefined => {
      const same = names.get(name)
      if (!same) return undefined
      // The numbers of the rows go up, so the search can halve the list at each step.
      let above = 0
      for (let end = same.length; above < end; ) {
        const middle = (above + end) >> 1
        if (same[middle] < i) above = middle + 1
        else end = middle
      }
      const own = same[above] === i
      const others = same.length - (own ? 1 : 0)
      if (others > 1 && !unclear.has(name)) {
        unclear.add(name)
        issues.push({
          code: 'ambiguous-name',
          severity: 'warning',
          id: made[same[own && !above ? 1 : 0]].id,
          message:
            others +
            ' capabilities have the name ' +
            name +
            ', and it is also the parent of other rows. CapViz uses the last one above each row. To choose, ' +
            'give the capabilities an ID',
        })
      }
      return made[same[above ? above - 1 : own && others ? 1 : 0]]
    }
    const parentOf = (r: Row, i: number): Draft | undefined => {
      if (cols.coded) {
        for (let c = upper(codeOf(r[cols.id!])); c; c = upper(c)) if (codes.has(c)) return codes.get(c)
        return undefined
      }
      if (cols.outline) {
        const depth = depthOf(r[cols.outline]) || 1
        open[depth] = made[i]
        open.length = depth + 1
        return open.slice(0, depth).filter(Boolean).pop()
      }
      const p = r[cols.parent!]
      if (p === undefined) return undefined
      const found = (cols.id && nodes.get(String(p))) ?? byParent(String(p), i) ?? nodes.get(String(p))
      if (found) return found
      throw new ModelError(
        'unknown-parent',
        made[i].name + ' has the parent ' + p + ', which is not in the table',
        made[i].id,
      )
    }
    rows.forEach((r, i) => {
      const parent = parentOf(r, i)
      if (parent) (parent.children ??= []).push(made[i])
      else roots.push(made[i])
    })
    let count = 0
    const walk = (n: Draft) => {
      count++
      n.children?.forEach(walk)
    }
    roots.forEach(walk)
    if (count !== made.length)
      throw new ModelError('parent-loop', 'Some capabilities are their own ancestor')
    placed?.(made.map((n) => n.id))
    dropRepeats(roots)
    liftColours(roots)
    return withLists({ ...about, roots, ...(issues.length ? { issues } : {}) }, known, !!cols.id)
  }
  const levels = cols.levels ?? []
  if (!levels.length) throw new ModelError('no-levels', 'The table has no column with capability names')
  const paths = pathsOf(rows, levels)
  const filled = new Set<Draft>()
  const made: (Draft | undefined)[] = []
  /** Capabilities in more than one row: with different values, and without. */
  const differ = new Map<Draft, string>()
  const again = new Map<Draft, string>()
  for (const [y, r] of rows.entries()) {
    const path = paths[y]
    made.push(undefined)
    if (!path) continue
    let list = roots
    let node: Draft | undefined
    const id = cols.id && r[cols.id] !== undefined ? String(r[cols.id]) : ''
    for (const [i, name] of path.entries()) {
      // The latest one, because the rows below a capability come after it.
      node = list.filter((n) => n.name === name).pop()
      // Two capabilities with the same name in the same place are different when their ids are different.
      if (node?.id && id && node.id !== id && i === path.length - 1) node = undefined
      if (!node) {
        node = { id: '', name }
        list.push(node)
      }
      list = node.children ??= []
    }
    const rest = { ...r }
    for (const c of levels) delete rest[c]
    if (cols.id) delete rest[cols.id]
    if (id && node!.id !== id) node!.id = ownId(id, node!.name)
    const own = Object.entries(clean(rest))
    const before = node as unknown as Row
    let more = false
    for (const [k, v] of own) {
      const old = Object.hasOwn(before, k) ? before[k] : undefined
      const differs = old !== undefined && old !== v
      // A sheet can have one row for each system of a capability. Then the names come together.
      if (differs && typeof old === 'string' && (needs.includes(plain(k)) || setRole(k))) {
        more = true
        before[k] = old.split('; ').includes(String(v)) ? old : old + '; ' + String(v)
      } else {
        if (differs) differ.set(node!, path.join(' / '))
        before[k] = v
      }
    }
    if (filled.has(node!) && !more) again.set(node!, path.join(' / '))
    filled.add(node!)
    made[y] = node
  }
  for (const node of differ.keys()) again.delete(node)
  const tell = (found: ReadonlyMap<Draft, string>, what: string) => {
    if (!found.size) return
    const names = [...found.values()].slice(0, 3).join(', ')
    const rest = found.size > 3 ? ' and ' + (found.size - 3) + ' more' : ''
    say(
      names +
        rest +
        (found.size === 1 ? ' is' : ' are') +
        ' in more than one row' +
        what +
        '. Give each capability its own name or its own ID, if these are different capabilities',
    )
  }
  tell(differ, ' with different values. The last value stays')
  tell(again, '. CapViz makes one capability of these rows')
  const finish = (n: Draft, prefix: string) => {
    if (!n.id) n.id = unique(used.has(slug(n.name)) && prefix ? prefix + '-' + slug(n.name) : slug(n.name))
    if (!n.children?.length) delete n.children
    n.children?.forEach((c) => finish(c, n.id))
  }
  roots.forEach((r) => finish(r, ''))
  placed?.(made.map((n) => n?.id))
  dropRepeats(roots)
  liftColours(roots)
  return withLists({ ...about, roots, ...(issues.length ? { issues } : {}) }, known, !!cols.id)
}

/**
 * Remove a column that only repeats the tree: the number of the level, the names of the levels, or the path.
 * Many lists have such columns for filters. Without this, a view takes `Level` for a maturity.
 */
function dropRepeats(roots: readonly Draft[]) {
  const same = new Map<string, boolean>()
  const each = (check: (n: Draft, path: readonly string[]) => void) => {
    const visit = (n: Draft, above: readonly string[]) => {
      const path = [...above, n.name]
      check(n, path)
      n.children?.forEach((c) => visit(c, path))
    }
    roots.forEach((r) => visit(r, []))
  }
  each((n, path) => {
    for (const [key, v] of Object.entries(n)) {
      if (['id', 'name', 'children'].includes(key) || same.get(key) === false) continue
      const word = plain(key)
      const at = numbered(key)
      const repeats = at
        ? String(v) === path[at - 1]
        : outlineNames.includes(word)
          ? depthOf(v) === path.length
          : pathNames.includes(word) && plain(String(v)).endsWith(plain(path.join(''))) && path.length > 0
      same.set(key, repeats)
    }
  })
  const gone = [...same].filter(([, repeats]) => repeats).map(([key]) => key)
  if (gone.length)
    each((n) => {
      for (const key of gone) delete (n as Record<string, unknown>)[key]
    })
}

/**
 * A list with one row for each capability has no row for a domain, so each row repeats the colour of its domain.
 * When all rows of each domain agree, the colour goes to the domain. Else it is a fact about the capabilities.
 */
function liftColours(roots: readonly Draft[]) {
  const domains = roots.length === 1 ? (roots[0].children ?? []) : roots
  const inside = (n: Draft): Draft[] =>
    (n.children ?? []).flatMap((c) => [...(c.color === undefined ? [] : [c]), ...inside(c)])
  const found = domains.map((d) => ({ d, own: inside(d) }))
  const agree = found.every(({ d, own }) => {
    const all = new Set([...(d.color === undefined ? [] : [d]), ...own].map((n) => colorOf(n.color)))
    return all.size < 2 && !all.has(undefined)
  })
  if (!agree || found.every(({ own }) => own.length < 2)) return
  for (const { d, own } of found) {
    if (own.length) d.color = own[0].color
    for (const n of own) delete n.color
  }
}

/** The names that a capability uses for a text of its own, such as `Short name`. */
const ownName = (column: string) => {
  const p = plain(column)
  return p === 'shortname' ? 'short' : colourNames.includes(p) ? 'color' : column
}

/** The attributes of a row, without the words that a capability uses for itself. */
export function clean(row: Row): Row {
  const about = ['description', 'definition'].flatMap((w) =>
    Object.keys(row).filter((k) => plain(k) === w),
  )[0]
  return Object.fromEntries(
    Object.entries(row)
      .filter(([k, v]) => v !== undefined && !['id', 'name', 'children', '__proto__'].includes(k))
      .map(([k, v]) => [k === about ? 'description' : ownName(k), v]),
  )
}

export const needs = [
  'needs',
  'dependson',
  'dependencies',
  'dependency',
  'requires',
  'uses',
  'suppliedby',
  'inputfrom',
]
export const setRole = (key: string) =>
  [key, key + 's', key + 'es'].map((w) => guessRole(w, undefined, setRoles)).find(Boolean)

/** `Owner` becomes `Owners`. A word of another language that stands for more than one keeps its form. */
export const listLabel = (key: string) =>
  !setRole(key) || /(s|ed|by)$/i.test(key) || guessRole(key, undefined, setRoles) ? key : key + 's'

/** The exact names of sets. `Goals` is one, but `Goal` with a number is a target. */
const setNames = Object.values(setRoles).flat()

const usual = /[;|\n]/
/** The parts between the commas. A comma in brackets, such as in `Cards (1,5 h)`, is not between two names. */
export function commas(text: string): string[] {
  const parts: string[] = []
  let depth = 0,
    start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth = Math.max(0, depth - 1)
    else if (text[i] === ',' && !depth) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  return depth ? text.split(',') : [...parts, text.slice(start)]
}
const numberAtEnd = /\(\d[^()]*\)$/

/**
 * True when a comma is the sign between two names in a column. Without a semicolon, it is when it gives names
 * that occur in more than one cell: `SAP, Salesforce` and `SAP` are two systems. `Search (1), Pay (2)` are two
 * steps, because each one has its number.
 */
function byComma(cells: readonly string[], role: string | undefined) {
  if (role === 'units' || cells.some((c) => usual.test(c))) return false
  const seen = new Map<string, number>()
  const split = cells.map((c) =>
    commas(c).map((p) => ({ text: p.trim(), key: plain(p.trim().replace(numberAtEnd, '')) })),
  )
  for (const parts of split)
    for (const p of new Set(parts.map((q) => q.key))) seen.set(p, (seen.get(p) ?? 0) + 1)
  return split.some(
    (parts) =>
      parts.length > 1 &&
      (parts.some((p) => p.key && seen.get(p.key)! > 1) || parts.every((p) => numberAtEnd.test(p.text))),
  )
}

const grade =
  /^(very |extremely )?(high|medium|moderate|low|critical|red|amber|yellow|green|yes|no|høj|mellem|lav|ja|nej|hoch|mittel|niedrig|nein)$/i
/** A column such as `Risks` can hold a grade for each capability, and not a list of names. */
const onlyGrades = (role: string | undefined, cells: readonly string[]) =>
  ['issues', 'risks', 'policies'].includes(role ?? '') && cells.every((c) => blank.test(c) || grade.test(c))

/**
 * True for a list of names in a column that CapViz does not know, such as `Countries`. A cell has more than one
 * name, and a name comes back in another cell. A text for a reader has no such names.
 */
function namesComeBack(key: string, cells: readonly string[]): boolean {
  if (prose.test(plain(key)) || !cells.some((c) => usual.test(c.trim()))) return false
  const seen = new Map<string, number>()
  for (const cell of cells)
    for (const name of new Set(parts(cell).map(plain))) seen.set(name, (seen.get(name) ?? 0) + 1)
  return (
    [...seen.values()].some((n) => n > 1) && cells.every((c) => parts(c).every((name) => name.length <= 60))
  )
}

interface Entry {
  name: string
  number?: number
  hours?: number
}
/** One entry of a cell, such as `Core banking` or `Payment initiation (4 h)`. */
export function entry(text: string): Entry {
  // Most entries have no number, and the search for one costs time in a long cell.
  const m = text.endsWith(')') && /^(.*?)\s*\((\d+(?:[.,]\d+)?)\s*([a-z]*)\)$/i.exec(text)
  if (!m) return { name: text }
  const unit = m[3].toLowerCase()
  const hours = unit.startsWith('d') ? 24 : unit.startsWith('w') ? 168 : unit.startsWith('m') ? 1 / 60 : 1
  return { name: m[1], number: Number(m[2].replace(',', '.')), hours }
}
const parts = (cell: unknown, split: (text: string) => string[] = (t) => t.split(usual)) =>
  split(String(cell))
    .map((s) => s.trim())
    .filter((s) => s && !blank.test(s))

/**
 * Change columns with lists into sets and links. A column such as `Owner`, `Systems` or `Journeys` holds
 * names with a semicolon between them. A column such as `Needs` holds other capabilities. A number in
 * brackets is the position in a journey, or the delay of a link. `coded` is true when the file has ids of its own.
 */
export function withLists(
  model: ModelInput & { roots: Draft[] },
  known?: KnownColumns,
  coded = true,
): ModelInput {
  const all: Draft[] = []
  const walk = (n: Draft) => {
    all.push(n)
    n.children?.forEach(walk)
  }
  model.roots.forEach(walk)
  const places = new Places(model.roots, coded)
  const issues: Issue[] = []
  const sets: Record<string, SetInput> = {}
  const links: LinkInput[] = []
  for (const key of new Set(all.flatMap((n) => Object.keys(n)))) {
    if (['id', 'name', 'short', 'description', 'children'].includes(key)) continue
    if (known && Object.hasOwn(known.measures, key)) continue
    const own = all.filter((n) => Object.hasOwn(n, key) && n[key] !== undefined)
    const list = known?.lists.get(key)
    if (!list && own.some((n) => typeof n[key] !== 'string')) continue
    const role = list ? list.role : setRole(key)
    const cells = own.map((n) => n[key] as string)
    const way = known?.links?.get(key) ?? (!list && needs.includes(plain(key)) ? 'needs' : undefined)
    if (way) {
      const comma = byComma(cells, role)
      for (const n of own)
        for (const text of parts(n[key]))
          for (const { name, id, number, hours } of suppliers(text, n.id, places, comma))
            links.push({
              from: way === 'needs' ? (id ?? name) : n.id,
              to: way === 'needs' ? n.id : (id ?? name),
              ...(number === undefined ? {} : { delay: number * hours! }),
            })
    } else {
      const clear = !!role && (setNames.includes(plain(key)) || !guessRole(key, undefined))
      if (!list && (clear ? onlyGrades(role, cells) : !namesComeBack(key, cells))) continue
      const split = list ? (t: string) => t.split(';') : byComma(cells, role) ? commas : undefined
      const items = new Map<string, { id: string; number: number }[]>()
      const read = own.map((n) => parts(n[key], split).map(entry))
      const forms = oneForm(read.flatMap((all) => all.map((e) => e.name)))
      own.forEach((n, i) => {
        const here = new Set<string>()
        for (const e of read[i]) {
          const name = forms.get(sameName(e.name))!
          // "Late data; late data" in one cell is one name.
          if (e.name !== name && here.has(name)) continue
          here.add(name)
          put(items, name, { id: n.id, number: e.number ?? i })
        }
      })
      issues.push(...withForms(key, read.flat(), forms))
      if (!list && split !== commas) issues.push(...withCommas(key, role, items))
      sets[list?.id ?? slug(key)] = {
        label: list?.label ?? listLabel(key),
        // An empty role tells that a view must not guess one.
        ...(role || list?.role === '' ? { role } : {}),
        items: [...items].map(([name, steps]) => ({
          id: slug(name),
          name,
          capabilities: steps.sort((a, b) => a.number - b.number).map((s) => s.id),
        })),
      }
    }
    for (const n of own) delete (n as Record<string, unknown>)[key]
  }
  const told = [...(model.issues ?? []), ...places.issues(), ...issues]
  return {
    ...model,
    ...(Object.keys(sets).length ? { sets } : {}),
    ...(links.length ? { links } : {}),
    ...(told.length ? { issues: told } : {}),
  }
}

/**
 * The capabilities that one entry of a column such as `Needs` names. A name can have a comma, and a comma can
 * also stand between two names. The names in the model tell which one it is.
 */
function suppliers(text: string, to: string, places: Places, comma: boolean): (Entry & { id?: string })[] {
  const look = (part: string) => {
    const whole = places.nearest(part, to)
    if (whole) return { name: part, id: whole }
    const e = entry(part)
    const id = e.number === undefined ? undefined : places.nearest(e.name, to)
    return id ? { ...e, id } : undefined
  }
  const whole = look(text)
  if (whole) return [whole]
  const pieces = text.split(',')
  const found: (Entry & { id?: string })[] = []
  for (let i = 0; i < pieces.length; ) {
    let next: (Entry & { id?: string }) | undefined
    // The longest name first, so that `Cards, wallets` stays one name. One more comma can be in its delay.
    let end = Math.min(pieces.length, i + places.commas + 2)
    if (!places.goesOn(pieces.slice(i, end))) end = i + 1
    for (; end > i; end--) {
      next = look(pieces.slice(i, end).join(',').trim())
      if (next) break
    }
    if (!next) end = i + 1
    const rest = pieces[i].trim()
    if (next) found.push(next)
    else if (rest && !blank.test(rest)) found.push(entry(rest))
    i = end
  }
  if (found.some((e) => e.id)) return found
  return comma ? parts(text, commas).map(entry) : [entry(text)]
}

/** Names that differ only in capitals and spaces are one name. People type them like this in a workshop. */
const sameName = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')

/** The most usual form of each name. When two are as usual as each other, it is the first one. */
function oneForm(names: readonly string[]): Map<string, string> {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  const best = new Map<string, string>()
  for (const [name, count] of counts) {
    const old = best.get(sameName(name))
    if (old === undefined || count > counts.get(old)!) best.set(sameName(name), name)
  }
  return best
}

/** Tell which names became one. */
function withForms(key: string, read: readonly Entry[], forms: ReadonlyMap<string, string>): Issue[] {
  const others = [...new Set(read.map((e) => e.name))].filter((name) => forms.get(sameName(name)) !== name)
  if (!others.length) return []
  const more = others.length > 1 ? ` and ${others.length - 1} more like it` : ''
  return [
    {
      code: 'same-name',
      severity: 'warning',
      message: `${key}: CapViz reads "${others[0]}" as "${forms.get(sameName(others[0]))}"${more}. Only the capitals or the spaces are different`,
    },
  ]
}

/** Tell about names with a comma, when they can be two names. */
function withCommas(key: string, role: string | undefined, items: ReadonlyMap<string, unknown>): Issue[] {
  const own = new Set([...items.keys()].map(plain))
  const doubt = [...items.keys()].filter((name) => {
    const pieces = commas(name)
    // `Smith, Ann` is one person. `Ann, Bo` is two when another cell has only `Ann`.
    return pieces.length > 1 && (role !== 'units' || pieces.some((p) => own.has(plain(p))))
  })
  if (!doubt.length) return []
  const more = doubt.length > 1 ? ' and ' + (doubt.length - 1) + ' more like it' : ''
  return [
    {
      code: 'comma-in-name',
      severity: 'warning',
      message: `${key}: CapViz reads "${doubt[0]}"${more} as one name. Put a semicolon between two names`,
    },
  ]
}

/** Add columns from another table to a model. The model does not change. */
export function withValues(model: ModelInput, values: Readonly<Record<string, Row>>): ModelInput {
  // A capability without an id has its position as its id, as in an atlas.
  const visit = (n: CapabilityInput, path: string): CapabilityInput => {
    const id = n.id ?? path
    return {
      ...n,
      ...values[id],
      id,
      name: n.name,
      ...(n.children ? { children: n.children.map((c, i) => visit(c, path + '.' + (i + 1))) } : {}),
    }
  }
  const roots = model.roots ?? model.capabilities ?? (model.tree ? [model.tree] : [])
  const { capabilities: _, tree: __, ...rest } = model
  return { ...rest, roots: roots.map((r, i) => visit(r, String(i + 1))) }
}
