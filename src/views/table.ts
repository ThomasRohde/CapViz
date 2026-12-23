import { defineView } from './view.js'

export const table = defineView({
  id: 'table',
  title: 'Round table',
  question: 'Who must be in the room for this change?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
