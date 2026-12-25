import { defineView } from './view.js'

export const stadium = defineView({
  id: 'stadium',
  title: 'Stadium',
  question: 'Which few of all our capabilities need us first?',
  family: 'quality',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
