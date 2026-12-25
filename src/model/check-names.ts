import { alike, nameKey } from './alike.js'

/** Names of capabilities, as the check of a model reads them. It knows which names are probably the same thing. */

/** Words that change nothing in a name. `in`, `to` and `out` are not here: Check-in is not Check. */
const small = new Set(['and', 'of', 'the', 'for', 'a', 'an', 'og', 'und', 'et', 'de'])
const written = (from: string) => new Set(from.trim().split(/\s+/))

/** Short forms that departments write in their own way. */
const longer: Readonly<Record<string, string>> = {
  mgmt: 'management',
  mgt: 'management',
  mngt: 'management',
  mngmt: 'management',
  admin: 'administration',
  ops: 'operation',
  svc: 'service',
  svcs: 'service',
  cust: 'customer',
  dev: 'development',
  infra: 'infrastructure',
  org: 'organization',
  comms: 'communication',
  acct: 'account',
}
/** Other words for the same work. */
const other: Readonly<Record<string, string>> = {
  client: 'customer',
  vendor: 'supplier',
  staff: 'employee',
  personnel: 'employee',
  purchasing: 'procurement',
  invoicing: 'billing',
  hiring: 'recruitment',
  recruiting: 'recruitment',
}

/**
 * Real words that differ from another real word in one letter. Without this list, Contact management is a typing
 * error for Contract management.
 */
const real = written(`
  contact contract contrast consent content context contest complaint compliant casting costing coating landing
  lending leading leasing leaving loading cleaning clearing planning planting charging changing charting stocking
  stacking tracking trucking trading training trailing country county portal postal marking marketing stage state
  store stone story stock score scale scope staff stuff price prize pride trail trial train track truck trace trade
  model modal mobile module valve value water waste causal casual patent patient parent plant plate place plane
  picking packing parking shipping shopping selling setting settling sailing filing filling funding founding
  lender leader ledger expert export expense expanse injection infection inspection mediation medication
  projection protection production resolution revolution simulation stimulation audit audio civil civic daily dairy
  diary brand bread broad board horse house hose lunch launch metal medal space spare spend speed steam stream steel
  form firm farm former farmer format formal cable table chain chair chart check cheek clear clean close cloud coach
  coast crew drew event exact field final fibre fiber flood floor forest fraud front frost grain grand grant green
  guard guide heart horde image index inland island joint label labor letter litter light local logic lodging logging
  major manor manual marine market marker master matter mining mixing minor miner month mouth motor north noise
  office officer order older outlet outset owner panel paper payer payee phase phrase photo pilot plot point paint print
  pooling polling posting printing pricing press power powder profile proof prevent present quota quote radio radar range
  rating ranking reading heading hearing heating healing record reward region release remote remove rental repair
  report reserve reverse result retail return review right river robot route router royal rural sales sample simple
  saving serving scaling scanning school science season secret secure sector segment senior sensor sense series session
  shape share sharing shaping sheet shelf shift shirt short sport shore signal single slide smart start social solar
  solid sorting sourcing scoring storing sound south spring stable stamp standing status statue statute steering
  storage strategy street stress studio study style summer survey system talent target tariff teacher tender tenant
  testing texting tasting theme theory third ticket timing title token topic total touch tourist tower trend trust tuning
  turning union unity urban usage venue version vision visit vital vocation vacation location voice volume voter wage
  warning warming washing watching weather whether welding wedding wheel wiring wording working world writing waiting
  yield zoning ensure insure election erection section sanction reception perception relation rotation ration nation
  station motion notion option opinion corporate cooperate personal personnel person principal principle process
  progress policy police polish product produce premise promise propose purpose proposal conduct conduit council counsel
  creative reactive device advice advise licence license lesson lessor lessee employer employee employed deposit depot
  credit credits debit debt cargo carrier career courier custom customs customer cycle cyber dealer dental detail
  digital disposal domestic driver diver donor duty early energy engine entry equity estate exchange facility factor factory
  fault vault flight freight fluid general generic global goods group growth guest guess guidance harbour health
  highway holding hosting human hunting identity impact import incident income indirect industry insight internal
  external interval internet intranet interest inventory inventor investor invoice issue journey justice kitchen
  layout learning legal level liability library linen listing lifting living logistic loyalty royalty machine
  manage manager margin massage message material maternal media medical meeting melting member merger merit method micro
  macro migration mission monitor moving museum mutual network notice novice nursing object online outline outage outbound
  output input package partner party passenger patching paving paying pension people permit pharmacy phone physical
  pipeline planner planned plaster plastic platform player pledge plumbing portion position powered practice
  practise premium preparation prison private proceed procure professor processor profit program project property
  prospect protect provide province provision public purchase quality quantity recall receipt recipe recovery
  recreation reduction refund refuge regard register regular related relief renewal renting request research resident resort
  resource response restore retreat revenue rescue roster routine routing safety salary satellite schema scheme script
  search security selection sending sentence separate service settlement statement shipment signing singing situation
  sizing skill source special specific splitting sponsor steering strike string strong structure student subject supplier
  supplies supply support surface surgery surplus switch taking talking tasking taxation taxes teaching reaching
  technical technique terminal territory textile theatre thermal tighten touring towing tractor traffic transaction
  transition translation transfer transform transit transport travel treating trending treatment treasury tribute twin typing
  vaccine valley variant vehicle vendor venture vessel vetting vesting victim viewing village virtual wealth webcast weight
  welcome welfare window winning winding wireless workshop
`)

