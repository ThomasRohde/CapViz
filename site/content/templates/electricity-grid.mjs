// The words for the page of the grid company. The model is models/electricity-grid.json.
export default {
  id: 'electricity-grid',
  name: 'Electricity grid company',
  industry: 'Electricity grid',
  title: 'Electricity grid capability map: a free template you can edit',
  description:
    'A business capability map for an electricity grid company: {count} capabilities, from planning to storm repair. Download it for Excel. Free, without sign-up.',
  ground: '#fff6dd',
  cover: 'orchard',
  views: ['map', 'loom', 'score', 'eyes', 'orchard', 'ascent', 'contact'],
  typical:
    'In this model, the company is strong where a fault is dangerous: control of the large lines, repair and safety. It knows much less about the last streets, where electric cars, heat pumps and solar roofs connect. Storms in winter and construction in summer use the same crews.',
  questions: [
    {
      ask: 'The telecom network of the control room stops for eight hours. How far does the failure go?',
      view: 'outage',
      params: { capability: 'operational-telecom', hours: 8 },
    },
    { ask: 'Which gaps does nobody work on?', view: 'eyes' },
    {
      ask: 'Who must work together in a winter storm, and when?',
      view: 'score',
      params: { journey: 'a-winter-storm' },
    },
  ],
}
