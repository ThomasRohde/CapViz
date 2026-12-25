import { defineView } from './view.js'

export const chains = defineView({
  id: 'chains',
  title: 'Weakest link',
  question: 'Which goal breaks first, and at which capability?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
