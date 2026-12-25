import { defineView } from './view.js'

export const jugglers = defineView({
  id: 'jugglers',
  title: 'Jugglers',
  question: 'Who carries too much, and what has nobody?',
  family: 'overview',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
