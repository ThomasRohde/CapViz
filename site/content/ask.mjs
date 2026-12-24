/**
 * Three talks between a person and an assistant, for the home page. tools/site/ask.mjs runs the commands
 * on our bank in Excel, so the answers of the program are real. `keep` has the start of each line that the
 * page shows. We wrote the words of the assistant (`says`), and the build stops when one of their numbers
 * is not in the answers.
 */
export const file = 'retail-bank.xlsx'

export const talks = [
  {
    id: 'cost',
    label: 'What costs the most?',
    turns: [
      { you: 'What costs the most, and is it good enough?' },
      {
        run: `query ${file} --sort -cost --limit 5 --select cost,maturity,target`,
        keep: [
          'id |',
          'engineering |',
          'platforms |',
          'operations-tech |',
          'payment-processing |',
          'kyc |',
        ],
      },
      {
        says: 'Software engineering, with 21.4 million euro a year. None of these five is at its target. I would look at Know your customer first: it costs 11.6 million, its maturity is 2, and the target is 4.5.',
      },
      { run: `draw ${file} --view territory --out money.html`, keep: ['- Technology and data', 'Wrote '] },
      { says: 'On this map, the area is the money. You can open the page and send it.' },
    ],
    picture: { view: 'territory', selected: 'kyc' },
  },
  {
    id: 'stop',
    label: 'What if payments stop?',
    turns: [
      { you: 'What happens if payments stop for eight hours?' },
      {
        run: `simulate ${file} --fail payment-processing --hours 8`,
        keep: ['- If Payment', '- 4 capabilities', '- The repair', '- Buffers save'],
      },
      {
        says: 'Ten other capabilities stop too, and 4 are down for too long. The repair takes 8 hours, but all work again only after 14 hours. Buffers save 13. Liquidity risk has only 1 hour left, so I would look at that one.',
      },
      {
        run: `draw ${file} --view outage --set capability=payment-processing --set hours=8 --out outage.html`,
        keep: ['Wrote '],
      },
      { says: 'Here is the failure, hour by hour.' },
    ],
    picture: { view: 'outage', params: { capability: 'payment-processing', hours: 8, now: 8 } },
  },
  {
    id: 'board',
    label: 'Make a picture for the board',
    turns: [
      { you: 'Make a picture of our capabilities for the board.' },
      {
        run: `views ${file}`,
        keep: [
          '- fortress:',
          '  - Says: A rival',
          '- orchard:',
          '  - Says: Pick these',
          '- balance:',
          '  - Says: 19 of 87',
        ],
      },
      {
        says: 'What must the board decide? Where to save: 19 capabilities take 51% of the money. Where to invest: a few improvements give 14% of the value for 5% of the effort. Or what to protect: a rival can break in at 10 places.',
      },
      { you: 'Where to invest.' },
      { run: `draw ${file} --view orchard --out board.pptx`, keep: ['- Pick these', 'Wrote '] },
      {
        says: 'Here is one slide. Pick the low fruit first. The picture takes the yearly cost as a sign of the effort, so ask the people who will do the work.',
      },
    ],
    picture: { view: 'orchard' },
  },
]
