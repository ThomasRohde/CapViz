/** The models that come with Atlas. */
export interface Sample {
  id: string
  name: string
  file: string
}
export const samples: Sample[] = [
  { id: 'retail-bank', name: 'Retail bank', file: '../models/retail-bank.json' },
  { id: 'insurer', name: 'Insurer', file: '../models/insurer.json' },
  { id: 'online-retailer', name: 'Online retailer', file: '../models/online-retailer.json' },
  { id: 'manufacturer', name: 'Manufacturer', file: '../models/manufacturer.json' },
  { id: 'telecom-operator', name: 'Telecom operator', file: '../models/telecom-operator.json' },
  { id: 'electricity-grid', name: 'Electricity grid', file: '../models/electricity-grid.json' },
  { id: 'city-hospital', name: 'City hospital', file: '../models/city-hospital.json' },
  { id: 'university', name: 'University', file: '../models/university.json' },
  {
    id: 'universal-bank',
    name: 'Universal bank, 3,000 capabilities',
    file: '../models/universal-bank.json',
  },
  { id: 'small-city', name: 'Small city, names only', file: '../models/small-city.json' },
]
