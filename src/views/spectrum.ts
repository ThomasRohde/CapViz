import { defineView } from './view.js'

export const spectrum = defineView({
  id: 'spectrum',
  title: 'Spectrum',
  question: 'Who does the same work?',
  family: 'overview',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
