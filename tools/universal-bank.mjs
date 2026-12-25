// Writes models/universal-bank.json: an invented bank with about 3,000 capabilities in five levels.
// The names of the levels 1 to 3 are written by hand. The levels 4 and 5 come from patterns, and
// some branches stop earlier, as they do in a real model. All values are invented.
import { writeFileSync } from 'node:fs'

// Kind of work: what a capability of that kind does at the next level.
const work = {
  market: ['Analysis', 'Planning', 'Delivery', 'Measurement', 'Improvement'],
  product: ['Design', 'Pricing', 'Approval', 'Launch', 'Review', 'Retirement'],
  service: ['Request intake', 'Eligibility check', 'Fulfilment', 'Status updates', 'Quality control'],
  process: ['Intake', 'Validation', 'Processing', 'Exception handling', 'Reconciliation', 'Reporting'],
  risk: ['Identification', 'Assessment', 'Limit setting', 'Monitoring', 'Mitigation', 'Reporting'],
  finance: ['Planning', 'Recording', 'Control', 'Analysis', 'Disclosure'],
  technology: ['Architecture', 'Engineering', 'Operation', 'Monitoring', 'Lifecycle control'],
  data: ['Definition', 'Collection', 'Quality control', 'Distribution', 'Retention'],
  people: ['Policy', 'Planning', 'Delivery', 'Administration', 'Measurement'],
}
const kinds = [
  ['Digital', 'Assisted', 'Partner'],
  ['Retail', 'Business', 'Corporate'],
  ['Domestic', 'Cross-border'],
  ['Automated', 'Manual'],
]

