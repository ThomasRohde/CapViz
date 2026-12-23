import { defineView } from './view.js'

export const eyes = defineView({
  id: 'eyes',
  title: 'Eyes in the dark',
  question: 'Which gaps does nobody work on?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
