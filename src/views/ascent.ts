import { defineView } from './view.js'

export const ascent = defineView({
  id: 'ascent',
  title: 'Ascent',
  question: 'What must we improve first?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
