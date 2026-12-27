import { readFileSync } from 'node:fs'
import { makeTheme, templateLook, themes } from '../capviz.js'
import type { ThemeInput } from '../capviz.js'
import { slideSize } from '../office/size.js'
import type { Input } from './args.js'
import { bytesOf, explained, free } from './files.js'
import { Fail, run } from './kit.js'

/** Red for a low value and green for a high one, as many managers know it. */
const traffic: ThemeInput = { scale: ['#C0392B', '#E08E45', '#F2D16B', '#8DBF67', '#2E8B57'] }

export function themeOf(input: Input): ThemeInput | undefined {
  const word = input.text('theme')
  if (word === undefined || Object.hasOwn(themes, word)) return word as ThemeInput | undefined
  if (word === 'traffic') return traffic
  const inline = word.startsWith('{')
  if (!inline && !word.endsWith('.json'))
    throw new Fail(
      'unknown-theme',
      `There is no theme ${word}. There is: ${Object.keys(themes).join(', ')}, traffic (red to green), or your colours as JSON.`,
      [run('help', 'library/colours-and-fonts')],
    )
  try {
    const theme = JSON.parse(inline ? word : readFileSync(word, 'utf8')) as ThemeInput
    makeTheme(theme)
    return theme
  } catch (error) {
    throw new Fail('unknown-theme', `The theme ${word} is not correct: ${(error as Error).message}`)
  }
}

/** The colours and the template of a file. The pictures need them too, so the sentences are about these pictures. */
export interface Style {
  theme?: ThemeInput
  template?: Uint8Array
  /** The size of a picture on a slide. */
  width: number
  height: number
  /** What a person must know about the template. */
  notes: readonly string[]
}

/** The look of the slides: the design of CapViz, or the template of a company. */
export async function styleOf(input: Input, kind: string | undefined): Promise<Style> {
  const theme = themeOf(input)
  const path = input.text('template')
  const out = input.text('out')
  // The template of a company, and a file with its colours, stay as they are.
  if (out !== undefined) free(out, [path ?? [], input.text('theme') ?? []].flat())
  if (path === undefined) return { theme, ...slideSize, notes: [] }
  if (kind !== undefined && kind !== 'pptx')
    throw new Fail('wrong-value', '--template is for slides, so --out must end in .pptx')
  const template = bytesOf(path)
  const look = await templateLook(template).catch((error: unknown) => {
    throw explained(error, path)
  })
  return { theme: theme ?? look.theme, template, ...look.picture, notes: look.notes }
}
