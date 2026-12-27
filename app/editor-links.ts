// The links of a capability as names in a cell, such as `Booking (4 h); Payments`. A sheet has the same form.
import type { Edit, LinkInput } from '@trohde/capviz'

/** What a capability needs, or what it supplies. */
export type Way = 'needs' | 'feeds'
export interface Place {
  id: string
  name: string
  parent?: Place | null
}
interface End {
  id: string
  delay?: number
}
type Found = End | { why: string }

const word = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
const headings: Record<Way, readonly string[]> = {
  needs: ['needs', 'depends on', 'dependencies', 'requires', 'supplied by', 'input from'],
  feeds: ['supplies', 'feeds', 'supplies to', 'output to'],
}
/** The column that a heading of another sheet means. */
export const wayOf = (heading: string) =>
  (Object.keys(headings) as Way[]).find((w) => headings[w].includes(heading))

const hours = (v: number) => {
  const minutes = Math.round(v * 6e6) / 1e5
  return v > 0 && v < 1 && Number.isInteger(minutes) ? minutes + ' min' : v + ' h'
}
/** `Booking (4 h)`, with the unit that the reader of files knows. */
const entry = /^(.*\S)\s*\((\d+(?:[.,]\d+)?)\s*(h|hours?|min|minutes?|d|days?|w|weeks?)?\.?\)$/i
const units: Readonly<Record<string, number>> = { m: 1 / 60, d: 24, w: 168 }
/** What an empty field shows. */
export const linkForm = 'Name (4 h); Name'
/** The name without its delay. */
export const bare = (text: string) => entry.exec(text)?.[1] ?? text

export class Links {
  private readonly names = new Map<string, Place[]>()
  private readonly ids = new Map<string, Place>()
  private readonly ends: Record<Way, Map<string, End[]>> = { needs: new Map(), feeds: new Map() }
  private readonly called = new Map<string, string>()

  constructor(
    places: Iterable<Place>,
    private readonly links: readonly LinkInput[] = [],
  ) {
    for (const p of places) {
      this.ids.set(p.id, p)
      const same = this.names.get(word(p.name))
      if (same) same.push(p)
      else this.names.set(word(p.name), [p])
    }
    const put = (way: Way, id: string, to: string, delay: unknown) => {
      const list = this.ends[way].get(id) ?? []
      this.ends[way].set(id, list)
      if (list.some((e) => e.id === to)) return
      list.push({ id: to, ...(typeof delay === 'number' && { delay }) })
    }
    for (const l of Array.isArray(links) ? links : []) {
      if (!l) continue
      put('needs', l.to, l.from, l.delay)
      put('feeds', l.from, l.to, l.delay)
    }
  }
  /** The same with some capabilities that are not in the model yet. */
  and(more: readonly Place[]) {
    return new Links([...this.ids.values(), ...more], this.links)
  }

  of(way: Way, id: string): readonly End[] {
    return this.ends[way].get(id) ?? []
  }
  /** The ends of the links of a capability, as a person reads and writes them. */
  texts(way: Way, id: string): string[] {
    return this.of(way, id).map((e) => this.text(e))
  }
  /** The name with the delay. `Support (24 h)` can also be the full name of another capability, and then the id helps. */
  text(end: End) {
    const { id, delay } = end
    if (delay === undefined) return this.name(id)
    const after = ' (' + hours(delay) + ')'
    const back = this.find(this.name(id) + after, [end])
    return ('id' in back && back.id === id ? this.name(id) : '#' + id) + after
  }
  /**
   * The name of a capability, with the ones above it when the name alone can be another one. When this does not help,
   * it is the id, and `#` in front says that it is not the name of another capability.
   */
  name(id: string): string {
    let s = this.called.get(id)
    if (s !== undefined) return s
    const p = this.ids.get(id)
    const found = (text: string) => {
      const all = this.look(text)
      return p ? all.length === 1 && all[0] === p : !all.length
    }
    if (p) {
      let way = p.name.trim()
      for (let up = p.parent; up && !found(way); up = up.parent) way = up.name.trim() + ' / ' + way
      if (found(way) && !/[;\n]/.test(way)) s = way
    }
    s ??= found(id) ? id : '#' + id
    this.called.set(id, s)
    return s
  }
  /** All capabilities that a text can be: `#` with an id, a name, a name with those above it, or an id. */
  private look(text: string): readonly Place[] {
    const exact = text.trim().startsWith('#') && this.ids.get(text.trim().slice(1))
    if (exact) return [exact]
    const all = this.names.get(word(text))
    if (all) return all
    const steps = text.split(' / ').map(word)
    const last = steps.pop()!
    const fits = (p: Place) => {
      let k = steps.length - 1
      for (let up = p.parent; up && k >= 0; up = up.parent) if (word(up.name) === steps[k]) k--
      return k < 0
    }
    const near = steps.length ? (this.names.get(last) ?? []).filter(fits) : []
    if (near.length) return near
    const id = this.ids.get(text.trim())
    return id ? [id] : []
  }
  private find(text: string, own: readonly End[] = []): Found {
    const m = entry.exec(text.trim())
    const delay = m
      ? Math.round(Number(m[2].replace(',', '.')) * (units[(m[3] ?? 'h')[0].toLowerCase()] ?? 1) * 1e6) /
        1e6
      : undefined
    for (const [name, end] of [[text, {}] as const, ...(m ? [[m[1], { delay }] as const] : [])]) {
      const all = this.look(name)
      if (all.length === 1) return { id: all[0].id, ...end }
      if (all.length)
        return {
          why:
            all.length +
            ' capabilities have the name “' +
            name.trim() +
            '”. Write the one above it too, such as ' +
            this.name(all[0].id),
        }
      // A link can go to something that is not in the model. It stays until a person removes it.
      const lost = own.find((e) => [e.id, '#' + e.id].includes(name.trim()))
      if (lost) return { id: lost.id, ...end }
    }
    return { why: 'No capability has the name “' + (m ? m[1] : text).trim() + '”' }
  }

