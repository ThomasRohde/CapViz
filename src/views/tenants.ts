import { defineView } from './view.js'

export const tenants = defineView({
  id: 'tenants',
  title: 'Tenants',
  question: 'Which systems do this work, and where do too many do the same?',
  family: 'overview',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
