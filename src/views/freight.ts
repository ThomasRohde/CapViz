import { defineView } from './view.js'

export const freight = defineView({
  id: 'freight',
  title: 'Goods yard',
  question: 'Who needs whom, name by name?',
  family: 'connection',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
