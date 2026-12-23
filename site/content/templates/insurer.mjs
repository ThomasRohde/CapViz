export default {
  id: 'insurer',
  name: 'Insurer',
  industry: 'Insurance',
  title: 'Insurance capability map: a free template you can edit',
  description:
    'A complete business capability map for a general insurer: 93 capabilities with descriptions, from pricing to claims. Download it for Excel. Free, without sign-up.',
  ground: '#bfe3ea',
  cover: 'iris',
  views: ['map', 'territory', 'iris', 'bedrock', 'shockwave', 'pulse', 'transit'],
  typical:
    'An insurer sells a promise, and keeps it when a claim comes. In this model, claims and technology take 40% of the money, and policies stand on the oldest systems. Prices, reserves and reinsurance use the same facts about risks, so a large storm tests all of them at the same time.',
  questions: [
    { ask: 'Are we ready for the next storm?', view: 'iris', finding: 1 },
    { ask: 'Which old systems hold us back?', view: 'bedrock' },
    {
      ask: 'The platforms stop on a Monday morning. Who feels it first?',
      view: 'shockwave',
      params: { capability: 'platform-operations', hours: 24 },
    },
  ],
}
