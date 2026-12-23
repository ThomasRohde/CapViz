import { defineView } from './view.js'

export const ladders = defineView({
  id: 'ladders',
  title: 'Snakes and ladders',
  question: 'What can pull us down, and what lifts us up?',
  family: 'quality',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
