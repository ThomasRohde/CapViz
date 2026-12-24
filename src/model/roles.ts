/** The words that connect an attribute to a role. An explicit `role` always wins. */
export const measureRoles: Readonly<Record<string, readonly string[]>> = {
  maturity: [
    'maturity',
    'now',
    'current',
    'asis',
    'score',
    'rating',
    'level',
    'health',
    'performance',
    'modenhed',
    'reifegrad',
  ],
  target: ['target', 'tobe', 'goal', 'desired', 'ambition', 'future'],
  importance: [
    'importance',
    'strategic',
    'strategicimportance',
    'priority',
    'criticality',
    'businessvalue',
  ],
  cost: [
    'cost',
    'spend',
    'budget',
    'opex',
    'tco',
    'investment',
    'annualcost',
    'runcost',
    'omkostning',
    'omkostninger',
    'kosten',
  ],
  people: ['fte', 'headcount', 'staff', 'people', 'employees'],
  advantage: ['advantage', 'lead', 'differentiation', 'uniqueness', 'competitiveadvantage'],
  assessed: ['assessed', 'age', 'assessedon', 'lastassessed', 'reviewed', 'lastreview', 'updated'],
  load: ['load', 'demand', 'utilisation', 'utilization', 'workload', 'volume'],
  partner: ['partner', 'other', 'peer', 'benchmark', 'theirs'],
  decision: ['decision', 'disposition', 'choice', 'verdict'],
  risk: ['risk', 'riskscore', 'exposure', 'threat'],
  tolerance: [
    'tolerance',
    'impacttolerance',
    'rto',
    'recoverytimeobjective',
    'mtpd',
    'mtd',
    'maxdowntime',
    'maximumdowntime',
    'maxoutage',
  ],
  restart: ['restart', 'restarttime', 'recovery', 'recoverytime', 'rta', 'startup', 'startuptime'],
  automation: ['automation', 'ai', 'aipotential', 'automatable', 'aishare', 'automationpotential'],
  visibility: ['visibility', 'seen', 'visible', 'customerfacing', 'customercontact', 'frontstage'],
}

export const setRoles: Readonly<Record<string, readonly string[]>> = {
  products: ['products', 'services', 'offerings', 'propositions'],
  journeys: ['journeys', 'valuestreams', 'streams', 'processes', 'flows', 'customerjourneys'],
  systems: ['systems', 'applications', 'apps', 'platforms', 'technology', 'assets'],
  programmes: ['programmes', 'programs', 'projects', 'initiatives', 'changes', 'roadmap', 'epics'],
  units: [
    'units',
    'organisation',
    'organization',
    'owners',
    'teams',
    'departments',
    'organisationunits',
    'ejer',
    'ejere',
  ],
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function guessRole(key: string, label: string | undefined, table = measureRoles) {
  const words = [plain(key), plain(label ?? '')].filter(Boolean)
  for (const [role, names] of Object.entries(table)) if (words.some((w) => names.includes(w))) return role
  for (const [role, names] of Object.entries(table))
    if (words.some((w) => names.some((n) => n.length > 3 && (w.startsWith(n) || w.endsWith(n)))))
      return role
  return undefined
}

/** States of a system, from good to bad. The third group includes the TIME words. */
const states: [number, readonly string[]][] = [
  [0, ['ok', 'supported', 'active', 'strategic', 'invest', 'green', 'live', 'current', 'tolerate', 'good']],
  [1, ['old', 'ageing', 'aging', 'amber', 'yellow', 'migrate', 'contain', 'legacy', 'phaseout', 'warning']],
  [
    2,
    ['end', 'endofsupport', 'endoflife', 'eliminate', 'red', 'retire', 'retired', 'unsupported', 'sunset'],
  ],
  [3, ['none', 'void', 'missing', 'manual', 'nosupport', 'gap']],
]
export function severity(state: string | undefined): number {
  const w = plain(state ?? '')
  return states.find(([, names]) => names.includes(w))?.[0] ?? 0
}

const verdicts: [Verdict, readonly string[]][] = [
  ['ours', ['ours', 'keepours', 'keep', 'own', 'a', 'us', 'stay']],
  ['theirs', ['theirs', 'usetheirs', 'adopt', 'partner', 'b', 'them', 'switch']],
  ['new', ['new', 'buildnew', 'build', 'replace', 'neither', 'buy']],
]
export type Verdict = 'ours' | 'theirs' | 'new' | 'open'
export function verdict(value: unknown): Verdict {
  const w = plain(String(value ?? ''))
  return verdicts.find(([, names]) => names.includes(w))?.[0] ?? 'open'
}
