import { defineView } from './view.js'

export const orchard = defineView({
  id: 'orchard',
  title: 'Orchard',
  question: 'Which improvement gives the most for the least effort?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