  /**
   * Read the text of one cell. A semicolon stands between two names. A comma can be a part of a name, so the longest
   * name comes first.
   */
  read(text: string, way: Way, id?: string): { ok: true; value: string[] } | { ok: false; why: string } {
    const own = id === undefined ? [] : this.of(way, id)
    const ends = new Map<string, End>()
    for (const part of text.split(/[;\n]/).map((s) => s.trim())) {
      if (!part) continue
      const whole = this.find(part, own)
      const list: Found[] = []
      if ('id' in whole || !part.includes(',')) list.push(whole)
      else {
        const pieces = part.split(',')
        for (let i = 0; i < pieces.length; ) {
          let end = pieces.length
          let one: Found = whole
          for (; end > i; end--) {
            one = this.find(pieces.slice(i, end).join(','), own)
            if ('id' in one) break
          }
          list.push(one)
          i = Math.max(end, i + 1)
        }
      }
      for (const e of list) {
        if ('why' in e) return { ok: false, why: e.why }
        if (e.id === id) return { ok: false, why: 'A capability cannot need itself' }
        if (!ends.has(e.id)) ends.set(e.id, e)
      }
    }
    return { ok: true, value: [...ends.values()].map((e) => this.text(e)) }
  }

  /** The capability that a text of this column names. */
  idOf(text: string) {
    const e = this.find(text)
    return 'id' in e ? e.id : text
  }
  /** Some names more, or some names less. One that is there already gets a new delay when it comes with one. */
  change(own: readonly string[], names: readonly string[], more: boolean): string[] {
    const by = new Map(names.map((n) => [this.idOf(n), n]))
    if (!more) return own.filter((n) => !by.has(this.idOf(n)))
    const kept = own.map((n) => {
      const id = this.idOf(n)
      const next = by.get(id)
      by.delete(id)
      return next && next !== this.name(id) ? next : n
    })
    return [...kept, ...by.values()]
  }
  /** The edits that give a capability these links, and no others. A link keeps its other values. */
  edits(way: Way, id: string, names: readonly string[]): Edit[] {
    const own = this.of(way, id)
    const old = new Map(own.map((e) => [e.id, e.delay]))
    const ends = (to: string) => (way === 'needs' ? { from: to, to: id } : { from: id, to })
    const edits: Edit[] = []
    const keep = new Set<string>()
    for (const n of names) {
      const e = this.find(n, own)
      if (!('id' in e) || e.id === id || keep.has(e.id)) continue
      keep.add(e.id)
      const was = old.get(e.id)
      if (!old.has(e.id))
        edits.push({
          do: 'link',
          ...ends(e.id),
          ...(e.delay !== undefined && { values: { delay: e.delay } }),
        })
      else if (Math.abs((was ?? -1) - (e.delay ?? -1)) > 1e-5)
        edits.push({ do: 'link', ...ends(e.id), values: { delay: e.delay ?? null } })
    }
    for (const e of own) if (!keep.has(e.id)) edits.push({ do: 'unlink', ...ends(e.id) })
    return edits
  }
}
