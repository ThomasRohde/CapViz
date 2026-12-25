import { defineView } from './view.js'

export const regatta = defineView({
  id: 'regatta',
  title: 'Regatta',
  question: 'How do we get from today to the target, step by step?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
