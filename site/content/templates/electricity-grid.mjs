// The words for the page of the grid company. The model is models/electricity-grid.json.
export default {
  id: 'electricity-grid',
  name: 'Electricity grid company',
  industry: 'Energy and utilities',
  title: 'Business capability map for an electricity distribution grid company',
  description:
    'A complete capability model for a company that builds and runs a local electricity grid. It has 8 domains, 21 groups and 73 capabilities, from the forecast of the load to the work after a storm.',
  ground: '#fff6dd',
  views: ['map', 'shockwave', 'score', 'iris', 'fog', 'loom'],
  typical:
    'A grid company is often strong where a fault is dangerous: control of the large lines, repair and safety. It knows less about the last streets, where electric cars, heat pumps and solar roofs connect. Storms in winter and construction in summer use the same crews.',
  questions: [
    {
      ask: 'If the radio network of the control room stops, what stops in the first four hours?',
      view: 'shockwave',
      params: { capability: 'operational-telecom', hours: 4 },
    },
    {
      ask: 'Who must work together in a winter storm, and when?',
      view: 'score',
      params: { journey: 'a-winter-storm' },
    },
    {
      ask: 'Which scores can we still trust in six months, if nobody assesses them again?',
      view: 'fog',
      params: { months: 6 },
    },
  ],
}
