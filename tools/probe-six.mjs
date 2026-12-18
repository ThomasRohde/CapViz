import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { layout, frames, renderSvg } from '../dist/index.js'
import { evaluate } from '../dist/evaluation/index.js'
import { fingerprint } from '../dist/experiments/hash.js'
import { browser } from './browser.mjs'

// New synthetic shapes for a prospective check. Each string is a capability.
// Object keys are group titles. Keep the whole set regardless of the results.
const fixtures = {
  'book-club': [
    'Membership',
    'Reading list',
    'Book selection',
    'Purchasing',
    'Loans',
    'Meetings',
    'Facilitation',
    'Minutes',
    'Author visits',
    'Reminders',
    'Feedback',
  ],
  theatre: {
    Programme: ['Season plan', 'Casting', 'Rights', 'Rehearsals', 'Direction'],
    Venue: ['Stage', 'Lighting', 'Sound', 'Seating', 'Access', 'Cleaning', 'Security'],
    'Box office': ['Sales', 'Exchanges', 'Refunds'],
    Audience: ['Marketing', 'Front of house', 'Hospitality', 'Surveys', 'Accessibility'],
    Finance: ['Budgets', 'Settlements', 'Payroll', 'Sponsorship'],
  },
  ferry: {
    'Sailing plan': {
      Network: ['Routes', 'Schedules', 'Berth slots', 'Capacity'],
      Fleet: ['Allocation', 'Crewing', 'Readiness'],
    },
    'Ticket sales': ['Reservations', 'Fares', 'Boarding cards', 'Refunds', 'Group bookings'],
    'Port operations': {
      Arrival: ['Mooring', 'Unloading', 'Baggage'],
      Departure: ['Check-in', 'Marshalling', 'Loading', 'Clearance'],
    },
    'Onboard service': ['Catering', 'Cabins', 'Retail', 'Announcements', 'Assistance'],
    Safety: ['Briefings', 'Drills', 'Inspections', 'Incident response'],
  },
  bakery: {
    'Product design': ['Recipes', 'Tasting', 'Costing'],
    Production: {
      Preparation: ['Scaling', 'Mixing', 'Dividing', 'Shaping', 'Proofing'],
      Ovens: ['Scheduling', 'Baking', 'Cooling', 'Checks'],
      Finishing: ['Filling', 'Icing', 'Packing', 'Labelling'],
    },
    'Counter sales': ['Display', 'Orders', 'Payments', 'Returns'],
    Deliveries: ['Routing', 'Dispatch'],
  },
  'wildlife-rescue': [
    'Hotline',
    { Intake: ['Triage', 'Registration', 'Transport'] },
    'Biosecurity',
    {
      Treatment: {
        Medical: ['Examination', 'Diagnostics', 'Surgery', 'Medication'],
        Rehabilitation: ['Feeding', 'Exercise', 'Observation'],
      },
    },
    { Release: ['Habitat checks', 'Permits', 'Tracking', 'Follow-up'] },
    'Education',
    { Support: ['Donations', 'Volunteers', 'Supplies'] },
  ],
  'tool-library': {
    Membership: ['Applications', 'Verification', 'Induction', 'Renewals'],
    Inventory: {
      Tools: ['Purchasing', 'Tags', 'Storage'],
      Maintenance: ['Inspection', 'Sharpening', 'Repairs', 'Calibration', 'Retirement'],
    },
    Loans: ['Reservations', 'Collection', 'Returns', 'Extensions', 'Fines', 'Lost tools'],
    Workshop: ['Classes', 'Scheduling', 'Safety', 'Attendance'],
  },
  campground: {
    Reservations: ['Availability', 'Pricing', 'Bookings', 'Cancellations', 'Deposits', 'Groups'],
    Reception: ['Arrivals', 'Site assignment', 'Keys', 'Departures', 'Checkout'],
    'Site care': {
      Grounds: ['Mowing', 'Trees', 'Paths', 'Drainage'],
      Utilities: ['Water', 'Power', 'Waste'],
    },
    'Guest services': ['Shop', 'Rentals', 'Events', 'Local advice'],
    Risk: ['Fire prevention', 'First aid', 'Night patrol', 'Emergency plans', 'Incident logs'],
  },
  orchard: {
    Cultivation: {
      Planting: ['Variety selection', 'Soil preparation', 'Irrigation', 'Rootstock'],
      Protection: ['Frost control', 'Pest control', 'Disease control'],
      Growth: ['Pruning', 'Training', 'Thinning', 'Nutrition', 'Pollination'],
    },
    Harvest: ['Picking', 'Sorting', 'Weighing', 'Transport', 'Yield reporting'],
    Storage: ['Cooling', 'Ripening', 'Monitoring'],
    Sales: ['Contracts', 'Pricing', 'Orders', 'Distribution', 'Invoicing', 'Forecasts'],
    Certification: ['Audit', 'Traceability'],
  },
  radio: [
    { Newsroom: ['Research', 'Reporting', 'Editing', 'Fact checks', 'Bulletins'] },
    'Station identity',
    { Programming: ['Music', 'Schedules', 'Interviews', 'Rights'] },
    { Production: ['Recording', 'Mixing', 'Playout'] },
    'Transmission',
    'Archive',
    { Community: ['Requests', 'Complaints', 'Events', 'Partnerships', 'Membership'] },
    'Sponsorship',
  ],
  'repair-shop': {
    'Front desk': ['Appointments', 'Quotations'],
    Workshop: {
      Intake: ['Inspection', 'Diagnosis', 'Approval'],
      Repairs: ['Parts', 'Labour', 'Calibration', 'Testing', 'Cleaning'],
      Collection: ['Sign-off', 'Warranty', 'Handover'],
    },
    Stores: ['Replenishment', 'Returns', 'Stock counts'],
    Finance: ['Billing', 'Receipts', 'Reporting'],
    Aftercare: ['Reminders', 'Reviews', 'Claims', 'Referrals'],
  },
  'water-utility': {
    Sourcing: { Sources: ['Permits', 'Wells', 'Reservoirs'], Intake: ['Pumping', 'Screens', 'Monitoring'] },
    Treatment: {
      Filtration: ['Dosing', 'Settling', 'Filters'],
      Quality: ['Sampling', 'Analysis', 'Compliance', 'Reporting'],
    },
    Distribution: {
      Pipes: ['Pressure', 'Leakage', 'Repairs', 'Expansion'],
      Storage: ['Tanks', 'Levels', 'Cleaning'],
    },
    'Customer service': {
      Accounts: ['Connections', 'Meters', 'Billing'],
      Support: ['Enquiries', 'Outages', 'Complaints'],
    },
  },
  observatory: {
    Programme: ['Proposals', 'Review', 'Scheduling'],
    Facilities: ['Domes', 'Power', 'Cooling', 'Access'],
    Observing: {
      Instruments: {
        Imaging: ['Camera', 'Filters', 'Focus'],
        Spectra: ['Alignment', 'Detectors', 'Readout'],
      },
      Control: ['Pointing', 'Tracking', 'Guiding', 'Weather', 'Safety'],
    },
    Data: {
      Reduction: ['Calibration', 'Processing', 'Quality'],
      Archive: ['Metadata', 'Preservation', 'Delivery', 'Access rights'],
    },
    Outreach: ['Visits', 'Exhibitions'],
  },
  'regional-hubs': Object.fromEntries(
    ['North', 'West', 'South', 'East', 'Central', 'Coastal', 'Mountain', 'Valley'].map((region, i) => [
      region,
      Object.fromEntries(
        ['Inbound', 'Sorting', 'Storage', 'Outbound', 'Returns', 'Safety', 'Support'].map((area, j) => [
          area,
          [
            'Capacity',
            'Staffing',
            'Equipment',
            'Training',
            'Scheduling',
            'Operations',
            'Quality',
            'Reporting',
          ].slice(0, 3 + ((i * 3 + j * 2) % 6)),
        ]),
      ),
    ]),
  ),
}
const models = Object.entries(fixtures).map(([id, tree], i) => {
  let n = 0
  function children(value) {
    if (Array.isArray(value))
      return value.flatMap((v) => (typeof v === 'string' ? [{ id: 'p' + ++n, name: v }] : children(v)))
    return Object.entries(value).map(([name, v]) => ({ id: 'p' + ++n, name, children: children(v) }))
  }
  const name = id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ')
  return {
    id,
    name,
    roots: i % 2 === 0 ? [{ id: 'head', name, children: children(tree) }] : children(tree),
  }
})
const lab = 'research/reviews/r6-new/'
mkdirSync(lab, { recursive: true })
const save = (file, data) => {
  if (existsSync(file)) assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), data)
  else writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}
