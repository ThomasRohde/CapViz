import assert from 'node:assert/strict'
import { read } from '../../cli/data.mjs'
import { archetypes, profile } from '../../dist/research/archetypes.js'
import { dir, save, digest, readJson, lock } from './lock.mjs'

// Hand-specified service domains and branching patterns. Numbers are leaf counts,
// a dash is a standalone leaf, plus separates subgroups. A dot adds a deeper tier.
const specs = {
  flat: [
    ['Watch appraisal', 'Intake|Valuation|Certification|Return'],
    ['Language tutoring', 'Placement|Lesson design|Scheduling|Teaching|Assessment'],
    ['Flower stall', 'Sourcing|Conditioning|Display|Bouquets|Sales|Delivery'],
    ['Custom framing', 'Design|Measurement|Quotation|Cutting|Mounting|Glazing|Finishing|Collection'],
    ['Piano tuning', 'Bookings|Travel|Inspection|Pitch analysis|Tuning|Regulation|Voicing|Repairs|Billing'],
    [
      'Letterpress',
      'Design|Typesetting|Proofing|Paper supply|Ink mixing|Plate making|Printing|Drying|Packing|Shipping',
    ],
    [
      'Dog walking',
      'Enrolment|Key custody|Route planning|Pickup|Walking|Water breaks|Feeding|Medication|Drop off|Visit reports|Invoicing|Renewals',
    ],
    [
      'Kite school',
      'Registration|Forecasting|Coaching|Equipment hire|Site access|Safety briefing|Rigging|Demonstration|Launch|Flight control|Landing|Rescue|Inspection|Storage|Feedback|Payments',
    ],
    [
      'Marathon timing',
      'Race setup|Registration|Number issue|Chip issue|Course survey|Mat placement|Start control|Clock sync|Split times|Finish capture|Data checks|Corrections|Disputes|Rankings|Results|Certificates|Chip returns',
    ],
    [
      'Community choir',
      'Auditions|Repertoire|Arranging|Parts|Rehearsals|Conducting|Venues|Bookings|Tickets|Publicity|Costumes|Sound checks|Performance|Recording|Archiving|Membership|Dues|Fundraising',
    ],
    [
      'Estate clearance',
      'Enquiries|Access|Valuation|Inventory|Photography|Labelling|Sorting|Sales|Donations|Packing|Storage|Transport|Recycling|Disposal|Cleaning|Repairs|Handover|Billing|Reporting',
    ],
    [
      'Photo booth hire',
      'Bookings|Pricing|Templates|Branding|Props|Cameras|Lighting|Calibration|Connectivity|Transport|Setup|Hosting|Printing|Galleries|Sharing|Consent|Retention|Dismantling|Repairs|Accounts',
    ],
  ],
  grid: [
    ['Coffee roaster', 'Beans|Roasting|Orders|Tasting', '4 7 3 6'],
    ['Canoe rental', 'Fleet|Bookings|River safety|Returns|Instruction', '7 3 5 4 2'],
    ['Tile showroom', 'Showroom|Samples|Quotations|Supply|Installers|Guarantees', '3 5 7 6 4 3'],
    ['Climbing gym', 'Membership|Routes|Equipment|Coaching|Events', '5 8 3 7 4'],
    ['Costume hire', 'Wardrobe|Alterations|Loans', '8 5 11'],
    ['Garden design', 'Leads|Survey|Plans|Materials|Installation|Maintenance|Billing', '2 3 8 4 6 3 2'],
    ['Food testing', 'Sampling|Chemistry|Microbiology|Reporting', '6 6 6 5'],
    ['Miniature golf', 'Grounds|Visitors|Tournaments|Cafe|Merchandise|Staff', '7 4 3 8 3 5'],
    ['Bike courier', 'Orders|Riders|Routing|Deliveries|Claims', '4 4 9 3 7'],
    [
      'Cost consultancy',
      'Forecasts|Estimates|Tenders|Contracts|Risk|Valuation|Accounts|Audit',
      '3 8 3 4 6 4 3 2',
    ],
    ['Animation school', 'Admissions|Drawing|Motion|Sound|Screenings', '2 8 10 5 3'],
    ['Dog grooming', 'Customers|Coat care|Wellbeing|Retail', '4 9 6 2'],
  ],
  mixed: [
    ['Election service', 'Registration|Ballots|Polling|Observers|Counting|Certification', '3+4 - 7 - 5 -'],
    ['Conference bureau', 'Bids|Venues|Programme|Sponsors|Hosting|Surveys', '- 4 4+5 3 6 -'],
    ['Sailing regatta', 'Entries|Crews|Course|Signals|Safety|Results', '4 - 3+4 - 7 3'],
    ['Estate auction', 'Lots|Catalogue|Marketing|Bidding|Payments|Disputes|Collection', '6 4 - 5+3 4 - 3'],
    ['Planetary research', 'Ethics|Fieldwork|Samples|Laboratory|Archives', '- 6 4 5+4 -'],
    ['Circus tour', 'Artists|Venues|Transport|Rigging|Show|Safety|Media', '4+3 5 - 3 6 - -'],
    ['Emergency shelter', 'Hotline|Reception|Housing|Supplies|Meals|Security|Exit', '- 5 2+3+4 - 4 3 -'],
    ['Stunt coordination', 'Script|Casting|Training|Insurance|Production|Review', '- 5 4 - 6+5 2'],
    ['Silent retreat', 'Bookings|Arrivals|Lodging|Meals|Guidance|Departure', '6 - 4+5 5 - 3'],
    ['Design awards', 'Nomination|Entries|Jury|Shortlist|Ceremony|Press|Archive', '- 6 3+4 - 8 3 -'],
    ['Clock tower service', 'Site access|Inspection|Movements|Bells|Dials|Signoff', '- 3 5+4 6 5 -'],
    ['Forensic accounting', 'Mandate|Evidence|Analysis|Hearings|Disclosure|Closure', '- 4+4 7 3+4 - 3'],
  ],
  uneven: [
    ['Seed conservation', 'Collection|Storage|Genetics|Exchange|Standards', '3+5+6 4 3+4 5 2'],
    ['Film restoration', 'Intake|Restoration|Preservation|Licensing', '3 5+4+5 3+5 4'],
    ['Veterinary practice', 'Client care|Clinical work|Pharmacy|Diagnostics|Referrals', '4+4 6+3+4 5 7 3'],
    ['Solar installation', 'Sales|Engineering|Permits|Site work|Support', '5 4+5 2 4+5+3 4'],
    ['Stage lighting', 'Planning|Control|Installation|Touring|Rental|Support', '2 4 5+5 4+3 7 3'],
    ['Mushroom farm', 'Culture|Growing|Harvest|Packing|Sales', '4 3+5+4 6 4 3'],
    ['Balloon expeditions', 'Crews|Ground teams|Flight|Retrieval', '3 5+5 4+6+4 4'],
    ['Classical instrument shop', 'Reception|Instruments|Bow making|Lessons|Supplies', '2 4.3+5 5+4 3 5'],
    ['Cold storage', 'Receiving|Storage|Dispatch|Monitoring|Audit|Energy', '4 3+5+3 5+5 7 2 3'],
    ['Recycling depot', 'Collection|Sorting|Treatment|Markets|Licences', '3+3 5+4+6 5+5 5 3'],
    ['Dialysis clinic', 'Access|Treatment|Equipment|Records|Transport', '4+3 3.4+5+3 5 3 2'],
    ['Canal operations', 'Planning|Locks|Maintenance|Safety|Tolls', '3 7+5 4+4 5 2'],
  ],
  nested: [
    ['Sports broadcasting', 'Rights|Capture|Editing|Distribution', '4+3 4+5 3+4 5'],
    ['Dance company', 'Artists|Rehearsal|Production|Touring|Education', '4+4 6 3+5 5+4 5'],
    ['Mountain rescue', 'Dispatch|Teams|Response|Medical', '5 4+5 5+5 4+3'],
    ['Data centre', 'Facilities|Networks|Security|Applications|Service desk', '5+4 3+3 3+4 7 4'],
    ['Commercial diving', 'Survey|Divers|Operations|Equipment|Recovery', '4 5+3 4+5 6 5'],
    ['Rail signalling', 'Design|Installation|Testing|Control|Engineering|Safety', '4+3 6 4 5+3 6 4'],
    ['Fashion agency', 'Models|Clients|Assignments|Studios|Publicity', '5 4 4+4 3+5 6'],
    ['Translation bureau', 'Projects|Terminology|Translation|Proofing', '3+4 5 4+4+4 6'],
    ['Veteran services', 'Enrolment|Benefits|Advocacy|Training|Outreach', '4 4+3 6 3+3 5'],
    ['Town archives', 'Acquisition|Cataloguing|Conservation|Access', '7 4.3+4 4+5 6'],
    ['Night market', 'Vendors|Logistics|Visitors|Catering|Security', '4+5 4+4 7 4 5+3'],
    ['Oral history', 'Interviews|Recordings|Transcripts|Preservation|Exhibits', '6 4+3 3+4 5 4+5'],
  ],
  poster: [
    [
      'Clinical trials',
      'Study design|Sites|Recruitment|Consent|Treatment|Laboratories|Data|Safety|Monitoring|Reporting',
    ],
    [
      'Space launch',
      'Payloads|Vehicles|Range|Launch|Telemetry|Ground systems|Recovery|Engineering|Mission support',
    ],
    [
      'Property insurance',
      'Products|Pricing|Brokers|Underwriting|Policies|Premiums|Claims|Fraud|Reinsurance|Reserves|Risk',
    ],
    [
      'Semiconductor foundry',
      'Devices|Masks|Wafers|Lithography|Etching|Packaging|Test|Yield|Materials|Shipping',
    ],
    [
      'Timber cooperative',
      'Members|Forests|Nurseries|Harvest|Milling|Storage|Trading|Transport|Conservation',
    ],
    [
      'National census',
      'Planning|Geography|Survey|Enumeration|Returns|Coding|Quality|Analysis|Statistics|Publication',
    ],
    [
      'Mine operations',
      'Exploration|Survey|Extraction|Processing|Haulage|Waste|Safety|Equipment|Closure|Permits|Land',
    ],
    [
      'Petroleum refining',
      'Feedstock|Distillation|Conversion|Blending|Tanks|Inspection|Utilities|Dispatch|Safety',
    ],
    [
      'Customs union',
      'Tariffs|Borders|Traders|Declarations|Duties|Inspection|Intelligence|Seizures|Appeals|Cooperation',
    ],
    [
      'Research grants',
      'Programmes|Applicants|Eligibility|Panels|Evaluation|Awards|Contracts|Payments|Impact|Integrity|Audit',
    ],
    [
      'Ocean fisheries',
      'Licensing|Vessels|Quotas|Catch|Landing|Processing|Trading|Monitoring|Habitats|Enforcement',
    ],
    [
      'Postal service',
      'Addresses|Collection|Sorting|Routing|Depots|Delivery|Parcels|Tracking|International|Customers|Standards',
    ],
  ],
}

