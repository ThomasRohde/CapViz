// The words for the page of the university. The model is models/university.json.
export default {
  id: 'university',
  name: 'University',
  industry: 'Higher education',
  title: 'Business capability map for a university',
  description:
    'A complete capability model for education, research and all the services around them. It has 8 domains, 23 groups and 74 capabilities, and you can start with it today.',
  ground: '#f5effc',
  views: ['map', 'patchwork', 'periodic', 'pulse', 'territory', 'bedrock'],
  typical:
    'A university does much of its work many times, because each faculty plans courses, exams and guidance in its own way. Teaching and research take most of the money. The timetable, the student record and the sign-in cost little, but each student and each teacher needs them on the first day of the semester.',
  questions: [
    {
      ask: 'Which work do all faculties do on their own?',
      view: 'patchwork',
      params: {},
    },
    {
      ask: 'If nobody can sign in, what stops on the same day?',
      view: 'shockwave',
      params: { capability: 'digital-identity', hours: 24 },
    },
    {
      ask: 'Where do our change programmes meet at the same time?',
      view: 'loom',
      params: {},
    },
  ],
}
