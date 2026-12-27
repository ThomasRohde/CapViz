import { answer } from './answer.js'
import type { Command } from './args.js'
import { compare, rank, simulate } from './ask.js'
import { views } from './choose.js'
import { deck } from './deck.js'
import { convert, draw } from './draw.js'
import { help, sample, skill } from './learn.js'
import { find, inspect, query, show, tree } from './read.js'

const limit = (what: string) => ({
  key: 'limit',
  value: 'N',
  number: true,
  text: `The most ${what} to show`,
  also: ['top', 'max', 'n'],
})
const out = (text: string) => ({ key: 'out', value: 'FILE', text, also: ['output', 'o'] })

const theme = {
  key: 'theme',
  value: 'NAME',
  text: 'light, dark, print, traffic (red for low, green for high), or JSON with your colours: \'{"scale": ["#C0392B", "#27AE60"]}\'',
}
const template = {
  key: 'template',
  value: 'FILE',
  text: 'For .pptx: a presentation of your company. The slides get its layouts, colours, fonts and logo',
}

/** The options of a failure, for `simulate` and `rank`. */
const failure = [
  { key: 'until', value: 'HOURS', number: true, text: 'The last hour to look at. The default is 168' },
  {
    key: 'cold-start',
    value: 'HOURS|never',
    text: 'Capabilities that need each other are a loop, and people start it by hand after this time. The default is 4',
  },
  { key: 'delay', value: 'HOURS', number: true, text: 'The delay of a link that has none' },
  { key: 'restart', value: 'HOURS|COLUMN', text: 'The time to start again' },
  { key: 'tolerance', value: 'HOURS|COLUMN', text: 'How long a capability can be down' },
]

