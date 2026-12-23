import { defineView } from './view.js'

export const division = defineView({
  id: 'division',
  title: 'Cell division',
  question: 'What must we cut or copy if one part leaves?',
  family: 'connection',
  guide: 'To do.',
  channels: [],
  draw(c) {
    c.find('To do.')
    c.description = 'To do.'
  },
})
