import { defineView } from './view.js'

export const fortress = defineView({
  id: 'fortress',
  title: 'Fortress',
  question: 'Where can a rival break in?',
  family: 'strategy',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
