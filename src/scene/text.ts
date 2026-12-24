import { measureText } from '../core/text.js'
import { barlow, dmSans } from './metrics.js'

/** A font family and the width of its text. Layout needs the width before a browser draws. */
export interface Face {
  family: string
  width: (text: string, size: number, weight: number) => number
}
export interface Fonts {
  /** Names in the map. A condensed face shows more. */
  label: Face
  /** Titles and sentences. */
  body: Face
}

const from =
  (table: Readonly<Record<number, readonly number[]>>) => (text: string, size: number, weight: number) => {
    const weights = Object.keys(table).map(Number)
    const near = weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a))
    let units = 0
    for (const c of text.normalize('NFD')) {
      const cp = c.codePointAt(0)!
      units += table[near][cp - 32] ?? (/\p{Mark}|\u200D/u.test(c) ? 0 : cp >= 0x2e80 ? 1050 : 720)
    }
    return (units * size) / 1000
  }

const arial: Face = {
  family: 'Arial, Helvetica, sans-serif',
  width: (text, size, weight) => measureText(text, size, weight >= 600) * 0.985,
}
/** Fonts that each computer has. This is the default. */
export const systemFonts: Fonts = { label: arial, body: arial }
const sans = from(dmSans)
/** The CapViz look. Load `@trohde/capviz/fonts.css`, or supply these two fonts yourself. */
export const atlasFonts: Fonts = {
  label: {
    family: "'Barlow Semi Condensed', 'Arial Narrow', Arial, sans-serif",
    width: from(barlow),
  },
  body: {
    family: "'DM Sans', 'Segoe UI', Arial, sans-serif",
    width: (t, size, w) => sans(t, size, w) * (size < 18 ? 1.055 : 1.02),
  },
}

export interface Fitted {
  size: number
  lines: string[]
  /** The distance between two baselines. */
  leading: number
  width: number
  height: number
  /** True when the name did not fit and has an ellipsis. */
  cut: boolean
}
export interface FitOptions {
  width: number
  height: number
  max: number
  min?: number
  weight?: number
  lines?: number
  leading?: number
  /** The size of one unit on the screen, when the names are in a scaled group. */
  scale?: number
}

/** Endings that can stand on a new line after a hyphen. The breaks are correct in English. */
const ending =
  /^(\p{L}{4,}?)(tions?|sions?|ments?|mental|gences?|ences?|nances?|tances?|ances?|ability|bility|ships?|ings?|tures?|ness|tors?|ics|ware|works?)$/iu
/** Cut one long word in two or more parts. A soft hyphen in the name always wins. */
function parts(word: string): string[] {
  if (word.includes('\u00AD'))
    return word.split('\u00AD').map((w, i, all) => (i < all.length - 1 ? w + '-' : w))
  const m = /^(\p{L}{3,}([nmpt]))(\2ing)$/iu.exec(word) ?? ending.exec(word)
  return m ? [m[1] + '-', m[m.length - 1]] : [word]
}

export class TextTools {
  constructor(
    readonly face: Face,
    /** The smallest size on the screen that the host permits. */
    readonly floor = 0,
  ) {}

  /** The options with the smallest size of the host. */
  private room(o: FitOptions) {
    const { scale = 1, weight = 500, lines = 9, leading = 1.08 } = o
    const min = Math.max(o.min ?? 9, this.floor / scale)
    return { width: o.width, height: o.height, max: Math.max(o.max, min), min, weight, lines, leading }
  }

  width(text: string, size: number, weight = 500) {
    return this.face.width(text, size, weight)
  }

  /**
   * Break a name between words. Long words get a break after a hyphen or a slash. With `inside`, a word
   * that is too long also breaks before a known ending.
   */
  wrap(name: string, size: number, max: number, weight = 500, inside = false): string[] {
    const text = inside ? name : name.replaceAll('\u00AD', '')
    const long = (w: string) => this.width(w, size, weight) > max
    const words = text
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((w) => (long(w) ? w.split(/(?<=[-/])/) : [w]))
      .flatMap((w) => (inside && long(w) ? parts(w) : [w.replaceAll('\u00AD', '')]))
    const out: string[] = []
    let line = ''
    for (const w of words) {
      const next = line ? (/[-/]$/.test(line) && text.includes(line + w) ? line + w : line + ' ' + w) : w
      if (line && this.width(next, size, weight) > max) {
        out.push(line)
        line = w
      } else line = next
    }
    if (line) out.push(line)
    return out
  }

  /** The largest size at which one of the names fits, or undefined. */
  fit(names: string | readonly string[], o: FitOptions): Fitted | undefined {
    const { width, height, max, min, weight, lines, leading } = this.room(o)
    const list = [...new Set(typeof names === 'string' ? [names] : names)]
    for (let size = max; size >= min - 1e-6; size -= 0.5)
      for (const name of list) {
        const wrapped = this.wrap(name, size, width, weight)
        const h = wrapped.length * size * leading
        if (wrapped.length > lines || h > height) continue
        const w = Math.max(...wrapped.map((l) => this.width(l, size, weight)))
        if (w <= width)
          return { size, lines: wrapped, leading: size * leading, width: w, height: h, cut: false }
      }
    return undefined
  }

  /** The same as `fit`, but a long word can break, and the smallest size gets an ellipsis when nothing fits. */
  place(names: string | readonly string[], o: FitOptions): Fitted {
    const ok = this.fit(names, o)
    if (ok) return ok
    const { width, height, min, weight, lines, leading } = this.room(o)
    const name = typeof names === 'string' ? names : names[0]
    const count = Math.max(1, Math.min(lines, Math.floor(height / (min * leading))))
    const broken = this.wrap(name, min, width, weight, true)
    const whole = broken.length <= count && broken.every((l) => this.width(l, min, weight) <= width)
    const all = whole ? broken : this.wrap(name, min, width, weight)
    const kept = all.slice(0, count)
    const last = kept.length - 1
    kept.forEach((l, i) => {
      if (this.width(l, min, weight) > width || (i === last && all.length > count))
        kept[i] = this.cut(l, min, width, weight, true)
    })
    return {
      size: min,
      lines: kept,
      leading: min * leading,
      width: Math.max(...kept.map((l) => this.width(l, min, weight))),
      height: kept.length * min * leading,
      cut: !whole,
    }
  }

  cut(text: string, size: number, max: number, weight = 500, always = false) {
    if (!always && this.width(text, size, weight) <= max) return text
    let s = text
    while (s.length > 1 && this.width(s + '…', size, weight) > max) s = s.slice(0, -1)
    return s.trimEnd() + '…'
  }
}