const bank = `
# Customer and market | Customer | 1.1 | 3.1
Market insight | market | Market research; Competitor intelligence; Customer research; Economic insight; Trend scouting
Customer strategy | market | Segment strategy; Value proposition; Loyalty strategy; Customer experience strategy; Inclusion strategy
Brand | market | Brand strategy; Brand portfolio; Sponsorship; Brand protection; Visual identity
Marketing | market | Campaigns; Content; Search marketing; Social media; Event marketing; Marketing automation
Communication | market | Media relations; Investor communication; Internal communication; Crisis communication
Customer data | data | Customer profile; Customer consent; Contact history; Household view; Customer value
Customer analytics | market | Behaviour analytics; Churn analytics; Next best action; Experience measurement

# Product management | Product | 0.8 | 2.9
Product strategy | product | Product portfolio; Product roadmap; Product profitability; Product governance
Accounts and cards products | product | Current accounts; Savings accounts; Debit cards; Credit cards; Prepaid cards; Packaged accounts
Lending products | product | Home loans; Personal loans; Car finance; Business loans; Syndicated loans; Green loans
Investment products | product | Mutual funds; Model portfolios; Structured products; Pension plans; Share trading
Insurance products | product | Life insurance; Home insurance; Payment protection; Travel insurance
Business products | product | Cash pooling; Trade finance; Factoring; Leasing; Merchant services
Product information | data | Product catalogue; Terms and conditions; Product documents; Fee schedules

# Sales and advice | Sales | 1.2 | 3.0
Lead management | service | Lead capture; Lead scoring; Lead routing; Lead follow-up
Retail advice | service | First home advice; Everyday banking advice; Savings advice; Retirement advice; Insurance advice
Business advice | service | Start-up advice; Growth finance advice; Working capital advice; Succession advice
Wealth advice | service | Investor profiling; Portfolio advice; Estate planning; Philanthropy advice
Corporate coverage | service | Account planning; Deal origination; Pitch preparation; Relationship review
Offer management | service | Quotation; Price negotiation; Offer approval; Contract signing
Sales steering | market | Sales targets; Sales pipeline; Sales incentives; Sales coaching
Partner sales | service | Broker network; Dealer finance; Partner onboarding; Embedded finance

# Customer service | Service | 1.3 | 2.8
Onboarding | service | Identity verification; Know your customer; Account opening; Welcome programme; Digital access
Self-service | service | Mobile bank; Online bank; Business portal; Virtual assistant; Self-service machines
Contact centre | service | Telephone service; Chat service; Secure mail; Video meetings; Call routing
Branch service | service | Branch appointments; Counter service; Cash service; Safe deposit boxes
Customer maintenance | service | Address changes; Mandates; Name changes; Deceased customers; Account closure
Complaints | service | Complaint registration; Complaint resolution; Ombudsman cases; Root cause analysis
Vulnerable customers | service | Financial difficulty support; Accessibility support; Guardianship

# Payments | Payments | 2.2 | 2.9
Payment initiation | process | Mobile payments; File payments; Standing orders; Direct debit; Request to pay
Payment execution | process | Instant payments; Credit transfers; High value payments; Cross-border payments; Internal transfers
Card payments | process | Card authorisation; Card clearing; Card settlement; Card tokens; Card disputes
Merchant acquiring | process | Merchant onboarding; Terminal service; Online checkout; Merchant settlement
Cash management | process | Cash logistics; Cash forecasting; Machine network; Counterfeit handling
Payment schemes | process | Scheme membership; Scheme compliance; Scheme settlement; Scheme changes
Liquidity services | process | Notional pooling; Zero balancing; Virtual accounts; Intraday liquidity

# Lending operations | Lending | 1.9 | 2.7
Credit application | process | Application capture; Document collection; Income verification; Affordability check
Credit decision | risk | Credit scoring; Manual underwriting; Credit committee; Decision explanation
Collateral | process | Property valuation; Collateral registration; Collateral monitoring; Collateral release
Loan fulfilment | process | Loan contracts; Loan payout; Escrow handling; Land registration
Loan servicing | process | Instalment collection; Interest changes; Prepayment; Restructuring; Loan statements
Collections | process | Early arrears; Late arrears; Payment plans; Debt sale; Legal recovery
Lease operations | process | Asset registration; Lease billing; End of lease; Residual value

# Markets and investments | Markets | 1.6 | 3.2
Trading | process | Currency trading; Bond trading; Equity trading; Derivatives trading; Repo trading
Trade processing | process | Trade capture; Trade confirmation; Trade settlement; Margin calls; Collateral transfer
Custody | process | Safekeeping; Corporate actions; Income collection; Proxy voting; Tax reclaims
Fund administration | process | Fund accounting; Net asset value; Unit registration; Fund reporting
Asset management | market | Investment strategy; Portfolio construction; Order execution; Stewardship; Performance attribution
Capital markets | service | Debt issuance; Equity issuance; Loan syndication; Securitisation; Mergers and acquisitions
Market data | data | Price feeds; Reference data; Benchmark rates; Security master

# Risk management | Risk | 1.4 | 3.3
Risk strategy | risk | Risk appetite; Risk culture; Risk policy; Risk taxonomy
Credit risk | risk | Credit portfolio; Counterparty credit; Concentration; Country exposure; Loan impairment
Market risk | risk | Interest rate risk; Currency risk; Credit spread risk; Trading limits
Liquidity risk | risk | Funding risk; Liquidity buffer; Liquidity stress tests; Contingency funding
Operational risk | risk | Risk events; Control testing; Scenario analysis; Third-party risk; Process risk
Model risk | risk | Model inventory; Model validation; Model performance; Algorithm fairness
Resilience | risk | Business continuity; Crisis management; Impact tolerance; Recovery planning
Climate risk | risk | Physical risk; Transition risk; Financed emissions

# Compliance and financial crime | Compliance | 1.5 | 2.6
Regulatory change | risk | Regulation watch; Impact assessment; Rule implementation; Regulator dialogue
Money laundering prevention | risk | Transaction screening; Suspicious activity; Customer risk rating; Enhanced due diligence; Case investigation
Sanctions | risk | Sanctions lists; Name screening; Payment screening; Licence handling
Fraud prevention | risk | Fraud detection; Fraud investigation; Customer refunds; Fraud awareness
Conduct | risk | Product suitability; Market abuse; Conflicts of interest; Gifts and hospitality
Privacy | risk | Privacy impact; Data subject requests; Privacy breaches; Data transfer
Compliance assurance | risk | Compliance testing; Compliance advice; Compliance training; Whistleblowing

# Finance and treasury | Finance | 1.2 | 3.4
Accounting | finance | General ledger; Accounts payable; Accounts receivable; Fixed assets; Intercompany accounts
Financial close | finance | Period close; Consolidation; Account reconciliation; Audit support
Financial reporting | finance | Group accounts; Statutory accounts; Investor reports; Sustainability report
Regulatory reporting | finance | Capital reports; Liquidity reports; Large exposures; Statistical reports; Resolution reports
Performance management | finance | Budget; Forecast; Cost allocation; Business cases; Profitability analysis
Treasury | finance | Funding; Capital planning; Asset and liability management; Hedging; Internal pricing
Tax | finance | Corporate tax; Value added tax; Customer tax reports; Transfer pricing

# Technology and data | Technology | 3.1 | 2.7
Enterprise architecture | technology | Business architecture; Application architecture; Technology standards; Architecture governance
Software delivery | technology | Requirements; Software development; Test automation; Release management; Developer platform
Platform operations | technology | Cloud platform; Mainframe platform; Database platform; Integration platform; End-user devices; Network
Service operations | technology | Service desk; Incident management; Change control; Capacity management; Monitoring
Cyber security | technology | Identity and access; Threat detection; Vulnerability management; Security awareness; Encryption; Incident response
Data management | data | Data governance; Data catalogue; Data quality; Master data; Data lineage
Data platform | technology | Data warehouse; Data streaming; Reporting tools; Data sharing
Artificial intelligence | technology | Machine learning; Language models; Model operations; Responsible intelligence
Technology governance | technology | Technology portfolio; Vendor licences; Technology risk; Technology finance

# Corporate services | Corporate | 0.9 | 2.9
Strategy and transformation | people | Corporate strategy; Programme portfolio; Change adoption; Innovation; Process improvement
Workforce | people | Workforce planning; Recruitment; Onboarding of employees; Mobility; Exit
Development | people | Learning; Leadership; Talent review; Performance dialogue; Skills
Employee services | people | Payroll; Benefits; Time registration; Health and safety; Employee relations
Procurement | process | Sourcing; Supplier contracts; Purchase orders; Supplier performance; Supplier exit
Legal | risk | Legal advice; Contract templates; Litigation; Intellectual property; Company secretary
Property | process | Building portfolio; Facility services; Workplace design; Energy use; Physical security
Sustainability | people | Sustainability strategy; Community investment; Supplier standards; Own emissions
Internal audit | risk | Audit planning; Audit execution; Audit follow-up
`

