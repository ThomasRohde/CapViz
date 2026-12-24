import { createAtlas, draw, toSvg } from '@trohde/capviz'

// Keep the field names that you use today. Say once what each one means.
const atlas = createAtlas({
  name: 'Port',
  measures: {
    modenhed: { label: 'Modenhed', role: 'maturity', domain: [1, 5] },
    ambition: { label: 'Ambition', role: 'target', domain: [1, 5] },
  },
  roots: [
    {
      name: 'Ships',
      children: [
        { name: 'Plan arrivals', modenhed: 3, ambition: 4.5 },
        { name: 'Pilot ships', modenhed: 4, ambition: 4 },
        { name: 'Moor ships', modenhed: 3.5, ambition: 4 },
        { name: 'Supply fuel', modenhed: 2, ambition: 3.5 },
      ],
    },
    {
      name: 'Cargo',
      children: [
        { name: 'Unload', modenhed: 4, ambition: 5 },
        { name: 'Store', modenhed: 2.5, ambition: 4 },
        { name: 'Clear customs', modenhed: 1.5, ambition: 4.5 },
        { name: 'Send by rail', modenhed: 2, ambition: 4 },
      ],
    },
    {
      name: 'Safety',
      children: [
        { name: 'Guard the gates', modenhed: 3.5, ambition: 4 },
        { name: 'Fight fires', modenhed: 4.5, ambition: 5 },
        { name: 'Watch the water', modenhed: 2.5, ambition: 4.5 },
      ],
    },
  ],
})

const scene = draw(atlas, 'iris', { width: 900, height: 640, fonts: 'atlas' })
document.querySelector('#map').innerHTML = toSvg(scene)
