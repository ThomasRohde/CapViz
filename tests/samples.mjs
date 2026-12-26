import { readFileSync } from 'node:fs'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'

export const file = (name) => readFileSync(new URL('../models/' + name, import.meta.url), 'utf8')
export const json = (name) => JSON.parse(file(name + '.json'))
export const names = ['retail-bank', 'city-hospital', 'small-city']
/** 3,073 capabilities on five levels. Its branches do not all have the same depth. */
export const universal = () => json('universal-bank')
export const airline = () => fromTable(parseTable(file('airline.tsv')))
/** The smallest model that opens all views. */
export const tiny = {
  asOf: '2026-12-01',
  roots: [
    {
      id: 's',
      name: 'Sales',
      children: [
        {
          id: 'p',
          name: 'Pricing',
          cost: 4,
          maturity: 2,
          target: 4,
          importance: 5,
          advantage: 3,
          ai: 70,
          seen: 80,
          assessed: '2025-01-01',
          people: 3,
          process: 2,
          data: 1,
          load: [80, 120, 90, 70],
          partner: 4,
          decision: 'theirs',
        },
        {
          id: 'o',
          name: 'Orders',
          cost: 9,
          maturity: 4,
          target: 4,
          importance: 3,
          advantage: 1,
          ai: 60,
          seen: 20,
          assessed: '2026-10-01',
          people: 3,
          process: 4,
          data: 4,
          load: [60, 60, 60, 90],
          partner: 3,
          decision: 'ours',
        },
      ],
    },
    {
      id: 'v',
      name: 'Service',
      children: [
        {
          id: 'r',
          name: 'Repairs',
          cost: 6,
          maturity: 3,
          target: 4,
          importance: 4,
          advantage: 4,
          ai: 30,
          seen: 60,
          assessed: '2026-02-01',
          people: 3,
          process: 2,
          data: 4,
          load: [80, 20, 90, 70],
          partner: 2,
          decision: 'ours',
        },
      ],
    },
  ],
  measures: {
    people: { role: 'aspect', domain: [1, 5] },
    process: { role: 'aspect', domain: [1, 5] },
    data: { role: 'aspect', domain: [1, 5] },
  },
  links: [
    { from: 'p', to: 'o', delay: 1 },
    { from: 'o', to: 'r', delay: 5 },
  ],
  sets: {
    products: { items: [{ name: 'Kit', capabilities: ['p', 'o'] }] },
    units: {
      items: [
        { name: 'Shop', capabilities: ['p', 'o'] },
        { name: 'Lab', capabilities: ['r'] },
      ],
    },
    journeys: {
      items: [
        {
          name: 'Buy',
          capabilities: [
            { capability: 'p', start: 0, end: 2 },
            { capability: 'o', start: 1, end: 4 },
          ],
        },
      ],
    },
    systems: { items: [{ name: 'ERP', layer: 'Apps', state: 'end', capabilities: ['o'] }] },
    goals: { items: [{ name: 'Sell more', capabilities: ['p', 'r'] }] },
    programmes: { items: [{ name: 'Go', start: '2027-01', end: '2027-06', capabilities: ['s'] }] },
  },
  baseline: [{ id: 's', name: 'Sales', children: [{ id: 'p', name: 'Prices' }] }],
}

export const atlases = () => ({
  ...Object.fromEntries(names.map((n) => [n, createAtlas(json(n))])),
  airline: createAtlas(airline()),
  tiny: createAtlas(tiny),
})

/** The bank `times` over, with all its links, sets and earlier version: a model of a large company. */
export function large(times) {
  const bank = json('retail-bank')
  const ids = new Set()
  const note = (node) => {
    ids.add(node.id)
    node.children?.forEach(note)
  }
  bank.roots.forEach(note)
  bank.baseline.roots.forEach(note)
  const copy = (value, n) => {
    if (typeof value === 'string') return ids.has(value) ? value + '-' + n : value
    if (Array.isArray(value)) return value.map((v) => copy(v, n))
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [ids.has(key) ? key + '-' + n : key, copy(v, n)]),
    )
  }
  const copies = Array.from({ length: times }, (_, n) => copy(bank, n))
  return {
    ...copies[0],
    roots: copies.flatMap((m) => m.roots),
    links: copies.flatMap((m) => m.links),
    baseline: { ...copies[0].baseline, roots: copies.flatMap((m) => m.baseline.roots) },
  }
}