/** The same numbers each time, so that the file does not change without a reason. */
let state = 20261223
const random = () => {
  state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) | 0
  const t = state ^ (state + Math.imul(state ^ (state >>> 7), 61 | state))
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const pick = (list) => list[Math.floor(random() * list.length)]
const lower = (s) => s[0].toLowerCase() + s.slice(1)
const wave = () => random() + random() + random() - 1.5
/** A number from a text. A new measure uses it, so that the older numbers stay as they are. */
const chance = (text) => {
  let n = 2166136261
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  n = Math.imul(n ^ (n >>> 15), 2246822507)
  n = Math.imul(n ^ (n >>> 13), 3266489909)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
/**
 * For each kind of work: the part that AI can do, the part that the customer sees (both in %),
 * and the longest time that the bank can be without it, in hours.
 */
const nature = {
  market: [58, 12, 120],
  product: [40, 22, 120],
  service: [55, 72, 12],
  process: [68, 24, 12],
  risk: [42, 8, 48],
  finance: [60, 3, 72],
  technology: [48, 4, 8],
  data: [62, 3, 24],
  people: [38, 2, 168],
}
const hours = [0.5, 1, 2, 4, 8, 12, 24, 48, 72, 120, 168, 240]

const roots = []
const leaves = []
const third = []
let domain, weight, level
for (const line of bank.trim().split('\n')) {
  if (!line) continue
  if (line[0] === '#') {
    const [name, short, w, m] = line.slice(2).split(' | ')
    domain = { id: String(roots.length + 1), name, ...(short === name ? {} : { short }), children: [] }
    weight = Number(w)
    level = Number(m)
    roots.push(domain)
    continue
  }
  const [name, kind, names] = line.split(' | ')
  const group = { id: domain.id + '.' + (domain.children.length + 1), name, children: [] }
  domain.children.push(group)
  const mood = level + wave() * 0.7
  // The work of a year in one busy season, for each month.
  const busy = Math.floor(random() * 12),
    base = 58 + random() * 34
  group.load = Array.from({ length: 12 }, (_, i) =>
    Math.round(
      base + Math.max(0, 3 - Math.min((i - busy + 12) % 12, (busy - i + 12) % 12)) * (6 + random() * 12),
    ),
  )
  names.split('; ').forEach((title, i) => {
    const node = { id: group.id + '.' + (i + 1), name: title }
    group.children.push(node)
    third.push(node)
    const own = mood + wave() * 0.6
    // The aspects of a capability are measured at level 3. They apply to all that is below it.
    for (const aspect of ['people', 'process', 'data', 'technology', 'governance'])
      node[aspect] = clamp(Math.round((own + wave() * 1.1) * 2) / 2, 1, 5)
    const [ai, seen, without] = nature[kind]
    const near = (part, middle) => {
      const v = middle + (chance(node.id + part) + chance(part + node.id) - 1) * 55
      return clamp(Math.round(v / 5) * 5, 0, 95)
    }
    node.ai = near('ai', ai)
    node.seen = seen < 5 && chance(node.id) < 0.7 ? 0 : near('seen', seen)
    // A restart takes less time than the bank can wait, in all but a few capabilities.
    const limit = hours.indexOf(without) + Math.round((chance(node.id + 'limit') - 0.5) * 4)
    node.tolerance = hours[clamp(limit, 1, hours.length - 1)]
    node.restart = hours[clamp(Math.round(limit * 0.55 + chance(node.id + 'restart') * 2.4 - 1), 0, 7)]
    node.decision = random() < 0.62 ? 'ours' : random() < 0.75 ? 'theirs' : 'new'
    const importance = clamp(Math.round(3 + wave() * 1.7), 1, 5)
    const fill = (n) => {
      const maturity = clamp(Math.round((own + wave() * 0.7) * 2) / 2, 1, 5)
      const rank = clamp(importance + Math.round(wave() * 0.8), 1, 5)
      n.maturity = maturity
      n.target = clamp(Math.max(maturity, Math.round((2.2 + rank * 0.42 + wave() * 0.5) * 2) / 2), 1, 5)
      n.importance = rank
      n.spend = +(weight * (0.08 + random() ** 3 * 1.4)).toFixed(2)
      n.lead = Math.round(clamp(50 + (maturity - 3) * 14 + wave() * 34, 2, 98))
      n.partner = clamp(Math.round((3 + wave() * 1.6) * 2) / 2, 1, 5)
      n.assessed =
        '202' +
        pick(['4', '5', '5', '6', '6', '6']) +
        '-' +
        String(1 + Math.floor(random() * 11)).padStart(2, '0')
      leaves.push(n)
    }
    // About one in seven stops at level 3.
    if (random() < 0.14) return fill(node)
    const some = work[kind].filter(() => random() < 0.86)
    node.children = some.map((aspect, k) => {
      const child = { id: node.id + '.' + (k + 1), name: title + ' ' + lower(aspect) }
      if (random() < 0.27) {
        const parts = pick(kinds)
        child.children = parts.map((p, j) => {
          const last = { id: child.id + '.' + (j + 1), name: p + ' ' + lower(child.name) }
          fill(last)
          return last
        })
      } else fill(child)
      return child
    })
  })
}

// Links go between capabilities of level 3, as an architect draws them. A supplier has many of them.
const links = []
const seen = new Set()
const at = (name) => third.find((n) => n.name === name)
const add = (from, to, delay) => {
  const key = from.id + ' ' + to.id
  if (from === to || seen.has(key) || seen.has(to.id + ' ' + from.id)) return
  seen.add(key)
  links.push({ from: from.id, to: to.id, delay })
}
const hubs = {
  'Identity and access': 46,
  'Cloud platform': 34,
  'Integration platform': 30,
  'Mainframe platform': 26,
  'Database platform': 24,
  Network: 22,
  'Customer profile': 24,
  'Know your customer': 16,
  'General ledger': 14,
  'Reference data': 12,
  'Name screening': 9,
  'Data warehouse': 16,
}
for (const [name, n] of Object.entries(hubs))
  for (let i = 0; i < n; i++) add(at(name), pick(third), pick([0, 1, 1, 2, 4, 8, 24]))
for (const node of third) {
  const [d, g] = node.id.split('.')
  const near = third.filter((t) => t.id.startsWith(d + '.' + g + '.') && t !== node)
  const wide = third.filter((t) => t.id.startsWith(d + '.') && !near.includes(t))
  if (random() < 0.75) add(node, pick(near), pick([1, 2, 4, 8, 24]))
  if (random() < 0.45) add(node, pick(wide), pick([4, 8, 24, 72]))
  if (random() < 0.3) add(node, pick(third), pick([8, 24, 72, 168]))
}

const ids = (...names) =>
  names.map((n) => at(n)?.id ?? roots.flatMap((r) => r.children).find((g) => g.name === n)?.id ?? fail(n))
function fail(name) {
  throw new Error('No capability has the name ' + name)
}
const journey = (id, name, ...steps) => ({
  id,
  name,
  capabilities: ids(...steps),
})
/** A journey with times: each step begins before the last one ends. */
const timed = (id, name, ...steps) => {
  let t = 0
  return {
    ...journey(id, name),
    capabilities: ids(...steps).map((capability) => {
      const start = +t.toFixed(1),
        long = 1 + random() * 2
      t += long * 0.7
      return { capability, start, end: +(start + long).toFixed(1) }
    }),
  }
}
const unit = (id, name, color, ...names) => ({ id, name, color, capabilities: ids(...names) })
const system = (id, name, layer, state, ...names) => ({
  id,
  name,
  layer,
  state,
  capabilities: ids(...names),
})
const model = {
  $schema: '../schema/model-v1.json',
  id: 'universal-bank',
  name: 'Universal bank',
  description: 'An invented bank with five levels. Some branches stop at level 3 or level 4.',
  source: 'Invented data. The model shows how CapViz works with about 3,000 capabilities.',
  asOf: '2026-12-01',
  measures: {
    maturity: { label: 'Maturity', role: 'maturity', domain: [1, 5] },
    target: { label: 'Target', role: 'target', domain: [1, 5] },
    importance: { label: 'Strategic importance', role: 'importance', domain: [1, 5] },
    spend: { label: 'Yearly spend', role: 'cost', unit: 'million euro', aggregate: 'sum' },
    lead: { label: 'Lead over the market', role: 'advantage', unit: 'points', domain: [0, 100] },
    tolerance: { label: 'Impact tolerance', role: 'tolerance', unit: 'hours' },
    restart: { label: 'Restart time', role: 'restart', unit: 'hours' },
    assessed: { label: 'Last assessment', role: 'assessed' },
    ai: { label: 'Work that AI can do', role: 'automation', unit: '%', domain: [0, 100] },
    seen: { label: 'Seen by the customer', role: 'visibility', unit: '%', domain: [0, 100] },
    ...Object.fromEntries(
      ['People', 'Process', 'Data', 'Technology', 'Governance'].map((label) => [
        label.toLowerCase(),
        { label, role: 'aspect', domain: [1, 5] },
      ]),
    ),
    load: {
      label: 'Load',
      role: 'load',
      unit: '%',
      limit: 100,
      domain: [0, 160],
      labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    },
    partner: { label: 'Partner bank', role: 'partner', domain: [1, 5] },
    decision: {
      label: 'Decision',
      role: 'decision',
      type: 'category',
      categories: { ours: 'Keep ours', theirs: 'Use theirs', new: 'Build new' },
    },
  },
  roots,
  links,
  sets: {
    products: {
      label: 'Products',
      role: 'products',
      items: [
        journey(
          'home-loan',
          'Home loan',
          'First home advice',
          'Income verification',
          'Credit scoring',
          'Property valuation',
          'Loan contracts',
          'Loan payout',
          'Land registration',
          'Instalment collection',
        ),
        journey(
          'current-account',
          'Current account',
          'Identity verification',
          'Know your customer',
          'Account opening',
          'Mobile bank',
          'Card authorisation',
          'Instant payments',
          'Direct debit',
        ),
        journey(
          'business-loan',
          'Business loan',
          'Growth finance advice',
          'Document collection',
          'Manual underwriting',
          'Credit committee',
          'Collateral registration',
          'Loan contracts',
          'Loan payout',
        ),
        journey(
          'fund-saving',
          'Fund saving',
          'Savings advice',
          'Investor profiling',
          'Order execution',
          'Unit registration',
          'Net asset value',
          'Safekeeping',
        ),
      ],
    },
    units: {
      label: 'Organisation units',
      role: 'units',
      items: [
        unit(
          'personal',
          'Personal customers',
          '#1F5FA8',
          'Retail advice',
          'Lead management',
          'Branch service',
          'Contact centre',
          'Customer maintenance',
          'Vulnerable customers',
          'Marketing',
          'Customer strategy',
          'Customer data',
          'Self-service',
          'Insurance products',
          'Accounts and cards products',
          'Offer management',
          'Onboarding',
        ),
        unit(
          'business',
          'Business customers',
          '#E0662F',
          'Business advice',
          'Partner sales',
          'Business products',
          'Merchant acquiring',
          'Lease operations',
          'Liquidity services',
          'Lending products',
          'Trade finance',
        ),
        unit(
          'large',
          'Large companies',
          '#A8315A',
          'Corporate coverage',
          'Trading',
          'Capital markets',
          'Trade processing',
          'Custody',
          'Asset management',
          'Fund administration',
          'Market data',
          'Wealth advice',
          'Investment products',
        ),
        unit(
          'operations',
          'Group operations',
          '#F0B32E',
          'Payment initiation',
          'Payment execution',
          'Card payments',
          'Cash management',
          'Credit application',
          'Loan fulfilment',
          'Loan servicing',
          'Collections',
          'Collateral',
          'Payment schemes',
          'Complaints',
          'Credit decision',
        ),
        unit(
          'risk',
          'Group risk',
          '#7B4BB8',
          'Risk strategy',
          'Credit risk',
          'Market risk',
          'Liquidity risk',
          'Operational risk',
          'Model risk',
          'Resilience',
          'Money laundering prevention',
          'Sanctions',
          'Conduct',
          'Climate risk',
          'Regulatory change',
          'Fraud prevention',
          'Privacy',
          'Compliance assurance',
        ),
        unit(
          'finance',
          'Group finance',
          '#2E7D4F',
          'Accounting',
          'Financial close',
          'Financial reporting',
          'Regulatory reporting',
          'Treasury',
          'Tax',
          'Performance management',
          'Sales steering',
        ),
        unit(
          'technology',
          'Technology',
          '#6B52C8',
          'Enterprise architecture',
          'Software delivery',
          'Platform operations',
          'Service operations',
          'Cyber security',
          'Data platform',
          'Artificial intelligence',
          'Self-service',
          'Technology governance',
          'Data management',
        ),
        unit(
          'staff',
          'Group functions',
          '#9DB2BC',
          'Workforce',
          'Development',
          'Employee services',
          'Procurement',
          'Legal',
          'Property',
          'Sustainability',
          'Internal audit',
          'Communication',
          'Brand',
          'Market insight',
          'Strategy and transformation',
          'Product strategy',
          'Customer analytics',
          'Product information',
        ),
      ],
    },
    systems: {
      label: 'Technology',
      role: 'systems',
      layers: ['Applications', 'Shared platforms', 'Data stores', 'Infrastructure'],
      items: [
        system(
          'campaign',
          'Campaign suite',
          'Applications',
          'supported',
          'Marketing',
          'Customer analytics',
          'Brand',
          'Communication',
        ),
        system(
          'crm',
          'Customer desk',
          'Applications',
          'supported',
          'Lead management',
          'Contact centre',
          'Customer maintenance',
          'Complaints',
          'Branch service',
          'Vulnerable customers',
          'Corporate coverage',
        ),
        system(
          'mobile',
          'Mobile bank',
          'Applications',
          'supported',
          'Self-service',
          'Payment initiation',
          'Onboarding',
        ),
        system(
          'advice',
          'Advice desktop',
          'Applications',
          'ending',
          'Retail advice',
          'Business advice',
          'Wealth advice',
          'Offer management',
        ),
        system(
          'loan',
          'Loan engine',
          'Applications',
          'ending',
          'Credit application',
          'Credit decision',
          'Loan fulfilment',
          'Loan servicing',
          'Collateral',
          'Lease operations',
        ),
        system('collect', 'Collection centre', 'Applications', 'supported', 'Collections'),
        system(
          'trade',
          'Trade desk',
          'Applications',
          'supported',
          'Trading',
          'Trade processing',
          'Capital markets',
          'Asset management',
        ),
        system('custody', 'Custody ledger', 'Applications', 'ended', 'Custody', 'Fund administration'),
        system(
          'crime',
          'Crime watch',
          'Applications',
          'supported',
          'Money laundering prevention',
          'Sanctions',
          'Fraud prevention',
        ),
        system(
          'risk',
          'Risk engine',
          'Applications',
          'supported',
          'Credit risk',
          'Market risk',
          'Liquidity risk',
          'Risk strategy',
          'Operational risk',
          'Model risk',
          'Climate risk',
          'Treasury',
        ),
        system(
          'ledger',
          'Finance ledger',
          'Applications',
          'ending',
          'Accounting',
          'Financial close',
          'Financial reporting',
          'Tax',
        ),
        system(
          'people',
          'People suite',
          'Applications',
          'supported',
          'Workforce',
          'Development',
          'Employee services',
        ),
        system('partner', 'Partner portal', 'Applications', 'supported', 'Partner sales'),
        system(
          'control',
          'Control register',
          'Applications',
          'supported',
          'Conduct',
          'Privacy',
          'Compliance assurance',
          'Internal audit',
          'Legal',
        ),
        system(
          'plan',
          'Planning suite',
          'Applications',
          'supported',
          'Strategy and transformation',
          'Enterprise architecture',
          'Technology governance',
          'Sustainability',
          'Property',
        ),
        system(
          'payment',
          'Payment hub',
          'Shared platforms',
          'supported',
          'Payment initiation',
          'Payment execution',
          'Card payments',
          'Merchant acquiring',
          'Liquidity services',
          'Cash management',
          'Payment schemes',
        ),
        system(
          'core',
          'Core bank',
          'Shared platforms',
          'ended',
          'Payment execution',
          'Loan servicing',
          'Customer maintenance',
          'Accounts and cards products',
          'Accounting',
        ),
        system(
          'identity',
          'Identity service',
          'Shared platforms',
          'supported',
          'Onboarding',
          'Self-service',
          'Cyber security',
        ),
        system(
          'flow',
          'Workflow platform',
          'Shared platforms',
          'supported',
          'Complaints',
          'Credit application',
          'Regulatory change',
          'Procurement',
        ),
        system(
          'customer',
          'Customer master',
          'Data stores',
          'supported',
          'Customer data',
          'Onboarding',
          'Customer maintenance',
        ),
        system(
          'catalogue',
          'Product catalogue',
          'Data stores',
          'supported',
          'Product strategy',
          'Lending products',
          'Investment products',
          'Insurance products',
          'Business products',
          'Product information',
        ),
        system(
          'warehouse',
          'Data warehouse',
          'Data stores',
          'ending',
          'Regulatory reporting',
          'Performance management',
          'Customer analytics',
          'Data management',
          'Market insight',
          'Customer strategy',
          'Sales steering',
        ),
        system(
          'lake',
          'Data platform',
          'Data stores',
          'supported',
          'Data platform',
          'Artificial intelligence',
          'Market data',
        ),
        system(
          'mainframe',
          'Mainframe',
          'Infrastructure',
          'ending',
          'Payment execution',
          'Accounting',
          'Loan servicing',
          'Platform operations',
        ),
        system(
          'cloud',
          'Cloud',
          'Infrastructure',
          'supported',
          'Self-service',
          'Data platform',
          'Software delivery',
          'Artificial intelligence',
          'Service operations',
          'Resilience',
        ),
      ],
    },
    journeys: {
      label: 'Journeys',
      role: 'journeys',
      items: [
        timed(
          'join',
          'Join the bank',
          'Lead capture',
          'Identity verification',
          'Know your customer',
          'Customer consent',
          'Account opening',
          'Digital access',
        ),
        timed(
          'buy-home',
          'Buy a home',
          'First home advice',
          'Income verification',
          'Affordability check',
          'Credit scoring',
          'Property valuation',
          'Loan contracts',
          'Loan payout',
          'Land registration',
        ),
        timed(
          'lost-card',
          'Replace a lost card',
          'Telephone service',
          'Card authorisation',
          'Fraud detection',
          'Card tokens',
          'Card disputes',
        ),
        timed(
          'start-company',
          'Start a company',
          'Start-up advice',
          'Know your customer',
          'Mandates',
          'Account opening',
          'Merchant onboarding',
          'File payments',
        ),
        timed(
          'invest',
          'Start to invest',
          'Savings advice',
          'Investor profiling',
          'Product suitability',
          'Order execution',
          'Trade settlement',
          'Safekeeping',
        ),
      ],
    },
    goals: {
      label: 'Goals',
      role: 'goals',
      items: [
        {
          id: 'join-in-minutes',
          name: 'Become a customer in ten minutes',
          capabilities: ids(
            'Identity verification',
            'Know your customer',
            'Account opening',
            'Digital access',
            'Customer consent',
            'Identity and access',
            'Name screening',
          ),
        },
        {
          id: 'home-in-a-day',
          name: 'Answer a home loan in one day',
          capabilities: ids(
            'Income verification',
            'Affordability check',
            'Credit scoring',
            'Property valuation',
            'Loan contracts',
            'Loan payout',
            'Data quality',
            'First home advice',
          ),
        },
        {
          id: 'stop-fraud',
          name: 'Stop fraud before the money leaves',
          capabilities: ids(
            'Fraud detection',
            'Transaction screening',
            'Payment screening',
            'Card authorisation',
            'Instant payments',
            'Threat detection',
            'Machine learning',
          ),
        },
        {
          id: 'always-on',
          name: 'Payments that never stop',
          capabilities: ids(
            'Instant payments',
            'Credit transfers',
            'Card authorisation',
            'Integration platform',
            'Mainframe platform',
            'Incident management',
            'Impact tolerance',
            'Third-party risk',
          ),
        },
        {
          id: 'one-customer',
          name: 'Know each customer as one person',
          capabilities: ids(
            'Customer profile',
            'Household view',
            'Customer value',
            'Behaviour analytics',
            'Next best action',
            'Master data',
            'Data quality',
            'Data governance',
          ),
        },
        {
          id: 'trusted-numbers',
          name: 'Numbers that the regulator trusts',
          capabilities: ids(
            'General ledger',
            'Account reconciliation',
            'Capital reports',
            'Liquidity reports',
            'Large exposures',
            'Data lineage',
            'Data quality',
            'Control testing',
          ),
        },
        {
          id: 'green-bank',
          name: 'Halve the emissions that we finance',
          capabilities: ids(
            'Financed emissions',
            'Transition risk',
            'Green loans',
            'Sustainability strategy',
            'Sustainability report',
            'Supplier standards',
          ),
        },
      ],
    },
    programmes: {
      label: 'Change programmes',
      role: 'programmes',
      items: [
        {
          id: 'core-exit',
          name: 'Core bank exit',
          start: '2027-01',
          end: '2029-06',
          capabilities: ids('Payment execution', 'Loan servicing', 'Accounting', 'Customer maintenance'),
        },
        {
          id: 'one-identity',
          name: 'One identity',
          start: '2027-02',
          end: '2027-12',
          capabilities: ids('Identity and access', 'Onboarding', 'Self-service'),
        },
        {
          id: 'loan-renewal',
          name: 'Loan renewal',
          start: '2027-04',
          end: '2028-10',
          capabilities: ids('Credit application', 'Credit decision', 'Collateral', 'Loan fulfilment'),
        },
        {
          id: 'crime-shield',
          name: 'Crime shield',
          start: '2027-01',
          end: '2028-03',
          capabilities: ids('Money laundering prevention', 'Sanctions', 'Fraud prevention'),
        },
        {
          id: 'data-first',
          name: 'Data first',
          start: '2027-06',
          end: '2029-01',
          capabilities: ids('Data management', 'Data platform', 'Customer data', 'Regulatory reporting'),
        },
        {
          id: 'branch',
          name: 'New branch model',
          start: '2027-09',
          end: '2028-08',
          capabilities: ids('Branch service', 'Contact centre', 'Retail advice', 'Cash management'),
        },
      ],
    },
  },
}

// Last year: about one in twenty of the deeper capabilities was not there, had another name or another place.
const old = (n) => ({ id: n.id, name: n.name, ...(n.children ? { children: n.children.map(old) } : {}) })
const before = roots.map(old)
const all = []
const walk = (n, up) => {
  all.push([n, up])
  n.children?.forEach((c) => walk(c, n))
}
before.forEach((n) => walk(n, null))
for (const [n, up] of all) {
  if (!up || up.children.length < 3 || n.id.split('.').length < 3 || !up.children.includes(n)) continue
  const chance = random()
  if (chance < 0.018) up.children.splice(up.children.indexOf(n), 1)
  else if (chance < 0.032) n.name = pick(['Group ', 'Central ', 'Local ']) + lower(n.name)
  else if (chance < 0.04) up.children.push({ id: n.id + '-old', name: 'Paper ' + lower(n.name) })
  else if (chance < 0.05) {
    const [to] = pick(
      all.filter(([t]) => t.id.split('.').length === n.id.split('.').length - 1 && t.children?.length),
    )
    up.children.splice(up.children.indexOf(n), 1)
    to.children.push(n)
  }
}

// One capability on each line keeps the file small, and a change is still easy to see.
const text = (v) => JSON.stringify(v)
const tree = (n, pad) => {
  const { children, ...own } = n
  if (!children) return pad + text(own)
  return (
    pad +
    text(own).slice(0, -1) +
    ',"children":[\n' +
    children.map((c) => tree(c, pad + ' ')).join(',\n') +
    ']}'
  )
}
const { roots: _, links: __, ...rest } = model
const head = JSON.stringify(rest, null, 1).slice(0, -2)
const out =
  head +
  ',\n "roots": [\n' +
  roots.map((r) => tree(r, '')).join(',\n') +
  '\n ],\n "links": [\n' +
  links.map(text).join(',\n') +
  '\n ],\n "baseline": {"name": "Last year", "roots": [\n' +
  before.map((r) => tree(r, '')).join(',\n') +
  '\n ]}\n}\n'
JSON.parse(out)
writeFileSync(new URL('../models/universal-bank.json', import.meta.url), out)
const count = (n) => 1 + (n.children ?? []).reduce((a, c) => a + count(c), 0)
console.log(
  roots.reduce((a, r) => a + count(r), 0),
  'capabilities,',
  leaves.length,
  'without children,',
  links.length,
  'links,',
  out.length,
  'bytes',
)
