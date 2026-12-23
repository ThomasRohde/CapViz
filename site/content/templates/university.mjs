// The words for the page of the university. The model is models/university.json.
export default {
  id: 'university',
  name: 'University',
  industry: 'Higher education',
  title: 'University capability map: a free template you can edit',
  description:
    'A business capability map for a university: {count} capabilities for education, research and support. Download it for Excel. Free, without sign-up.',
  ground: '#f5effc',
  cover: 'constellations',
  views: ['map', 'spectrum', 'patchwork', 'constellations', 'table', 'arrivals', 'garden'],
  typical:
    'In this model, almost half of the capabilities have more than one owner, because each faculty plans its own teaching, exams and guidance. Teaching and research take about two thirds of the money. The timetable, the student record and the sign-in cost little, but each student and each teacher needs them on the first day of the semester.',
  questions: [
    { ask: 'Which faculties do the same work?', view: 'spectrum' },
    { ask: 'Who must be in the room for the new science building?', view: 'table' },
    { ask: 'When do all our changes arrive?', view: 'arrivals', finding: 1 },
  ],
}
