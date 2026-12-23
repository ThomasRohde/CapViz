import { defineView } from './view.js'

export const arrivals = defineView({
  id: 'arrivals',
  title: 'Arrivals',
  question: 'When does each capability reach its target?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
