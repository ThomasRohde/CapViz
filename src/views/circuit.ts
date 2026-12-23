import { defineView } from './view.js'

export const circuit = defineView({
  id: 'circuit',
  title: 'Circuit board',
  question: 'Where can AI help, and are we ready for it?',
  family: 'quality',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
