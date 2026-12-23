import { readFileSync } from 'node:fs'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'

export const file = (name) => readFileSync(new URL('../models/' + name, import.meta.url), 'utf8')
export const json = (name) => JSON.parse(file(name + '.json'))
export const names = ['retail-bank', 'city-hospital', 'small-city']
export const airline = () => fromTable(parseTable(file('airline.tsv')))
export const atlases = () => ({
  ...Object.fromEntries(names.map((n) => [n, createAtlas(json(n))])),
  airline: createAtlas(airline()),
})