const actions =
  'Requests|Scheduling|Capacity|Work orders|Approvals|Exceptions|Reporting|Records|Training|Intake|Forecasts|Resources|Allocation|Delivery|Checks|Feedback|Escalation|Assurance|Planning|Tracking|Reviews|Support|Coordination|Policy|Controls|Quality|Standards|Contracts|Costing|Analysis|Dispatch|Incidents|Compliance|Access|Follow-up|Operations'.split(
    '|',
  )
const stages =
  'Intake|Planning|Delivery|Assurance|Control|Support|Review|Monitoring|Operations|Resources'.split('|')
const shape = (model) => {
  const roots = model.roots ?? [model]
  const visit = (n) => (n.children ?? []).map(visit)
  return JSON.stringify(
    roots.length === 1 && roots[0].children?.length ? visit(roots[0]) : roots.map(visit),
  )
}
const prior = [
  ...read('catalog').map((x) => read(x.id)),
  ...readJson('research/results/r6-new-models.json'),
]
const known = new Set(prior.map(shape))
const ids = new Set(prior.map((m) => m.id))
const generate = (type, [name, titles, pattern], index) => {
  const id = name.toLowerCase().replaceAll(' ', '-')
  assert.ok(!ids.has(id), id)
  ids.add(id)
  let serial = 0
  const node = (title, children) => ({ id: 'n' + ++serial, name: title, ...(children ? { children } : {}) })
  function leaves(count, offset) {
    return Array.from({ length: count }, (_, k) => node(actions[(offset + k) % actions.length]))
  }
  const peers = titles.split('|').map((title, i) => {
    const offset = index * 11 + i * 5
    if (type === 'flat') return node(title)
    if (type === 'poster') {
      const n = 4 + ((index * 7 + i * 3 + i * index) % 4)
      return node(
        title,
        Array.from({ length: n }, (_, j) =>
          node(
            stages[(j + offset) % stages.length],
            leaves(5 + ((i * 3 + j * 5 + index * 7 + i * j) % 5), offset + j * 7),
          ),
        ),
      )
    }
    const token = pattern.split(' ')[i]
    assert.equal(pattern.split(' ').length, titles.split('|').length)
    if (token === '-') return node(title)
    if (!token.includes('+')) return node(title, leaves(Number(token), offset))
    return node(
      title,
      token.split('+').map((t, j) => {
        const counts = t.split('.').map(Number)
        return node(
          stages[(offset + j) % stages.length],
          counts.length === 1
            ? leaves(counts[0], offset + j * 7)
            : counts.map((n, k) =>
                node(stages[(offset + j + k + 3) % stages.length], leaves(n, offset + j * 7 + k * 4)),
              ),
        )
      }),
    )
  })
  const model = { id, name, roots: index % 2 === 0 ? peers : [node(name, peers)] }
  const stats = profile(model)
  assert.equal(stats.archetype, type, id)
  assert.ok(!known.has(shape(model)), 'Duplicate shape ' + id)
  known.add(shape(model))
  return model
}
assert.deepEqual(Object.keys(specs).sort(), Object.keys(archetypes).sort())
export const models = Object.entries(specs).flatMap(([type, items]) => {
  assert.equal(items.length, 12)
  return items.map((item, index) => generate(type, item, index))
})
const manifest = models.map((m) => ({
  id: m.id,
  ...profile(m),
  shape: digest(shape(m)),
  model: digest(JSON.stringify(m)),
}))
if (process.argv.includes('--check'))
  console.table(manifest.map(({ id, archetype, leaves }) => ({ id, archetype, leaves })))
else {
  save(dir + 'families.json', manifest)
  lock('families', [dir + 'rule-lock.json', dir + 'families.json', 'tools/auto-study/families.mjs'])
}
