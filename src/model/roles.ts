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
    'nu',
    'ist',
  ],
  target: ['target', 'tobe', 'goal', 'desired', 'ambition', 'future', 'maal', 'ziel', 'soll'],
  importance: [
    'importance',
    'strategic',
    'strategicimportance',
    'priority',
    'criticality',
    'businessvalue',
    'vigtighed',
    'prioritet',
    'wichtigkeit',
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
    'udgift',
    'udgifter',
    'forbrug',
    'kosten',
    'ausgaben',
  ],
  people: [
    'fte',
    'headcount',
    'staff',
    'people',
    'employees',
    'aarsvaerk',
    'medarbejdere',
    'vollzeitstellen',
  ],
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
  systems: [
    'systems',
    'applications',
    'apps',
    'platforms',
    'technology',
    'assets',
    'tools',
    'software',
    'systemer',
    'systeme',
  ],
  programmes: [
    'programmes',
    'programs',
    'projects',
    'initiatives',
    'changes',
    'roadmap',
    'epics',
    'projekter',
    'projekte',
  ],
  goals: [
    'goals',
    'objectives',
    'strategicgoals',
    'strategicobjectives',
    'strategies',
    'outcomes',
    'okrs',
    'maalsaetninger',
    'ziele',
  ],
  issues: [
    'issues',
    'painpoints',
    'problems',
    'challenges',
    'weaknesses',
    'findings',
    'udfordringer',
    'problemer',
    'probleme',
    'schwachstellen',
  ],
  risks: ['risks', 'threats', 'risici', 'trusler', 'risiken'],
  policies: [
    'policies',
    'policy',
    'regulations',
    'laws',
    'requirements',
    'standards',
    'controls',
    'politikker',
    'krav',
    'richtlinien',
    'vorschriften',
  ],
  units: [
    'units',
    'organisation',
    'organization',
    'owners',
    'responsible',
    'teams',
    'departments',
    'organisationunits',
    'ejer',
    'ejere',
    'ansvarlig',
    'ansvarlige',
    'afdeling',
    'afdelinger',
    'verantwortlich',
  ],
}

/** The letters of a name. The year of a column, such as `Cost 2026`, says nothing about its role. */
const plain = (s: string) => {
  const word = s
    .normalize('NFC')
    .toLowerCase()
    .replace(/å/g, 'aa')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/[^a-z0-9]/g, '')
  return word.replace(/(?:19|20)\d\d/, '') || word
}

/** `Target maturity` and `Maturity (to-be)` have a word of both roles, and they are the target. */
const isGoal = (w: string) =>
  /maturity|modenhed|reifegrad/.test(w) &&
  /target|tobe|goal|desired|ambition|future|maal|ziel/.test(w) &&
  !/gap|versus|vs|delta|diff/.test(w)

export function guessRole(key: string, label: string | undefined, table = measureRoles) {
  const words = [plain(key), plain(label ?? '')].filter(Boolean)
  for (const [role, names] of Object.entries(table)) if (words.some((w) => names.includes(w))) return role
  if (table === measureRoles && words.some(isGoal)) return 'target'
  for (const [role, names] of Object.entries(table))
    if (words.some((w) => names.some((n) => n.length > 3 && (w.startsWith(n) || w.endsWith(n)))))
      return role
  return undefined
}

/** States of a system, from good to bad. The third group includes the TIME words. */
const states: [number, readonly string[]][] = [
  [
    0,
    [
      ...['ok', 'supported', 'fullsupport', 'active', 'strategic', 'invest', 'green', 'live', 'current'],
      ...['tolerate', 'good', 'inproduction', 'production', 'new', 'understoettet', 'aktiv', 'groen'],
    ],
  ],
  [
    1,
    [
      ...[
        'old',
        'ageing',
        'aging',
        'amber',
        'yellow',
        'migrate',
        'contain',
        'legacy',
        'phaseout',
        'warning',
      ],
      ...['ending', 'endingsoon', 'endssoon', 'expiring', 'deprecated', 'extended', 'extendedsupport'],
      ...['limited', 'limitedsupport', 'phasingout', 'sunsetting', 'udfases', 'gul'],
    ],
  ],
  [
    2,
    [
      ...['end', 'ended', 'endofsupport', 'endoflife', 'eliminate', 'red', 'retire', 'retired', 'sunset'],
      ...[
        'unsupported',
        'notsupported',
        'outofsupport',
        'supportended',
        'expired',
        'eol',
        'eos',
        'obsolete',
      ],
      ...['decommission', 'decommissioned', 'udgaaet', 'udloebet', 'roed'],
    ],
  ],
  [3, ['none', 'void', 'missing', 'manual', 'nosupport', 'gap']],
]
/** Nothing for an empty state, and for a word that is not in the lists. */
export function severity(state: string | undefined): number | undefined {
  const w = plain(state ?? '')
  return states.find(([, names]) => names.includes(w))?.[0]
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
