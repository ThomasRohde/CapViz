import { defineView } from './view.js'

export const constellations = defineView({
  id: 'constellations',
  title: 'Constellations',
  question: 'Which capabilities belong together, whatever the organisation chart says?',
  family: 'overview',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
