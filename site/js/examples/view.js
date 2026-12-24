import { createAtlas, defineView, draw, shapes, toSvg } from '@trohde/capviz'

// A view of your own gets the same data, colours and text tools as the 22.
const skyline = defineView({
  id: 'skyline',
  title: 'Skyline',
  question: 'Which capabilities are the tall ones?',
  family: 'strategy',
  guide: 'Each tower is a capability. Height is the yearly spend.',
  channels: [{ key: 'height', label: 'Height', kind: 'measure', any: true, hint: 'Add a number.' }],
  draw(c) {
    const spend = c.measure('height')
    const step = c.width / c.atlas.leaves.length
    for (const leaf of c.atlas.leaves) {
      const height = 6 + (spend.part(leaf) ?? 0) * (c.height - 40)
      const box = { x: leaf.index * step, y: c.height - height, width: step - 2, height }
      const tower = shapes.rect(box.x, box.y, box.width, height, { fill: c.color(leaf) })
      c.add(c.cap(leaf, box, {}, tower))
    }
  },
})

const model = await (await fetch('models/retail-bank.json')).json()
const scene = draw(createAtlas(model), skyline, {
  width: 900,
  height: 640,
  encode: { height: 'spend' },
})
document.querySelector('#map').innerHTML = toSvg(scene)
