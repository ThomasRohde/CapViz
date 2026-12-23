export default {
  id: 'online-retailer',
  name: 'Online retailer',
  industry: 'Online retail',
  title: 'Online retail capability map: a free template you can edit',
  description:
    'A complete business capability map for an online shop: 91 capabilities with descriptions, from range and pricing to returns. Download it for Excel. Free, without sign-up.',
  ground: '#fbeee6',
  cover: 'pulse',
  views: ['map', 'territory', 'pulse', 'transit', 'relief', 'iris', 'shockwave'],
  typical:
    'A customer sees the shop, but most of the money goes to other places. In this model, marketing, the warehouse and delivery take more than half of it. The shop itself is strong. Return inspection and product records are weak, and the load is highest in November and December.',
  questions: [
    { ask: 'When can we change our systems without a risk to the high season?', view: 'pulse' },
    { ask: 'Where do we pay a lot for weak work?', view: 'relief', finding: 1 },
    { ask: 'Which weak step do customers meet on more than one journey?', view: 'transit', finding: 1 },
  ],
}