const singular = (w: string) =>
  w.length < 4 || /(ss|us|is|news)$/.test(w)
    ? w
    : w.endsWith('ies')
      ? w.slice(0, -3) + 'y'
      : /(sses|xes|ches|shes)$/.test(w)
        ? w.slice(0, -2)
        : w.replace(/s$/, '')
/** One spelling for `organisation` and `organization`, `centre` and `center`. Nobody sees this form. */
const spelling = (w: string) =>
  w.length < 5
    ? w
    : w
        .replace(/is(e|ed|er|ing|ation|ational)$/, 'iz$1')
        .replace(/yse/, 'yze')
        .replace(/tre$/, 'ter')
        .replace(/gramme$/, 'gram')
        .replace(/ogue$/, 'og')
        .replace(/our(al|ing|ed|able)?$/, 'or$1')
        .replace(/^(def|off|lic)ence$/, '$1ense')
        .replace(/^(.{4,}[aeiou]l)l(ing|ed|er|ment)$/, '$1$2')
const plainWord = (w: string) => {
  const one = singular(w)
  return spelling(longer[one] ?? longer[w] ?? one)
}

/** Remove the number that some lists have before each name, such as `1.2 Pricing`. */
export const numbering = /^\s*(?:\d+(?:\.\d+)+\.?|\d+[.)]|[A-Z]?\d+(?:\.\d+)+)\s+(?=\S)/

/** Work, and not a thing. `Capacity planning` and `Planning capacity` are the same, but `Data product` is not `Product data`. */
const activity =
  /(ing|ment|tion|sion|sis|ance|ence|ure|ery|control|support|design|review|audit|forecast|research|service)s?$/

export interface NameForm {
  /** The words, without small words and in one form. */
  words: string[]
  /** The words in the order of the alphabet. */
  key: string
  /** The words as they are in the name, in small letters. */
  raw: string[]
  /** A word such as `of`, or a comma, permits another order of the words. */
  free: boolean
}
/** `forms` keeps the words of a model, because it has each word many times. */
export function formOf(name: string, forms = new Map<string, string>()): NameForm {
  const form = (w: string) => {
    let f = forms.get(w)
    if (f === undefined) forms.set(w, (f = plainWord(w)))
    return f
  }
  const raw = nameKey(name.replace(numbering, '')).split(' ').filter(Boolean)
  const words = raw.filter((w) => !small.has(w)).map(form)
  return {
    words,
    raw,
    key: [...words].sort().join(' '),
    free: name.includes(',') || raw.some((w) => small.has(w)),
  }
}

/** The same words in another order mean the same only in some names. */
function sameOrder(a: NameForm, b: NameForm) {
  if (a.words.join(' ') === b.words.join(' ')) return true
  if (a.free || b.free) return true
  const x = a.words.at(-1)!,
    y = b.words.at(-1)!
  return x !== y && activity.test(x) !== activity.test(y)
}

