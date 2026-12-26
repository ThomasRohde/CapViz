import type { TextTools } from '../scene/text.js'

/** One word, with its width in units of the text size. */
interface Word {
  text: string
  width: number
  /** True when no space stands before it, such as the second part of `cross-border`. */
  close: boolean
}

/**
 * Names that are never cut. A name breaks between its words, and a word that is wider than the column breaks
 * with a hyphen. All widths are in units of the text size, so one measurement is good for each size.
 */
export class Names {
  private readonly words = new Map<string, Word[]>()
  /** Many names have the same words. */
  private readonly widths = new Map<string, number>()
  private readonly space: number

  constructor(
    private readonly text: TextTools,
    private readonly weight: number,
  ) {
    this.space = this.width(' ')
  }

  /** The width of a text for a size of 1. A large size keeps the rounding of a face small. */
  width(text: string) {
    let width = this.widths.get(text)
    if (width === undefined) this.widths.set(text, (width = this.text.width(text, 100, this.weight) / 100))
    return width
  }

  private read(name: string) {
    let words = this.words.get(name)
    if (!words) {
      words = name
        .replaceAll('\u00AD', '')
        .split(/\s+/)
        .filter(Boolean)
        .flatMap((w) => w.split(/(?<=\p{L}[-/])(?=\p{L})/u).map((text, i) => ({ text, close: i > 0 })))
        .map((w) => ({ ...w, width: this.width(w.text) }))
      this.words.set(name, words)
    }
    return words
  }

  /** The widest word of a name. The last word can have a `tail`. */
  longest(name: string, tail = 0) {
    const words = this.read(name)
    return words.reduce((most, w, i) => Math.max(most, w.width + (i < words.length - 1 ? 0 : tail)), 0)
  }

  /**
   * The number of lines in a column of this width. With `out`, it also writes the lines. The last line leaves room
   * for a `tail`, which is the width of a value.
   */
  lines(name: string, room: number, out?: string[], tail = 0): number {
    let count = 0,
      used = 0,
      line = ''
    const end = () => {
      count++
      if (out) out.push(line)
      used = 0
      line = ''
    }
    const words = this.read(name)
    for (const [i, w] of words.entries()) {
      // The last word goes to the next line when the value has no room beside it here, but has room there.
      const last = tail && i === words.length - 1 && w.width + tail <= room ? tail : 0
      const next = used ? used + (w.close ? 0 : this.space) + w.width : w.width
      if (next + last <= room) {
        if (out) line = used && !w.close ? line + ' ' + w.text : line + w.text
        used = next
        continue
      }
      if (used) end()
      let rest = w.text,
        wide = w.width
      while (wide > room && rest.length > 1) {
        const part = this.part(rest, room)
        line = part.endsWith('-') ? part : part + '-'
        end()
        rest = rest.slice(part.length)
        wide = this.width(rest)
      }
      line = rest
      used = wide
    }
    if (used) end()
    return Math.max(1, count)
  }

  /** The first part of a word that is too wide: up to a known ending, or as many letters as there is room for. */
  private part(word: string, room: number): string {
    const [first] = this.text.wrap(word, 100, room * 100, this.weight, true)
    if (first !== word && first.endsWith('-') && this.width(first) <= room) return first.slice(0, -1)
    let n = word.length - 1
    while (n > 1 && this.width(word.slice(0, n) + '-') > room) n--
    // Two letters alone on the next line help no one.
    return word.slice(0, word.length - n < 3 && n > 4 ? word.length - 3 : n)
  }
}
