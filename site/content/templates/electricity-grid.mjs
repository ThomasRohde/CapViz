// The words for the page of the grid company. The model is models/electricity-grid.json.
export default {
  id: 'electricity-grid',
  name: 'Electricity grid company',
  industry: 'Electricity grid',
  title: 'Electricity grid capability map: a free template you can edit',
  description:
    'A business capability map for an electricity grid company: {count} capabilities, from planning to storm repair. Download it for Excel. Free, without sign-up.',
  ground: '#fff6dd',
  views: ['loom', 'shockwave', 'score', 'iris', 'fog'],
  typical:
    'In this model, the company is strong where a fault is dangerous: control of the large lines, repair and safety. It knows much less about the last streets, where electric cars, heat pumps and solar roofs connect. Storms in winter and construction in summer use the same crews.',
  questions: [
    {
      ask: 'The telecom network of the control room stops. How many capabilities feel it in one day?',
      view: 'shockwave',
      params: { capability: 'operational-telecom', hours: 24 },
    },
    {
      ask: 'Who must work together in a winter storm, and when?',
      view: 'score',
      params: { journey: 'a-winter-storm' },
    },
    {
      ask: 'How many scores can we still trust in six months, if nobody assesses them again?',
      view: 'fog',
      params: { months: 6 },
    },
  ],
}
