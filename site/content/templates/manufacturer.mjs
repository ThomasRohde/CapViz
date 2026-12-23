export default {
  id: 'manufacturer',
  name: 'Manufacturer',
  industry: 'Manufacturing',
  title: 'Manufacturing capability map: a free template you can edit',
  description:
    'A complete business capability map for a manufacturer with its own plants: 84 capabilities with descriptions, from design to service. Download it for Excel. Free, without sign-up.',
  ground: '#ffcf4a',
  cover: 'sealevel',
  views: ['map', 'territory', 'sealevel', 'shockwave', 'bedrock', 'fog', 'transit'],
  typical:
    'Production takes more than a third of the money in this model, and the skill in production and quality is high. The technology that connects design, plant and service is the weak place. Spare parts and repair continue for years after the sale.',
  questions: [
    { ask: 'What still sets us apart when others catch up?', view: 'sealevel', finding: 1 },
    {
      ask: 'The plant network stops. Who feels it, and how soon?',
      view: 'shockwave',
      params: { capability: 'plant-network', hours: 48 },
    },
    { ask: 'Which of our scores are too old to trust?', view: 'fog', finding: 1 },
  ],
}
