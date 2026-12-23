export default {
  id: 'insurer',
  name: 'Insurer',
  industry: 'Non-life insurance',
  title: 'Non-life insurance capability map: a free template you can edit',
  description:
    'A business capability map for a non-life insurer: {count} capabilities with descriptions, from pricing to claims. Download it for Excel. Free, without sign-up.',
  ground: '#bfe3ea',
  cover: 'iris',
  views: ['territory', 'iris', 'bedrock', 'shockwave', 'pulse', 'transit'],
  typical:
    'A customer pays each year, and often meets the insurer again only after a loss. In this model, claims and technology take {share:claims+technology} of the running cost, without claim payments. Policy administration and billing stand on the oldest systems. Prices, reserves and reinsurance use the same facts about risks, so one large storm tests all of them.',
  questions: [
    { ask: 'Which gaps do we close first?', view: 'iris', finding: 1 },
    { ask: 'Which old systems hold us back?', view: 'bedrock' },
    {
      ask: 'The IT systems stop on a Monday morning. Who feels it first?',
      view: 'shockwave',
      finding: 1,
      params: { capability: 'platform-operations', hours: 24 },
    },
  ],
}
