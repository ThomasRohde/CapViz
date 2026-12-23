// The words for the page of the telecom operator. The model is models/telecom-operator.json.
export default {
  id: 'telecom-operator',
  name: 'Telecom operator',
  industry: 'Telecommunications',
  title: 'Telecom capability map: a free template you can edit',
  description:
    'A business capability map for a telecom operator: {count} capabilities with descriptions, from network to billing. Download it for Excel. Free, without sign-up.',
  ground: '#e8f1ff',
  views: ['shockwave', 'transit', 'bedrock', 'pulse', 'territory'],
  typical:
    'The network takes {share:network-build+network-operations} of the money in this model. The work that connects a customer to it, such as orders, fault diagnosis and the record of each cable, costs little, and many other capabilities need it. New phones in September and the sales in November leave few weeks for a large change.',
  questions: [
    {
      ask: 'If we lose the record of our network, who feels it in one day?',
      view: 'shockwave',
      params: { capability: 'network-inventory', hours: 24 },
    },
    {
      ask: 'Which weak capability is on more than one customer journey?',
      view: 'transit',
      finding: 1,
    },
    {
      ask: 'In which weeks can we change a large system?',
      view: 'pulse',
    },
  ],
}
