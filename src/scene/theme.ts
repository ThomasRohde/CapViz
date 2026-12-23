import { mix } from './color.js'
import { atlasFonts, systemFonts } from './text.js'
import type { Fonts } from './text.js'

export interface Theme {
  name: string
  dark: boolean
  /** The colour behind the view. */
  ground: string
  /** Cards and boxes on the ground. */
  surface: string
  ink: string
  quiet: string
  line: string
  /** Something to look at first. */
  accent: string
  /** A problem. Always with a word or a shape, never alone. */
  alert: string
  /** One colour for each domain, in a fixed order. */
  domains: readonly string[]
  /** One colour for each member of a set, such as the units. */
  members: readonly string[]
  /** Low to high for one measure. */
  scale: readonly string[]
  /** Low to high for money and other pressure. */
  heat: readonly string[]
  fonts: Fonts
}

export const light: Theme = {
  name: 'light',
  dark: false,
  ground: '#FFFFFF',
  surface: '#FFFFFF',
  ink: '#102B35',
  quiet: '#46606A',
  line: '#D3DEE2',
  accent: '#087961',
  alert: '#B4500B',
  domains: ['#2B6CB0', '#E36C37', '#1CA28D', '#D99A00', '#C14C77', '#3E7F2C', '#6B55C9', '#C23A3A'],
  members: ['#1F5FA8', '#E36C37', '#F2B632', '#A8325A', '#2F7D4F', '#6B55C9', '#9FB4BC', '#5A4632'],
  scale: ['#E4F0F4', '#B5D4DF', '#7DB2C6', '#3F87A3', '#1C5B78', '#0B3247'],
  heat: ['#FBE9DC', '#F3B287', '#DD7332', '#A64611', '#6B2A08'],
  fonts: systemFonts,
}

export const dark: Theme = {
  name: 'dark',
  dark: true,
  ground: '#0C1C24',
  surface: '#142A34',
  ink: '#EAF2F4',
  quiet: '#A3BAC4',
  line: '#29424E',
  accent: '#3FC7A4',
  alert: '#F2935A',
  domains: ['#5B9BE0', '#EE8250', '#2FB59D', '#D9A21B', '#DE749B', '#6CAF55', '#9584E6', '#E26A66'],
  members: ['#5B9BE0', '#EE8250', '#E9C15A', '#DA6B91', '#58B07C', '#9584E6', '#7E98A3', '#B89B7C'],
  scale: ['#17323F', '#1F4E63', '#2C708A', '#4B98B2', '#8AC4D6', '#DDF1F6'],
  heat: ['#33241C', '#6B3417', '#A9501C', '#E07B38', '#FFC9A0'],
  fonts: systemFonts,
}

/** For paper and slides: white, with strong ink. */
export const print: Theme = { ...light, name: 'print', ink: '#000000', quiet: '#404040', line: '#C4C4C4' }

export const themes: Readonly<Record<string, Theme>> = { light, dark, print }

export type ThemeInput =
  | 'light'
  | 'dark'
  | 'print'
  | (Partial<Theme> & { base?: 'light' | 'dark' | 'print' })

/** Make a full theme from a name or from the parts that differ. */
export function makeTheme(input: ThemeInput = 'light', fonts?: Fonts | 'atlas' | 'system'): Theme {
  const base = typeof input === 'string' ? themes[input] : { ...themes[input.base ?? 'light'], ...input }
  if (!base) throw new Error('Unknown theme: ' + input)
  return fonts
    ? { ...base, fonts: fonts === 'atlas' ? atlasFonts : fonts === 'system' ? systemFonts : fonts }
    : base
}

/** The ground of a view with its own tone. A ground that the host gives is stronger. */
export function groundOf(theme: Theme, day: string, night = dark.ground) {
  const own = theme.ground !== (theme.dark ? dark : light).ground
  return own ? theme.ground : theme.dark ? night : day
}

/** After the last colour, the list starts again with a different lightness. */
export function pick(colors: readonly string[], index: number, ink: string) {
  const c = colors[index % colors.length]
  const round = Math.floor(index / colors.length)
  return round ? mix(c, ink, round % 2 ? 0.35 : 0.55) : c
}