/** One letter more, less or other, or two letters in the other order. */
function oneStep(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const x = a.slice(i),
    y = b.slice(i)
  return (
    x.slice(1) === y ||
    y.slice(1) === x ||
    x.slice(1) === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  )
}
/** The last letter often makes another word: `planner` and `planned`. In these words, it is only missing. */
const cut = /(managemen|ment?|tio|ssio|plannin|anc|enc|securit|qualit)$/

/** One of the words is probably a typing error for the other. */
export function slip(a: string, b: string) {
  if (a.length < 5 || b.length < 5 || a[0] !== b[0] || /[^\p{L}]/u.test(a + b)) return false
  if (!oneStep(a, b) || (real.has(a) && real.has(b))) return false
  if (a.at(-1) !== b.at(-1)) return cut.test(a.length < b.length ? a : b) && a.length !== b.length
  return true
}

/** All pairs of words that `slip` accepts. It does not compare each word with each other one. */
export function slips(words: Iterable<string>): [string, string][] {
  const less = new Map<string, string[]>()
  const all = [...words].filter((w) => w.length >= 5)
  for (const w of all)
    for (let i = 0; i <= w.length; i++) {
      const key = i === w.length ? w : w.slice(0, i) + w.slice(i + 1)
      const list = less.get(key)
      if (!list) less.set(key, [w])
      else if (list.at(-1) !== w) list.push(w)
    }
  const seen = new Set<string>()
  const out: [string, string][] = []
  for (const list of less.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i] < list[j] ? [list[i], list[j]] : [list[j], list[i]]
        const key = a + ' ' + b
        if (seen.has(key)) continue
        seen.add(key)
        if (slip(a, b)) out.push([a, b])
      }
  return out
}

export interface Likeness {
  /** The names, the most usual one first. Each name is there one time. */
  names: string[]
  why: 'form' | 'word' | 'letter'
}

/**
 * Groups of names that are not the same, but that are probably one thing: another form, another order of the
 * words, another word for the same, or a typing error. `count` is how many times each name is there.
 */
export function likeNames(count: ReadonlyMap<string, number>): Likeness[] {
  // Two names with the same key are the same name, so one of them is sufficient.
  const first = new Map<string, string>()
  const forms = new Map<string, NameForm>()
  const known = new Map<string, string>()
  for (const name of count.keys()) {
    const key = nameKey(name)
    if (!key || first.has(key)) continue
    const form = formOf(name, known)
    if (!form.words.length) continue
    first.set(key, name)
    forms.set(name, form)
  }
  const usual = new Map<string, number>()
  for (const f of forms.values()) for (const w of new Set(f.raw)) usual.set(w, (usual.get(w) ?? 0) + 1)

  const above = new Map<string, string>()
  const why = new Map<string, Likeness['why']>()
  const top = (n: string): string => {
    const up = above.get(n)
    return up === undefined ? n : top(up)
  }
  const join = (a: string, b: string, how: Likeness['why']) => {
    const [x, y] = [top(a), top(b)]
    if (x === y) return
    above.set(y, x)
    why.set(x, why.get(x) ?? why.get(y) ?? how)
  }
  const each = (keyOf: (f: NameForm) => string | null, how: Likeness['why'], free = false) => {
    const by = new Map<string, string[]>()
    for (const [name, f] of forms) {
      const key = keyOf(f)
      if (!key) continue
      const list = by.get(key)
      if (!list) by.set(key, [name])
      else {
        for (const o of list) if (free || sameOrder(forms.get(o)!, f)) join(o, name, how)
        list.push(name)
      }
    }
    return by
  }
  const byKey = each((f) => f.key, 'form')
  // `Back office` and `Backoffice`.
  each((f) => (f.words.join('').length > 5 ? f.words.join('') : null), 'form', true)
  const synonym = (w: string) => other[w] ?? w
  each((f) => (f.words.some((w) => w in other) ? null : f.key), 'word')
  const meant = new Map<string, string[]>()
  for (const [name, f] of forms) {
    const key = f.words.map(synonym).join(' ')
    meant.set(key, [...(meant.get(key) ?? []), name])
  }
  for (const list of meant.values()) for (const n of list.slice(1)) join(list[0], n, 'word')

  // A typing error is in one word, and all other words are the same. Each word is there as it is written and in its
  // one form: `proramme` is near `programme`, but not near `program`.
  const words = new Map<string, string[]>()
  for (const [name, f] of forms)
    for (const w of new Set([...f.words, ...f.raw])) {
      const list = words.get(w)
      if (list) list.push(name)
      else words.set(w, [name])
    }
  const one = (w: string) => known.get(w) ?? w
  for (const [a, b] of slips(words.keys())) {
    if (one(a) === one(b)) continue
    const [rare, often] = words.get(a)!.length <= words.get(b)!.length ? [a, b] : [b, a]
    if (words.get(rare)!.length > 2) continue
    for (const name of words.get(rare)!) {
      const f = forms.get(name)!
      const key = f.words
        .map((w) => (w === one(rare) ? one(often) : w))
        .sort()
        .join(' ')
      for (const o of byKey.get(key) ?? []) if (alike(name, o) > 0.8) join(o, name, 'letter')
    }
  }
  const groups = new Map<string, string[]>()
  for (const name of forms.keys()) {
    const t = top(name)
    if (t !== name || why.has(name)) groups.set(t, [...(groups.get(t) ?? []), name])
  }
  /** A name with a typing error has a word that is nowhere else. */
  const rank = (n: string) => Math.min(...forms.get(n)!.raw.map((w) => (w in longer ? 0 : usual.get(w)!)))
  return [...groups]
    .filter(([, names]) => names.length > 1)
    .map(([t, names]) => ({
      why: why.get(t) ?? 'form',
      names: names.sort((a, b) => rank(b) - rank(a) || (count.get(b) ?? 0) - (count.get(a) ?? 0)),
    }))
}

