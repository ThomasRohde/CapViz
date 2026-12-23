// The words for the page of the university. The model is models/university.json.
export default {
  id: 'university',
  name: 'University',
  industry: 'Higher education',
  title: 'University capability map: a free template you can edit',
  description:
    'A business capability map for a university: {count} capabilities for education, research and support. Download it for Excel. Free, without sign-up.',
  ground: '#f5effc',
  views: ['periodic', 'patchwork', 'pulse', 'territory', 'bedrock'],
  typical:
    'In this model, almost half of the capabilities have more than one owner, because each faculty plans its own teaching, exams and guidance. Teaching and research take about two thirds of the money. The timetable, the student record and the sign-in cost little, but each student and each teacher needs them on the first day of the semester.',
  questions: [
    {
      ask: 'Which work do we do in many places?',
      view: 'patchwork',
    },
    {
      ask: 'If nobody can sign in, what stops on the same day?',
      view: 'shockwave',
      params: { capability: 'digital-identity', hours: 24 },
    },
    {
      ask: 'Where do our change programmes meet at the same time?',
      view: 'loom',
    },
  ],
}
