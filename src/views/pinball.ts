import { defineView } from './view.js'

export const pinball = defineView({
  id: 'pinball',
  title: 'Pinball',
  question: 'How many times does the work change hands?',
  family: 'connection',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