/** Words with a typing error, when the correct word is in at least four other names. */
export function spellings(names: readonly string[]): { wrong: string; right: string }[] {
  const words = new Map<string, number>()
  for (const name of names)
    for (const w of new Set(nameKey(name).split(' '))) words.set(w, (words.get(w) ?? 0) + 1)
  return slips(words.keys()).flatMap(([a, b]) => {
    const [wrong, right] = words.get(a)! < words.get(b)! ? [a, b] : [b, a]
    const [few, many] = [words.get(wrong)!, words.get(right)!]
    // Another spelling of the same word, such as `centre`, is not an error.
    if (few > 2 || many < 4 || many < 4 * few || real.has(wrong) || plainWord(wrong) === plainWord(right))
      return []
    return [{ wrong, right }]
  })
}

/** Write a word of a name in another way, with its first letter as it is. */
export function respell(name: string, wrong: string, right: string) {
  return name.replace(/[\p{L}\p{M}]+/gu, (w) => {
    if (nameKey(w) !== wrong) return w
    if (w === w.toUpperCase()) return right.toUpperCase()
    return w[0] === w[0].toUpperCase() ? right[0].toUpperCase() + right.slice(1) : right
  })
}

// Capital letters -----------------------------------------------------------------------------------

export type Style = 'sentence' | 'title' | 'upper' | 'lower'
const letters = /\p{L}/u
const isUpper = (w: string) => letters.test(w) && w === w.toUpperCase() && w !== w.toLowerCase()
const starts = (w: string) => isUpper(w[0] ?? '')
const parts = (name: string) => name.split(/([^\p{L}\p{N}'’]+)/u)
const known = written(
  'IT HR AI API ATM CRM ERP KYC AML ESG IAM SIM VAT EU UK US B2B B2C PR IP TV GDPR SAP ID',
)

/** How a name uses capital letters. A name of one word, or with its own capitals, has no style. */
export function styleOf(name: string): Style | null {
  const all = parts(name).filter((w) => letters.test(w))
  if (!all.length) return null
  const text = all.join('')
  if (isUpper(text))
    return all.length > 1 ? (text.length > 5 ? 'upper' : null) : text.length > 6 ? 'upper' : null
  if (!starts(all[0])) return text === text.toLowerCase() && !/^\p{Ll}\p{Lu}/u.test(name) ? 'lower' : null
  const rest = all.slice(1).filter((w) => !small.has(w.toLowerCase()) && !isUpper(w) && w.length > 2)
  if (!rest.length) return null
  if (rest.every((w) => w === w.toLowerCase())) return 'sentence'
  return rest.every(starts) ? 'title' : null
}

/** Words that have a capital in the middle of a name in small letters, such as Basel or Excel. */
export function properWords(names: readonly string[]): Set<string> {
  const out = new Set<string>()
  for (const name of names) {
    const all = parts(name).filter((w) => letters.test(w))
    const rest = all.slice(1)
    if (rest.some((w) => w.length > 3 && w === w.toLowerCase() && !small.has(w)))
      for (const w of rest) if (starts(w)) out.add(w)
  }
  return out
}

/** Write a name in the style of the other names. Short words in capitals, such as KYC, stay. */
export function restyle(name: string, to: 'sentence' | 'title', proper: ReadonlySet<string>) {
  const shout = styleOf(name) === 'upper'
  const properly = new Map([...proper].map((w) => [w.toLowerCase(), w]))
  let at = 0
  return parts(name)
    .map((w) => {
      if (!letters.test(w)) return w
      const first = at++ === 0
      const low = w.toLowerCase()
      const own = properly.get(low)
      if (own) return own
      if (isUpper(w) && w.length > 1 && (shout ? known.has(w) || !/[AEIOUYÆØÅÄÖÜ]/.test(w) : w.length < 6))
        return w
      if (!shout && /\p{Ll}\p{Lu}/u.test(w)) return w
      const up = first || (to === 'title' && !small.has(low) && !['in', 'to', 'on', 'or'].includes(low))
      return up ? w[0].toUpperCase() + low.slice(1) : low
    })
    .join('')
}

// Names that are not a capability --------------------------------------------------------------------

const brands =
  /\b(SAP|Salesforce|ServiceNow|Workday|SharePoint|Jira|Confluence|Tableau|Power BI|Microsoft|Excel|Zendesk|HubSpot|Murex|Temenos|Avaloq|Finacle|Guidewire|Snowflake|Databricks|SuccessFactors|Ariba|NetSuite|MuleSoft|UiPath|GitHub|GitLab|Dynamics 365|S\/4HANA)\b/
const unit = /\b(department|dept\.?|division|directorate|team|afdeling|abteilung)$/i
/** After `Project`, these words tell the work on projects, which is a capability. `Project Phoenix` is not one. */
const work =
  /^(management|planning|portfolio|delivery|governance|office|control|finance|support|accounting|execution|definition|initiation|closure|steering|costing|and|&|risk)/i
const project = /^(?:Project|Programme|Program|Projekt)\s+(\p{Lu}.*|\d.*)$/u
const changing =
  /^(?:migration|roll-?out|implementation|introduction|replacement) (?:of|to)\b|\b(?:phase|wave|release) \d+$|\b(?:poc|proof of concept|go-live)$/i
/** Only words that are always a verb. `Conduct risk`, `Issue management` and `Update service` are not steps. */
const verbs =
  written(`approve create send receive enter submit delete verify validate calculate prepare collect notify
  assign confirm investigate negotiate identify define determine perform execute provide ensure obtain manage develop
  deliver maintain establish evaluate assess analyse analyze resolve reconcile configure implement`)

/** What a name probably is, when it is not a capability. Most names give no answer, and that is good. */
export function notCapability(name: string): 'system' | 'unit' | 'project' | 'step' | null {
  if (brands.test(name)) return 'system'
  if (unit.test(name)) return 'unit'
  const after = project.exec(name)?.[1]
  if (after && !work.test(after) && !activity.test(after)) return 'project'
  if (changing.test(name) || /\b20[2-4]\d\b/.test(name)) return 'project'
  const [first, second] = nameKey(name).split(' ')
  // A verb and then the thing that it is done to.
  if (second && verbs.has(first)) return 'step'
  return null
}

const nothing =
  /^(?:tbd|tbc|n\/?a|none|unknown|unnamed|untitled|x{2,}|\?+|[-.]+|test|dummy|new capability(?: \d+)?|capability(?: \d+)?|name to be agreed|to be (?:defined|agreed|decided|confirmed))$/i
const rest =
  /^(?:others?|misc\.?|miscellaneous|various|general|diverse?s?|øvrigt|andet|sonstiges|allgemeines?|övrigt)$/i
/** A name that tells nothing: there is no real name yet, or it is a place for all that is left. */
export const saysNothing = (name: string) =>
  nothing.test(name.trim()) ? 'open' : rest.test(name.trim()) ? 'rest' : null
