import { defineView } from './view.js'

export const clockwork = defineView({
  id: 'clockwork',
  title: 'Clockwork',
  question: 'Where do we wait for ourselves?',
  family: 'connection',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
