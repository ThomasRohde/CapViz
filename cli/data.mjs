import { readFileSync } from 'node:fs'
export function read(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid fixture name')
  return JSON.parse(readFileSync(new URL('../data/' + id + '.json', import.meta.url), 'utf8'))
}
