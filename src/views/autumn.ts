import { defineView } from './view.js'

export const autumn = defineView({
  id: 'autumn',
  title: 'Autumn',
  question: 'What can we let go, and what does it save?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