/** All commands. The help, the check of the words and the guide use only this list. */
export const commands: readonly Command[] = [
  {
    name: 'inspect',
    group: 'Read',
    summary: 'What the model has, and how each column was read',
    args: ['FILE'],
    reads: true,
    options: [
      { key: 'strict', text: 'Exit with code 1 when the data has a fault, for a check in CI' },
      limit('faults'),
    ],
    about: [
      'Start here. It tells the domains, the levels, the attributes with their roles, the lists, the links and the faults.',
      'Check two things before you go on: are the domains correct, and does each important column have the correct role?',
      'A wrong role gives a wrong picture and no error. Correct it with --role, --unit or --tree.',
    ],
    examples: [
      ['inspect capabilities.xlsx', 'Read a workbook'],
      ['inspect export.csv --tree "Pillar,Function" --role cost="Run 2026"', 'Tell what the columns mean'],
      ['inspect model.json --strict', 'A check: exit code 1 when there is a fault'],
    ],
    see: ['files', 'roles', 'errors'],
    run: inspect,
  },
  {
    name: 'tree',
    group: 'Read',
    summary: 'The names with their ids, as a tree',
    args: ['FILE'],
    reads: true,
    options: [
      {
        key: 'depth',
        value: 'N',
        number: true,
        text: 'How many levels to show. Without it, as many as fit',
        also: ['levels', 'level'],
      },
      limit('names'),
    ],
    about: ['Each line has a name and its id. Other commands take the id or the exact name.'],
    examples: [
      ['tree bank.json', 'The upper levels'],
      ['tree bank.json --focus payments', 'What is inside one capability'],
    ],
    see: ['find', 'show'],
    run: tree,
  },
  {
    name: 'find',
    group: 'Read',
    summary: 'Search for a capability by its name',
    args: ['FILE', 'WORDS…'],
    reads: true,
    options: [limit('results')],
    about: ['It looks at names and ids, at all levels. The best result comes first.'],
    examples: [['find bank.json fraud', 'All capabilities with this word']],
    see: ['show', 'query'],
    run: find,
  },
  {
    name: 'show',
    group: 'Read',
    summary: 'All facts about one capability, or a domain with its parts',
    args: ['FILE', 'ID…'],
    reads: true,
    options: [],
    about: [
      'The place in the tree, the values, what it needs, what it supplies, and its owners, systems and products.',
      'For a domain or a group: one row for each part, the largest gaps to the target, and combined values (the sum of a cost, the mean of a maturity).',
    ],
    examples: [
      ['show bank.json payment-processing', 'With an id'],
      ['show bank.json "Payment processing"', 'With the exact name'],
    ],
    see: ['find', 'simulate'],
    run: show,
  },
  {
    name: 'query',
    group: 'Read',
    summary: 'Filter, sort and group the capabilities, with sums',
    args: ['FILE'],
    reads: true,
    options: [
      {
        key: 'select',
        value: 'A,B',
        text: 'The columns: an attribute, a list, a role, or id, name, level, domain, parent, needs, supplies, gap',
        also: ['columns', 'fields', 'cols'],
      },
      {
        key: 'where',
        value: 'TEST',
        many: true,
        text: 'A test such as "maturity<3", "owner=Finance", "name~pay" or "cost=" for no value. Two tests: "gap>=1 and importance>=4". Words work too: "the weak ones of Finance"',
        also: ['filter'],
      },
      {
        key: 'sort',
        value: 'COLUMN,COLUMN',
        text: 'The order. With - before the name, the highest first, such as -gap,-importance',
        also: ['order'],
      },
      {
        key: 'by',
        value: 'COLUMN',
        text: 'One row for each owner, system, domain or category',
        also: ['group'],
      },
      {
        key: 'level',
        value: 'N',
        number: true,
        text: 'Look at this level. The values below it are combined',
      },
      limit('rows'),
    ],
    about: [
      'One row for each capability at the end of a branch. Below the rows come the sums and means of all that it found.',
      'gap is the target minus the maturity. needs and supplies count the links.',
      'Put quotation marks around a test, because a shell uses < and > for files.',
      'With --by, a capability with two owners counts for both of them.',
    ],
    examples: [
      ['query bank.json --sort -cost --limit 10', 'The ten most expensive capabilities'],
      [
        'query bank.json --where "maturity<2.5" --where "importance>=4" --select gap,cost',
        'Weak and important',
      ],
      ['query bank.json --by units --select cost,maturity --sort -cost', 'The cost of each owner'],
      ['query bank.json --level 1 --select cost', 'The cost of each domain'],
    ],
    see: ['inspect', 'views'],
    run: query,
  },
  {
    name: 'views',
    group: 'Choose',
    summary: 'The questions that this data answers, with the answers',
    args: ['[FILE]'],
    reads: true,
    options: [
      {
        key: 'ask',
        value: 'QUESTION',
        text: 'Only the views for this question, in the words of a person',
        also: ['find', 'q'],
      },
      {
        key: 'family',
        value: 'NAME',
        text: 'Only one part: overview, quality, strategy, connection or change',
      },
      limit('views with --ask'),
    ],
    about: [
      'Without a file, it lists all questions. With a file, it tells for each view that has its data what the view says,',
      'and a doubt when the data does not fit well. At the end it tells which data opens more views.',
      'The data does not know the question. When the user did not tell it, and you can ask, ask first: help choose.',
    ],
    examples: [
      ['views', 'All questions'],
      ['views bank.xlsx', 'What this data can answer'],
      ['views bank.xlsx --ask "where can we save money"', 'The nearest views for one question'],
    ],
    see: ['choose', 'draw'],
    run: views,
  },
  {
    name: 'answer',
    group: 'Ask',
    summary: 'A question in your words: the answer, its rows and the picture',
    args: ['FILE', '[QUESTION…]'],
    reads: true,
    options: [
      out(
        'Also make the file: .pptx (one slide), .html (a live page), .png or .svg. The answer is its title',
      ),
      {
        key: 'title',
        value: 'TEXT',
        text: 'Your own headline. CapViz tells when the data says something else',
      },
      theme,
      template,
      limit('rows'),
      { key: 'width', value: 'PIXELS', number: true, text: 'The width of a picture. Default: 1440' },
      { key: 'height', value: 'PIXELS', number: true, text: 'The height of a picture' },
    ],
    about: [
      'It takes the best of all views and gives its headline, where the number comes from, the most important rows, what else the data says, and each doubt.',
      'A question that chooses capabilities, such as "Which important capabilities are weak?", gives the list, and the picture marks them.',
      'Each number in the answer comes from the data. So use the headline as it is, or give your own to --title.',
      'Without a question, it gives questions that this data can answer.',
    ],
    examples: [
      [
        'answer bank.xlsx "Where do we spend a lot on weak work?" --out answer.pptx',
        'A slide with the answer',
      ],
      [
        'answer bank.xlsx "What stops if Payments fails for 8 hours?"',
        'A name and a time go into the picture',
      ],
      ['answer bank.xlsx "Which capabilities of Anna Berg are below 3?"', 'A list'],
    ],
    see: ['deck', 'views', 'query'],
    run: answer,
  },
  {
    name: 'deck',
    group: 'Make',
    summary: 'A complete deck for one question, with true headlines',
    args: ['[FILE]', '[QUESTION…]'],
    reads: true,
    options: [
      {
        key: 'about',
        value: 'QUESTION',
        text: 'What the people want to know. Without it, a list of usual reasons',
        also: ['ask', 'question'],
      },
      out('.pptx has slides that you can edit, .html is a page to send'),
      { key: 'slides', value: 'N', number: true, text: 'The most slides with a picture' },
      { key: 'title', value: 'TEXT', text: 'The title of the cover' },
      {
        key: 'headline',
        value: 'VIEW=TEXT',
        many: true,
        text: 'Your own headline for a slide. CapViz checks it',
      },
      { key: 'text', value: 'VIEW=SENTENCE', many: true, text: 'Your own sentence beside a picture' },
      theme,
      template,
      { key: 'save', value: 'FILE.json', text: 'Keep the deck, to make it again with new data' },
      {
        key: 'from',
        value: 'FILE.json',
        text: 'Make this deck again. It tells what changed in each headline',
      },
    ],
    about: [
      'One command is enough. It chooses the views, puts them in an order that tells a story, and writes the cover, the answer on one page, the slides and the notes.',
      'For each slide it prints the headline and its proof, so you know what the deck says and do not need to look at each picture.',
    ],
    examples: [
      ['deck bank.xlsx --about "Where should we invest?" --out board.pptx', 'A deck for the board'],
      [
        'deck bank.xlsx --about save --focus Payments --headline relief="Our weak work costs too much" --out board.pptx',
        'About one domain, with your words',
      ],
      ['deck new.xlsx --from deck.json --out board.pptx', 'The deck of last month, with new data'],
    ],
    see: ['answer', 'draw'],
    run: deck,
  },
  {
    name: 'draw',
    group: 'Make',
    summary: 'Draw views that you choose: a live page, SVG, PNG or slides',
    args: ['FILE'],
    reads: true,
    options: [
      {
        key: 'view',
        value: 'ID,ID',
        text: 'The views, or all. For .pptx, the default is all',
        also: ['views', 'v'],
      },
      out('.html is a live page, .svg and .png are pictures, .pptx has slides that you can edit'),
      { key: 'set', value: 'KEY=VALUE', many: true, text: 'A setting of the view, such as hours=12' },
      {
        key: 'by',
        value: 'CHANNEL=COLUMN',
        many: true,
        text: 'The column for a part of the view, such as size=staff',
      },
      {
        key: 'level',
        value: 'N|auto|all',
        text: 'How deep the picture goes. auto keeps the names readable',
      },
      theme,
      template,
      {
        key: 'title',
        value: 'TEXT',
        many: true,
        text: 'Your title. For one of more views: --title map="HEADLINE". The default title of a slide is its answer',
      },
      {
        key: 'text',
        value: 'SENTENCE',
        many: true,
        text: 'Your sentence below the title or beside the picture. For one of more views: --text map="SENTENCE"',
      },
      { key: 'poster', text: 'Add the title, the question and the source to a picture' },
      { key: 'width', value: 'PIXELS', number: true, text: 'The width of a picture. Default: 1440' },
      { key: 'height', value: 'PIXELS', number: true, text: 'The height of a picture' },
      { key: 'scale', value: 'N', number: true, text: 'Pixels for each unit of a PNG. The default is 2' },
      { key: 'plain', text: 'A simple SVG for Word or a drawing tool' },
      {
        key: 'all-columns',
        text: 'All columns in the .html page. The default is those of its views',
      },
    ],
    about: [
      'It prints what each view says about the data, also without --out. So look at the text first.',
      'The .html page is one file: it has the columns that its views use, works without a network, and a reader can select, zoom and change settings.',
      'A slide has a headline, the picture with parts that you can edit, the findings as text, and speaker notes.',
      'A .png needs Chrome, Edge or Chromium on the computer. If you can see pictures, make one and look at it.',
    ],
    examples: [
      ['draw bank.xlsx --view territory', 'Only the text: what the view says'],
      [
        'draw bank.xlsx --view territory,balance --out choice.html',
        'One live page with two views to compare',
      ],
      [
        'draw bank.xlsx --view shockwave --set capability=payments --set hours=12 --out stop.png',
        'A picture with settings',
      ],
      ['draw bank.xlsx --out bank.pptx', 'A deck with one slide for each view'],
    ],
    see: ['views', 'library/pictures', 'library/colours-and-fonts'],
    run: draw,
  },
  {
    name: 'convert',
    group: 'Make',
    summary: 'Write the model as JSON, Excel or CSV',
    args: ['FILE'],
    reads: true,
    options: [out('It ends in .json, .xlsx, .csv or .tsv. With -, the JSON goes to stdout')],
    about: [
      'It keeps what you told with --role, --unit, --values and --baseline, so the next command does not need them.',
      'With --focus, the file has only that part of the model.',
      'To change a model, convert it to JSON, edit the file, and run inspect.',
    ],
    examples: [
      ['convert architecture.xml --out model.xlsx', 'From ArchiMate to Excel'],
      ['convert model.json --values costs.csv --out richer.json', 'Add the columns of a second file'],
      ['convert new.xlsx --baseline old.xlsx --out both.json', 'Keep an earlier version in the model'],
    ],
    see: ['files', 'json'],
    run: convert,
  },
  {
    name: 'simulate',
    group: 'Ask',
    summary: 'What stops, hour by hour, when something fails',
    args: ['FILE'],
    reads: true,
    options: [
      {
        key: 'fail',
        value: 'ID',
        many: true,
        text: 'What stops: a capability, or a system such as systems/crm',
      },
      {
        key: 'hours',
        value: 'HOURS',
        number: true,
        text: 'How long the fault lasts. Without it, it does not end',
      },
      {
        key: 'at',
        value: 'TIME',
        text: 'The time of day when it starts, such as 09:00. Then the answer has times, and not hours',
      },
      out('Also write the picture, with the same settings: .png, .html, .svg or .pptx'),
      {
        key: 'manual',
        value: 'ID@HOUR',
        many: true,
        text: 'A capability that works by hand from this hour on',
      },
      ...failure,
      limit('capabilities'),
    ],
    about: [
      'It follows the links from the fault. A delay is a buffer: when the supplier is back in time, nothing stops.',
      'The result is only as good as the delays in the model. The line Doubt tells what is a guess.',
      'Capabilities that need each other are a loop. People start it by hand after 4 hours. With --cold-start never, it stays down.',
    ],
    examples: [
      [
        'simulate bank.json --fail "Payment processing" --hours 8 --at 09:00 --out stop.png',
        'With times of day, and a picture',
      ],
      ['simulate bank.json --fail payment-processing --hours 8', 'One capability stops for 8 hours'],
      [
        'simulate bank.json --fail systems/payment-hub --hours 24 --cold-start 8',
        'A system stops, and people help after 4 hours',
      ],
    ],
    see: ['rank', 'links', 'library/simulate-a-failure'],
    run: simulate,
  },
  {
    name: 'rank',
    group: 'Ask',
    summary: 'The single points of failure, the worst first',
    args: ['FILE'],
    reads: true,
    options: [
      { key: 'of', value: 'LIST', text: 'What fails: capabilities, or a list such as systems' },
      { key: 'hours', value: 'HOURS', number: true, text: 'How long each fault lasts. The default is 8' },
      {
        key: 'by',
        value: 'KEY',
        choices: ['hours', 'others', 'loss', 'breaches'],
        text: 'What makes a failure bad. The default is hours',
      },
      {
        key: 'level',
        value: 'N|all',
        text: 'The level that fails in turn. Without it, it is the last one with 200 capabilities or fewer',
      },
      ...failure,
      limit('results'),
    ],
    about: [
      'Each capability fails in turn, with all that is inside it. The worst one has the most hours down in all, as in the view outage.',
      'others counts the capabilities that stop too. loss is the hours down, multiplied by the importance when the model has it.',
      'breaches counts those that are down longer than their tolerance.',
    ],
    examples: [
      ['rank bank.json', 'The worst capabilities'],
      ['rank bank.json --of systems --by others', 'The systems that stop the most'],
    ],
    see: ['simulate', 'links'],
    run: rank,
  },
  {
    name: 'compare',
    group: 'Ask',
    summary: 'What changed between two versions of a model',
    args: ['BEFORE', 'AFTER'],
    reads: true,
    options: [
      out('Also write a picture of the changes on the map: .html, .png, .svg or .pptx'),
      { key: 'strict', text: 'Exit with code 1 when something changed' },
      limit('changes of each kind'),
    ],
    about: [
      'It tells what is added, removed, moved and renamed, and each new value: cost, maturity, owner and more. The ids connect the versions, or the names when there are no ids.',
      'The options for reading apply to both files.',
    ],
    examples: [
      [
        'compare 2025.xlsx 2026.xlsx --out changes.html',
        'Two workbooks, with a page that shows the changes',
      ],
      ['compare 2025.xlsx 2026.xlsx --strict', 'In a build'],
    ],
    see: ['redline', 'convert'],
    run: compare,
  },
  {
    name: 'help',
    group: 'Learn',
    summary: 'One command, one view, one topic, or a search',
    args: ['[WORDS…]'],
    options: [],
    about: [
      'It tries a command, a topic, a guide and a view, in this order. With other words, it searches all of them.',
    ],
    examples: [
      ['help draw', 'One command'],
      ['help iris', 'One view'],
      ['help topics', 'All topics and guides'],
      ['help model/links', 'One part of a guide'],
      ['help brand colours', 'A search'],
    ],
    run: (input) => help(input, commands),
  },
  {
    name: 'sample',
    group: 'Learn',
    summary: 'Invented models to try, or to start from',
    args: ['[ID]'],
    options: [out('Where to write the sample. Without it, it goes to stdout')],
    about: ['Without an id, it lists the samples. In place of a file, each command also takes sample:ID.'],
    examples: [
      ['sample', 'The list'],
      ['views sample:retail-bank', 'Use a sample without a file'],
      ['sample airline --out airline.tsv', 'A sheet to look at and to fill in'],
    ],
    run: sample,
  },
  {
    name: 'skill',
    group: 'Learn',
    summary: 'Teach an AI assistant to use CapViz',
    args: ['[NAME…]'],
    options: [
      {
        key: 'to',
        value: 'PLACE',
        text: 'With install: claude, agents (Codex, Copilot, Cursor and others), all, or a folder. The default is all',
      },
      { key: 'global', text: 'With install: for this user, and not only for this project', also: ['g'] },
      { key: 'with-cli', text: 'With install: also copy this program, so that the skill needs no network' },
      { key: 'force', text: 'With install: replace files that have a different text' },
    ],
    about: [
      'capviz skill lists the skills, capviz skill NAME prints one, and capviz skill install writes them.',
      'install writes to .claude/skills and .agents/skills of the current folder. A second time, it changes nothing.',
    ],
    examples: [
      ['skill capviz', 'Read the skill now, without an install'],
      ['skill install --to claude', 'Only for Claude Code'],
      ['skill install --with-cli', 'A skill that works without npm'],
    ],
    run: skill,
  },
]
