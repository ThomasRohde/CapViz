import { defineView } from './view.js'

export const jigsaw = defineView({
  id: 'jigsaw',
  title: 'Jigsaw',
  question: 'What does the model not know yet?',
  family: 'quality',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
