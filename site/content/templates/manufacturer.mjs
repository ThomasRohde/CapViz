export default {
  id: 'manufacturer',
  name: 'Manufacturer',
  industry: 'Manufacturing',
  title: 'Manufacturing capability map: a free template you can edit',
  description:
    'A business capability map for a manufacturer: {count} capabilities with descriptions, from design to service. Download it for Excel. Free, without sign-up.',
  ground: '#ffcf4a',
  cover: 'sealevel',
  views: ['map', 'sealevel', 'receipt', 'ascent', 'shockwave', 'fog', 'redline'],
  typical:
    'Production takes more than a third of the money in this model, and the skill in production and quality is high. The technology that connects design, plant and service is the weak place. Spare parts and repair continue for years after the sale.',
  questions: [
    { ask: 'What must we improve before a quotation is quick and correct?', view: 'ascent' },
    { ask: 'What does each product cost, line by line?', view: 'receipt', finding: 1 },
    {
      ask: 'The plant network stops. Who feels it, and how soon?',
      view: 'shockwave',
      params: { capability: 'plant-network', hours: 48 },
    },
  ],
}
