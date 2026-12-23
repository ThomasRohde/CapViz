import { defineView } from './view.js'

export const forecast = defineView({
  id: 'forecast',
  title: 'Forecast',
  question: 'Where does trouble come in the next months?',
  family: 'change',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
