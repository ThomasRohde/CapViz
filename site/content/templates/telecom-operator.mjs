// The words for the page of the telecom operator. The model is models/telecom-operator.json.
export default {
  id: 'telecom-operator',
  name: 'Telecom operator',
  industry: 'Telecommunications',
  title: 'Telecom capability map: a free template you can edit',
  description:
    'A business capability map for a telecom operator: {count} capabilities with descriptions, from network to billing. Download it for Excel. Free, without sign-up.',
  ground: '#e8f1ff',
  cover: 'balance',
  views: ['map', 'outage', 'transit', 'balance', 'forecast', 'compass', 'mobile'],
  typical:
    'The network takes {share:network-build+network-operations} of the money in this model. The work that connects a customer to it, such as orders, fault diagnosis and the record of each cable, costs little, and many other capabilities need it. New phones in September and the sales in November leave few weeks for a large change.',
  questions: [
    {
      ask: 'We lose the record of our network for one working day. How far does the failure go?',
      view: 'outage',
      params: { capability: 'network-inventory', hours: 8 },
    },
    { ask: 'How few capabilities take half of the money?', view: 'balance' },
    { ask: 'Which weak capability holds back the most strong ones?', view: 'ladders', finding: 1 },
  ],
}
