export default {
  id: 'insurer',
  name: 'Insurer',
  industry: 'Non-life insurance',
  title: 'Non-life insurance capability map: a free template you can edit',
  description:
    'A business capability map for a non-life insurer: {count} capabilities with descriptions, from pricing to claims. Download it for Excel. Free, without sign-up.',
  ground: '#bfe3ea',
  cover: 'forecast',
  views: ['map', 'ladders', 'iris', 'bedrock', 'clockwork', 'forecast', 'division'],
  typical:
    'A customer pays each year, and often meets the insurer again only after a loss. In this model, claims and technology take {share:claims+technology} of the running cost, without claim payments. Policy administration and billing stand on the oldest systems. Prices, reserves and reinsurance use the same facts about risks, so one large storm tests all of them.',
  questions: [
    { ask: 'What can pull down our best work?', view: 'ladders' },
    { ask: 'Where do we wait for ourselves after a storm?', view: 'clockwork' },
    { ask: 'What must we copy if we sell the travel cover?', view: 'division' },
  ],
}
