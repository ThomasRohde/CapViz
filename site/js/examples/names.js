import { mount } from '@trohde/capviz'

// Names are sufficient. Add numbers when you have them.
const model = {
  name: 'Coffee shop',
  roots: [
    {
      name: 'Coffee',
      children: [
        { name: 'Buy beans', cost: 9 },
        { name: 'Roast', cost: 6 },
        { name: 'Make espresso', cost: 12 },
      ],
    },
    {
      name: 'Customers',
      children: [
        { name: 'Take orders', cost: 5 },
        { name: 'Serve tables', cost: 7 },
      ],
    },
    {
      name: 'Kitchen',
      children: [
        { name: 'Bake', cost: 8 },
        { name: 'Prepare lunch', cost: 6 },
      ],
    },
  ],
}

const map = mount(document.querySelector('#map'), { model, view: 'map', fit: 'box', fonts: 'atlas' })

// Ask a different question. Each name moves to its new place.
setTimeout(() => map.update({ view: 'territory' }), 1500)