save('research/results/r6-new-models.json', models)
const revisions = ['stable', 'flush', 'adaptive'],
  fresh = []
const b = await browser()
try {
  const page = await b.newPage()
  for (const model of models)
    for (const [frame, target] of Object.entries(frames)) {
      const row = { id: model.id, frame },
        maps = {}
      for (const revision of revisions) {
        const map = layout(model, { frame: target, revision })
        assert.deepEqual(map, layout(model, { frame: target, revision }))
        maps[revision] = map
        assert.ok(!map.stats.fallback, model.id)
        const { analysis, violations } = evaluate(model, map)
        assert.deepEqual(violations, [])
        const svg = renderSvg(map)
        await page.setContent('<!doctype html><meta charset="utf-8">' + svg)
        const bounds = await page.evaluate(async () => {
          await document.fonts.ready
          return Array.from(document.querySelectorAll('g[data-id] text'), (e) => {
            const { x, y, width, height } = e.getBBox()
            return [x, y, x + width, y + height]
          })
        })
        assert.equal(bounds.length, map.nodes.length)
        bounds.forEach(([x, y, right, bottom], i) => {
          const n = map.nodes[i]
          assert.ok(
            Math.max(-x, -y, right - n.width, bottom - (n.leaf ? n.height : map.options.titleHeight)) <=
              0.01,
            n.name,
          )
        })
        const { maxAreaRatio, maxAddedHeight, displayType, empty } = analysis.metrics
        row[revision] = {
          svg: fingerprint(svg),
          boxes: bounds.length,
          maxAreaRatio,
          maxAddedHeight,
          displayType,
          empty,
        }
      }
      row.rowChanges = maps.adaptive.nodes.filter((n, j) => n.row !== maps.stable.nodes[j].row).length
      fresh.push(row)
    }
  save('research/results/r6-new.json', {
    revisions,
    fresh,
    checks: { identicalRepeats: true, violations: 0, fallbacks: 0, inkOverflow: 0 },
  })
  console.log(models.length, 'new models', fresh.length, 'cells')
} finally {
  await b.close()
}
