import { defineView } from './view.js'

export const halves = defineView({
  id: 'halves',
  title: 'Halves',
  question: 'How few capabilities take half of the money?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
