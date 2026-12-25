import { groundOf } from '../scene/theme.js'
import { tones } from './tenants-art.js'
import { homesOf } from './tenants-homes.js'
import { planOf, smallest } from './tenants-plan.js'
import { drawBoard, drawHouse, drawPlot, drawSky, drawStreet } from './tenants-street.js'
import { findings, legend, notes } from './tenants-words.js'
import { count, defineView } from './view.js'

export const tenants = defineView({
  id: 'tenants',
  title: 'Tenants',
  question: 'Which systems do this work, and where do too many do the same?',
  family: 'overview',
  guide:
    'Each house is a capability, and each floor is a system that supports it. Systems in one yellow window support the same part. A closed shutter is a system that must leave. Select a floor to see its other houses.',
  limit: 110,
  most: 420,
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#EAF0F1', '#0B1820'),
  channels: [
    {
      key: 'systems',
      label: 'Systems',
      kind: 'set',
      roles: ['systems'],
      hint: 'Add a set of systems with the role "systems". Each one lists the capabilities that it supports.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance, to name the most important capabilities first.',
    },
  ],
  params: (data) => [
    {
      key: 'system',
      label: 'System',
      type: 'choice',
      options: [
        { value: '', label: 'All systems' },
        ...homesOf(data.atlas, data.set('systems')!)
          .tenants.filter((t) => t.listed)
          .map((t) => ({ value: t.item.id, label: t.name + ' (' + t.homes + ')' })),
      ],
      default: '',
    },
  ],
  draw(c) {
    const set = c.set('systems')!
    const homes = homesOf(c.atlas, set)
    const t = tones(c)
    const chosen = homes.tenants.find((q) => q.item.id === c.param('system'))
    notes(c, homes)
    findings(c, homes, chosen)
    c.description =
      count(homes.streets.length, 'street') +
      ' with a house for each capability. Each floor of a house has the name of one system.'

    const { plan, lack } = c.keep('plan', () => planOf(c, homes, 30))
    // The names on the floors must stay readable, so a small drawing gets more room. When the host asks for a
    // size of the names on the screen, more room does not help.
    if (lack > 1 && c.text.floor <= smallest) c.enlarge = Math.min(1.6, lack)
    if (!plan) return
    const plots = plan.rows.flatMap((r) => r.blocks.flatMap((b) => b.plots))
    legend(
      c,
      t,
      homes,
      chosen,
      plots.some((q) => q.named < q.house.floors),
    )
    let house = 0
    c.add(drawSky(c, plan), drawBoard(c, t, homes.tenants.slice(0, 3), chosen, 12.5))
    for (const { blocks, ground, names } of plan.rows)
      for (const b of blocks)
        c.add(
          drawStreet(c, plan, b, ground + names),
          b.plots.map((plot) => {
            const odd = house++ % 2 === 1
            return plot.house.floors
              ? drawHouse(c, t, plan, plot, ground, odd, chosen)
              : drawPlot(c, plan, plot, ground, !!chosen)
          }),
        )
  },
})
