import { defineView } from './view.js'

export const receipt = defineView({
  id: 'receipt',
  title: 'Receipt',
  question: 'What does each product cost, line by line?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
