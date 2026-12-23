import { defineView } from './view.js'

export const iceberg = defineView({
  id: 'iceberg',
  title: 'Iceberg',
  question: 'How much work is below what the customer sees?',
  family: 'connection',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
