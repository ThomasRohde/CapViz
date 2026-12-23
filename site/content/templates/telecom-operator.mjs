// The words for the page of the telecom operator. The model is models/telecom-operator.json.
export default {
  id: 'telecom-operator',
  name: 'Telecom operator',
  industry: 'Telecommunications',
  title: 'Business capability map for a telecom operator',
  description:
    'A complete capability model for an operator with mobile, broadband and TV. It has 8 domains, 27 groups and 88 capabilities, and you can change all of them.',
  ground: '#e8f1ff',
  views: ['map', 'shockwave', 'transit', 'bedrock', 'pulse', 'territory'],
  typical:
    'Most of the money goes to a few capabilities that build and run the network. The work that connects the customer to the network, such as orders, fault diagnosis and the record of each cable, is cheap, and many other capabilities need it. New phones in September and the sales in November decide when a large change is possible.',
  questions: [
    {
      ask: 'If we lose the record of our network, who feels it in one day?',
      view: 'shockwave',
      params: { capability: 'network-inventory', hours: 24 },
    },
    {
      ask: 'Which weak capability is on more than one customer journey?',
      view: 'transit',
      params: {},
    },
    {
      ask: 'In which weeks can we change a large system?',
      view: 'pulse',
      params: {},
    },
  ],
}
