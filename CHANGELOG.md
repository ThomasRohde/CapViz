# Changelog

## Unreleased

Atlas is now a place to keep your model, and not only to look at it. There are now 49 views, and all earlier ones are still here. In a large model, they now say on which level a number is.

**Your model in Atlas**

- **A file as it is.** Atlas reads all sheets of a workbook, with titles, merged cells, totals, codes and amounts in more than one form. It can also read one sheet for each domain, and a matrix with crosses. It shows the tree and asks only when a wrong guess gives a wrong number or a wrong name. [Your data](docs/atlas.md#your-data) tells more. When two sheets can both be the map, it asks which one is.
- **Change it.** A [grid](docs/atlas.md#change-the-model) beside the view changes names, values, owners, links and the tree, for one row or many, with an undo. It takes a block from Excel, and gives one back.
- **Check it.** Atlas finds missing values, equal names, one owner in two forms, a cost that is a thousand times too large, old reviews and links in a circle. Many of them have a repair.
- **Update it.** A [newer file](docs/atlas.md#a-newer-file-of-your-model) shows what is new, gone, renamed, moved and changed before anything happens. Your own changes stay. When the file has another currency, unit or scale, Atlas asks first and converts.
- **Keep it.** Atlas stores all your models in the browser, with versions that you can compare and go back to. A model can also live in a file that two computers use, and you can download a backup.
- **Start one.** From an example of your line of business, from a list of names, or empty.
- **Know its date.** Each model has the date of its values. Projects that ended and old values count from it.
- **Send what you see.** The slide, the deck and the page have the headline, the level, the capability and the filter of the screen. A list of up to 60 capabilities has [its own map](docs/atlas.md#questions-and-answers) with only these.
- **No wait.** From level 2 to 2,230 boxes takes half a second, and not six.

**From a question to a slide**

- **Ask in your own words.** Type a question in [Atlas](docs/atlas.md#questions-and-answers) or give it to [`capviz answer`](docs/cli.md#ask-a-question): "Which domain has the lowest maturity?", "the weak and important ones of Anna", "What stops if payments fail?". You get one sentence with the number, the picture that shows it, and the rows behind it. A total keeps each condition of the question. You can compare two sides ("Does Payments cost more than Risk and Finance together?"), use a name or the average as the limit ("Which domains are weaker than Payments?") and ask about a part of a part. When two capabilities have the same name, CapViz asks which one you want. A question can also leave something out: "What do we spend outside Payments?". When it cannot use a word, or the data has no answer, it says so and gives no number. When a picture is only near to your question, a line tells which words it does not use.
- **Ask about your own lists.** "Who sponsors the baggage hall project and when is it done?", "Which vendor makes BagTrace?", "What is our worst risk?", "Which projects are finished already?" and "Which capabilities have the risk Ransomware attack?" read the columns of your sheets. What is over counts to the day of your data.
- **Each view has a headline.** It is true for the level that you see, and its numbers come from the same function as the picture. "See the rows" opens the capabilities behind it, and you can copy them or save them as Excel.
- **Your own headline.** Write it, and CapViz compares its numbers and names with the data. It stays with your model, also after new data, and goes into its file and its backup. When CapViz says something else for this picture now, your headline gets the word **Look**.
- **One slide with one click.** The title is the answer, all text has 10 points or more, and the shapes and the notes are there to edit. When the names of a level have no room, the slide shows a higher level, and CapViz tells you before. When the title has the numbers of another level than the picture, the slide says that too. It can use the template of your company.
- **A deck for one question.** Choose "Where should we invest?" or write your own question. Atlas and [`capviz deck`](docs/cli.md#make-a-deck) choose the pictures, put them in an order and write the headlines. The first page has one answer above its facts. The deck starts with its answer in one or two sentences, and only one slide tells where to start. With the data of next month, the same deck shows which headlines changed, with before and now, and which names behind a headline are new or gone.
- **A page to send.** One file with the picture, its headline and its rows. It opens without an account and without a network, sends nothing, and has only the columns that it shows. For a short list, it can leave out all other capabilities.

**The library**

- The new entry [`@trohde/capviz/answers`](docs/recipes.md#from-excel-to-a-powerpoint-deck) has `ask`, `headlines`, `checkHeadline`, `find`, `planDeck`, `reviewDeck`, `deckBytes` and `deckPage`, for your own app.
- `ask` now answers a question that a pivot table answers: the largest, the smallest, the total, the mean, a limit, a date or two things side by side, for domains, levels, owners, projects, applications and their vendors. `Asked.fact` has the sentence, all rows and [the picture that shows it](docs/recipes.md). A `DeckSlide` with `asked` keeps the question, so the slide has the number of the new data. A cost of a shared capability is in equal parts everywhere.
- [`planUpdate`, `applyPlan`, `nextBase`, `mergeModels`](docs/library.md#update-a-model-from-a-newer-file) bring a newer file into a model. `applyEdits` changes a model with data, and `checkModel` finds what is wrong in it.
- `openFile` gives [a `reading`](docs/model.md#the-reading-and-its-questions): what CapViz understood in each sheet and column, and its questions. Give your answers in `plan`.
- `onlyScene` draws the map with only the capabilities of a filter, `careOf` tells what a person cannot read on a slide, and `reviewDeck` has the state `look` for a title in your own words when the number of CapViz is different now.
- `modelCount` gives the size of a model in words. `createAtlas` has the option `now` for a model without a date.

**The command line**

- **The page of `draw` has only the columns that its views use**, as the page of `answer` and `deck`. The message names each column that can have names of people. `--all-columns` puts all of them in.
- **A saved deck** shows what CapViz said before and says now also under your own words, and tells when it was made for a different model.
- A CSV file starts no formula in Excel, a control character in a name stops nothing, an error names the damaged file, and the title above the list is the name of the model.

**When you update**

- CapViz reads a workbook with more care, so the result of the same file can change. `Low`, `Medium` and `High` become 1, 2 and 3, the forms of one name become one owner, and a row with a total is not a capability any more. Give `plan` to keep another reading.

- The worst single point of failure is the one with the most hours down in all, in the pictures, the answers, the decks and `capviz rank`. A failure takes 8 hours there. `rank` of the library keeps its defaults: 24 hours, and the hours multiplied by the importance. It has the new order `by: 'hours'`.

**New views**

- [Tenants](docs/views.md#tenants): which systems do this work, and where do too many do the same?
- [Jugglers](docs/views.md#jugglers): who carries too much, and what has nobody?
- [Stadium](docs/views.md#stadium): which few of all our capabilities need us first?
- [Jigsaw](docs/views.md#jigsaw): what does the model not know yet?
- [Weakest link](docs/views.md#weakest-link): which goal breaks first, and at which capability?
- [Goods yard](docs/views.md#goods-yard): who needs whom, name by name?
- [Regatta](docs/views.md#regatta): how do we get from today to the target, step by step?

**The map**

- **Pain points, risks, projects, policies and goals on the map.** Give your sheet a column with one of these names. Each kind has its own sign with a count. Choose one kind, and each thing gets a number, with its name in the legend. The map also tells which capability has the most, and where a pain point or a risk has no project.
- **A wall map.** For a large model, the [map](docs/views.md#capability-map) uses the full page and does not cut a name. The invented bank with 3,073 capabilities has all five levels on A0, four levels on A1, and three levels on A2 and A3.
- **Your own limits for red, amber and green.** [`bands`](docs/library.md#limits-for-red-amber-and-green) gives them in the model, in `draw`, in `mount` and in the element. The legend and a sentence use the same limits.
- **Your own colours.** `color` on a domain is its colour in all views. In a sheet, it is a column with the name Colour.
- **The gap to the target as a colour.** When the model has a maturity and a target, the map has the choice "Colour shows". A dark box is far from its target.
- **A legend for a box without a value.**

**The model**

- The new roles `goals`, `issues` (pain points), `risks` and `policies` for sets. A column with such a name becomes one, and so do the goals, assessments, principles and requirements of an ArchiMate file.
- A column with lists of names, such as `Denmark; Sweden`, becomes a set, also when CapViz does not know its name.
- `atlas.overall`, `atlas.wide` and `atlas.crossing`. `atlas.gap` is the distance to the target. For links: `atlas.written`, `atlas.partners`, `atlas.supplier`, `atlas.broad` and `atlas.lastLinked`.
- A project that ends before it starts gives a note, and CapViz does not use these two dates.

**Corrected**

- **An opened part lost its links to other parts, without a word.** [Compass](docs/views.md#compass) counted 4 capabilities that need Identity and access, and left out 38. Compass, [Arrivals](docs/views.md#arrivals) and [Autumn](docs/views.md#autumn) now use all links. Five other views tell how many links they do not show.
- **A group had a different mean at each level.** Now each capability at the lowest level counts once. A mean in a large model can change a little when you update.
- **A chain of links went through groups.** A failure then reached too many capabilities at a high level. Now it goes through the links as you wrote them, and a view tells how many parts of a group it reaches.
- **A link between two groups became links between their parts, which are not in the model.** A view of links now stops at the level where your model has them, and says so. `show`, `query` and a CSV give each link where you wrote it.
- **The owner of a group was also an owner of each part.** Now the nearest owner counts, and a group shows all owners of its lowest parts.
- **A part of a capability with links seemed to have no effect.** [Outage](docs/views.md#outage) and [Shock wave](docs/views.md#shock-wave) now use the links of the nearest capability above it, and say so.
- **"Late data" and "late data" were two pain points.** In a list of a sheet, names that differ only in capitals or spaces are one name. A note tells it.
- **An owner had the money of the full group.** [Jugglers](docs/views.md#jugglers) adds up the capabilities at the lowest level, and two owners of one capability share its money.
- **A failure in an opened part counted only that part.** [Outage](docs/views.md#outage) and [Shock wave](docs/views.md#shock-wave) give the numbers of the full model, and how many of them are in the part.
- **An unknown value counted as a "no".** [Iceberg](docs/views.md#iceberg), [Fog](docs/views.md#fog), [Sea level](docs/views.md#sea-level), `simulate` and 12 more views now say how many values nobody knows.
- **A project that has ended counted as work.** [Eyes in the dark](docs/views.md#eyes-in-the-dark), [Snakes and ladders](docs/views.md#snakes-and-ladders), [Arrivals](docs/views.md#arrivals), [Loom](docs/views.md#loom), [Round table](docs/views.md#round-table) and [Regatta](docs/views.md#regatta) now say that it has ended. A project without an end date is not "on time".
- **A group had a gap that its parts do not have.** When some parts have no target, [Iris](docs/views.md#iris), [Eyes in the dark](docs/views.md#eyes-in-the-dark), [Ascent](docs/views.md#ascent), [Arrivals](docs/views.md#arrivals), [Orchard](docs/views.md#orchard) and [Stadium](docs/views.md#stadium) compared two means of different parts. Now all views use only the parts with both values, as the map does.
- **The [round table](docs/views.md#round-table) called too many owners.** For a group, it now has only the owners of the parts that the programme changes.
- [Transit](docs/views.md#transit-map) says which journeys are not on its map. `rank` says how many capabilities have their links only in the group above them.
- A part of the model where no project works says so. Before, it asked you to add projects.
- When two or more capabilities share the first place, a sentence names all of them, or none.
- A domain has exactly the colour that you give, on light, dark and print.
- `ended` and `ending` are known states of a system. An unknown word is no longer the same as supported.
- [Loom](docs/views.md#loom) does not put a programme without a date in each period.
- [Pulse](docs/views.md#pulse) cut the top of the first line in a model with two or three groups.
- One rule for each count: "3,073 capabilities on 5 levels, 2,230 at the lowest level", and "36 of the 90 capabilities at level 2".
- [Pulse](docs/views.md#pulse) uses the names that the model gives to its times: "the busiest time is Dec", not "month 12".
- On a scale with four steps, such as Low, Medium, High and Very high, the two highest ones are important. Before, it was only the highest one.
- [Balance](docs/views.md#balance) stopped with an error when no cost was above zero.
- With your own limits, [Snakes and ladders](docs/views.md#snakes-and-ladders) counts the same red ones as the map.
- In Atlas, the panel gives all names of a long list. Find keeps the new selection when the old one is not visible now, and after Find the keys of the picture work at once.
- Shorter sentences in [Shock wave](docs/views.md#shock-wave), [Iceberg](docs/views.md#iceberg), [Jugglers](docs/views.md#jugglers) and [Snakes and ladders](docs/views.md#snakes-and-ladders). The legend of the gap tells which end is far from the target.
- A PNG from the command line leaves no folder of the browser in the temporary folder of your computer.
- A list of 500 or more names without levels stopped the page for minutes, or gave an empty picture. The [map](docs/views.md#capability-map), [Territory](docs/views.md#territory-map), [Sea level](docs/views.md#sea-level), [Forecast](docs/views.md#forecast) and [Jigsaw](docs/views.md#jigsaw) now draw 3,000 such names, and [Clockwork](docs/views.md#clockwork) no longer stops with an error.
- In Atlas, the change from one view to the next one in a model with 2,000 capabilities on the page takes half of the time.
- When only some parts of a group have a target, a view could show a target above the scale, such as 8.6 on a scale to 5. Now it stays on the scale, and the capability gives its exact gap and the number of parts with both values.
- [Round table](docs/views.md#round-table) kept its list of owners when you added or removed the links.
- [Jigsaw](docs/views.md#jigsaw) and [Clockwork](docs/views.md#clockwork) stopped with an error in a very small space, such as 420 by 180 pixels.
- **[Compass](docs/views.md#compass) counted other links than the panel in an opened part.** When your model has the links at a group, Compass gave its parts only a few of them. Now a part has all links of its group, and a sentence says so. A part counts once when a failure reaches it and its group.
- **A system that loses support in some weeks counted as supported.** In [Bedrock](docs/views.md#bedrock) and Compass, support that ends within 12 months now ends soon. The legend gives this limit, and a sentence names the first systems. "Eliminate" is a decision, and no longer the end of support.
- Bedrock names the systems that carry no capability. Compass has a legend for the state of the systems.
- [Regatta](docs/views.md#regatta) says that its mean at a later date counts the part of the work that is done, and gives the mean without it. It counts all projects that have ended, as Loom does.
- A model with only a month as its date, such as November 2026, now has the last day of that month. Before, it had the first one, so a project that ended on 23 November still worked. A project that ends on the day of the model has ended, as the support of a system has.
- On the map, a project that has ended has no sign, and a sentence says so.
- A very small gap to the target is 0.02 on the map, and not 0. So the map and [Iris](docs/views.md#iris) count the same capabilities at the target.
- [Cell division](docs/views.md#cell-division) takes a third of the time in a model with some hundreds of capabilities.
- With more than 40 domains, the legend does not list them all, and the names in [Territory](docs/views.md#territory-map) no longer stand on top of each other.
- On the wall map, a domain with nothing inside has the colour of its value.
- [Autumn](docs/views.md#autumn) stopped the page for a model with fewer than 20 capabilities in a low place, because its search for names had no end.
- After a second drawing of the same model, [Eyes in the dark](docs/views.md#eyes-in-the-dark) told a wrong number for the programmes without room, such as 61 other capabilities in place of 12.

## 1.5.0 (2026-12-24)

We gave the command line to new AI assistants in ten rounds, with eight tasks of a manager and nothing else than `capviz --help`. This version has what they missed. One slide about money and maturity went from 26 commands to 12, the text and picture of a failure from 15 to 8, and the last round had no command with an error.

**The command line**

- **The first page is enough for most work.** It has the usual commands, the usual views, your own words on a slide, and a CSV to copy for a new model.
- **Your own words on each slide.** `--title map="We do 87 things" --text map="Payments is strong."` is for one slide of a deck or one view of a page. Without `map=`, the words are for the cover or the page. A list of views in `--view` gives exactly these slides.
- **`compare` has the values too**: each cost, score and owner that changed, with the sum or the mean before and after. `--out changes.html` makes a picture of all changes.
- **`simulate --out outage.png`** makes the picture of the same failure. `--at 09:00` gives times of the day. `--fail` takes a name, and tells first which capabilities use a system.
- **`show` gives a domain in short**: its parts with their numbers, the largest gaps to the target, and what no programme works on.
- `query` sorts by two columns (`--sort -gap,-importance`), takes two tests (`"gap>=1 and importance>=4"`), and shows the columns that you test. `gap` is the target minus the maturity.
- `draw --by color=gap` shows the gap on a map, and `--by list=owners` writes the owners below the names. `--theme traffic` goes from red to green.
- `views --ask` understands a question with two parts, such as money and quality, and a question about one domain.
- `find` knows other words for the same work, and looks for systems and owners too.
- `convert` to Excel reads the new file again, and tells if it has the same names, values, owners and links.

**When you update**

- In `capviz simulate` and `capviz rank`, people start a loop of capabilities by hand after 4 hours. The view of the outage always did this, and now all answers name the same worst failure. For the answer of before, use `--cold-start never`. The functions `simulate` and `rank` of the library did not change.

**The views and the library**

- The [redline](docs/views.md#redline) shows the values that changed: a purple ring, and the value before and after. The new function [`compareValues`](docs/model.md#an-earlier-version) gives them as data.
- The [territory map](docs/views.md#territory-map) can show a second value as colour, such as the maturity. The [map](docs/views.md#capability-map) can write a list, such as the owners, below each name.
- The [relief](docs/views.md#relief) has both numbers on each block. The [iris](docs/views.md#iris) tells the mean gap. The [outage](docs/views.md#outage) can start at an hour of the day.
- `toDeck` takes your own `title` and `findings` for each slide. `title` works for a poster too. `tooltip: 'all'` shows each value and list of a capability.
- CapViz knows more headings, also in Danish and German: Nu, Mål, Udgift 2026, Ansvarlig, Ist, Ziel, Verantwortlich.
- A note about a value that is not a number tells which capability has it.

**Corrected**

- The speaker notes and a poster do not tell people to select a name in a picture that does not move.
- The browser that makes a PNG cannot use the proxy of your network, so nothing leaves the computer.
- A live view that fills a box gets its right size at once, also when its controls are higher than those of the view before. The movement between two such views does not stop any more.

## 1.4.0 (2026-12-24)

**A sheet keeps your data, or tells you what it did**

- In Needs, a comma between two capabilities gives two links. Before, `Cards, Transfers` was one unknown name. A name that has a comma of its own stays one name.
- When two domains have a capability with the same name, a name in Needs or Parent goes to the nearest one, and an issue tells you. Before, it went to the last one, without a word. Write `Risk / Reporting` to choose.
- When two rows with the same names become one capability, CapViz always tells you which ones.
- Names such as `SAP, Core` in Systems stay one name, and an issue tells you to use a semicolon if they are two. `Search (1), Pay (2)` in Journeys is two steps.
- The same rules are correct for the links on a second sheet of a workbook.

**Corrected**

- A model with one domain, or a list without domains, has no sentences such as "9 capabilities in 9 domains" any more. `atlas.root` is the domain that is above all, and `atlas.topLevel` tells what the top level is.
- The Fortress works when one domain has no capabilities below it. Before, it stopped with an error, for example in the hospital after you open Clinical care. In four other views, such a domain has its correct place, colour or letter.
- In a narrow territory map, the names of the domains do not cover each other.
- `capviz simulate` and the picture of the outage that it proposes give the same answer. Before, the picture had help for a loop after 4 hours, and the text had no help.
- `capviz` with `--values` tells which names it leaves out because more than one capability has them, and which rows are there two times.

**The command line**

- `capviz views FILE` is up to two times faster for a model with 60 names or more: copies of the program draw a part of the views at the same time.
- On Windows, the next commands that the program prints also work in the old command window (`cmd`).

**The website**

- [The home page](https://thomasrohde.github.io/CapViz/#ask) shows three talks with an AI assistant that uses the command line. The commands and their answers are real.
- The website is tested in Firefox and WebKit too, for each change. In Safari, a link to a part of the home page now stays at its place.
- The game "The quiet vote" does not slide sideways any more when a phone turns, and the sound of the home page can stop in Firefox on a computer without a sound device.

## 1.3.0 (2026-12-24)

**The command line as a program that needs no Node.js**

- [The release on GitHub](https://github.com/ThomasRohde/CapViz/releases/latest) has one program for Windows, one for a Mac with Apple silicon and one for Linux. Get it, open it in a terminal, and use the same commands. [How to start it](docs/cli.md#a-program-without-node).
- The skills use an installed `capviz` before they get the package from npm.

## 1.2.0 (2026-12-24)

**A command line for AI assistants, people and scripts**

- `npx -y @trohde/capviz@latest` reads an Excel workbook, CSV, an ArchiMate file or JSON, and answers in short text: `inspect`, `tree`, `find`, `show` and `query` for the data, `views` for the questions that it can answer, `simulate`, `rank` and `compare`. [The guide to the command line](docs/cli.md).
- `draw` makes a live page, an SVG, a PNG or PowerPoint slides from one command. The page is one file, with the model, and works without a network.
- It is one file without dependencies. It starts in 0.1 seconds, and answers most questions about 3,000 capabilities in less than half a second. No npm? [Get the file](https://thomasrohde.github.io/CapViz/cli/capviz.mjs).
- The help has levels, so an assistant reads only what it needs: one page of 25 lines, one command, one view, one part of a guide, or a search. The guides, the samples and the notes about each view are in the program.
- **Two skills** for Claude Code, Codex, GitHub Copilot, Cursor and others: `capviz` to work with a model, and `pick-capability-view` to ask you what the picture must say, before the assistant chooses one of the 42 views. Install both with `npx -y @trohde/capviz@latest skill install`, or with `npx skills add ThomasRohde/CapViz`. [More about the skills](docs/cli.md#give-it-to-your-ai-assistant).

**When you update**

- The command `capviz` was the command of the layout engine before. Its commands `list`, `layout`, `render`, `validate` and `benchmark` work as before, and give a hint on stderr. Without words, `capviz` now shows the new first page.

## 1.1.1 (2026-12-24)

CapViz is on npm now. The library does the same as version 1.1.0.

- Install it with `npm install @trohde/capviz`, or with pnpm, yarn or bun. Git and a build are not necessary any more.
- **The name in your imports is new:** `@trohde/capviz` and not `capviz`. This is only for you if you installed CapViz from GitHub or from the site. [How to change](docs/library.md#install). The old addresses continue to work.
- The command in a terminal is still `capviz`.

On the site:

- The game Capability trumps has its full version, with cards to print for a workshop.
- The nine games tell you why they cannot use a model, and give correct sentences for unusual models.

## 1.1.0 (2026-12-24)

Your code for 1.0 continues to work: no function, view or option is gone. [What is different](#when-you-update) is at the end of this part.

**Open your own files**

- Drop an Excel workbook on Atlas, or give it to `openFile`. CapViz finds the sheet with the capabilities, also below a title or with merged cells. The tree can be one column for each level, a parent, a code such as `1.2.4`, or a level number. [More about Excel](docs/model.md#an-excel-workbook).
- Open an ArchiMate file: the exchange format, or the `.archimate` file of Archi. Applications, actors, products and value streams come with it. [More about ArchiMate](docs/model.md#an-archimate-file).
- Save a model as a workbook, change it in Excel, and open it again. The ids, the links and the sets are still there.
- When the data has a small fault, such as a capability with two parents, CapViz makes a choice and tells it to you.

**Take it to PowerPoint**

- Export one slide, or [a deck with one slide for each view](docs/library.md#powerpoint). Each slide has a title, the picture, the findings, the source and speaker notes. You can have the pictures as shapes that you can edit.
- In code, `toDeck` and `toPptx` do the same, also in Node. They need no other package.

**Show 3,000 capabilities**

- [A model can have five levels and thousands of capabilities](docs/library.md#large-models). Each view selects the deepest level with readable names. A double click opens a capability, and a path shows where you are.
- The search looks at all levels. `reveal` goes to a capability that is not visible.
- Values, links and sets can stand at any level, and a view combines what is below.
- Try it with [an invented bank of 3,073 capabilities](https://thomasrohde.github.io/CapViz/atlas/?model=universal-bank).

**See a failure, hour by hour**

- `simulate` stops a capability or a system, and tells what stops after it, what a buffer saves, which loops cannot start again, and when all of it works. [More about the simulation](docs/library.md#simulate-a-failure).
- `rank` lets each capability fail in turn. So it finds the single points of failure.
- The new view [Outage](docs/views.md#outage) plays it. In Atlas, select a capability and then **What if it stops?**

**Ask 20 more questions**

There are now [42 views](docs/views.md). These are new:

| About | New views |
|---|---|
| What we do and who does it | [Deep map](docs/views.md#deep-map): Where is each capability, down to the last level?<br>[Constellations](docs/views.md#constellations): Which capabilities belong together, whatever the organisation chart says?<br>[Spectrum](docs/views.md#spectrum): Who does the same work? |
| How good we are | [Snakes and ladders](docs/views.md#snakes-and-ladders): What can pull us down, and what lifts us up?<br>[Circuit board](docs/views.md#circuit-board): Where can AI help, and are we ready for it? |
| Money and strategy | [Receipt](docs/views.md#receipt): What does each product cost, line by line?<br>[Fortress](docs/views.md#fortress): Where can a rival break in?<br>[Orchard](docs/views.md#orchard): Which improvement gives the most for the least effort?<br>[Autumn](docs/views.md#autumn): What can we let go, and what does it save?<br>[Balance](docs/views.md#balance): How few capabilities take half of the money? |
| What depends on what | [Outage](docs/views.md#outage): What happens, hour by hour, when this stops?<br>[Iceberg](docs/views.md#iceberg): How much work is below what the customer sees?<br>[Clockwork](docs/views.md#clockwork): Where do we wait for ourselves?<br>[Cell division](docs/views.md#cell-division): What must we cut or copy if one part leaves?<br>[Pinball](docs/views.md#pinball): How many times does the work change hands? |
| Time and change | [Eyes in the dark](docs/views.md#eyes-in-the-dark): Which gaps does nobody work on?<br>[Forecast](docs/views.md#forecast): Where does trouble come in the next months?<br>[Arrivals](docs/views.md#arrivals): When does each capability reach its target?<br>[Round table](docs/views.md#round-table): Who must be in the room for this change?<br>[Ascent](docs/views.md#ascent): What must we improve first? |

**Listen**

- In Atlas, **Listen** plays a voice that explains the view. The tour can tell its story and go on by itself, and it has three new stops. No sound starts without a click, and the words are also on the screen.

**Put a view in your own app**

- `capviz/base` with one view [adds only about 35 KB](docs/library.md#only-the-views-that-you-use) to your page.
- `names` shows short names only, or no names. `minText` sets the size of the smallest name on the screen. With them, a capability map [can fill a phone](docs/recipes.md#a-map-for-a-phone).
- `over` puts [your own marks](docs/library.md#your-own-marks) on a view, also in a file. `outline` gives the shape of a capability for them.
- `highlightColor` draws a ring round each capability of a `highlight`, and `rest` sets how pale the others are.
- `focus`, `detail`, `onFocus` and `onDetail` control a large model from your code. `path: false` hides the path.
- `zoom: false` switches off the zoom, and `zoom: 'wheel'` lets the wheel zoom without a key. `alive: false` stops the slow movement of clouds and gears.
- Small drawings are clear: when the parts of a view do not fit, CapViz makes the drawing larger and shows it smaller. A view of your own can [ask for this](docs/custom-views.md#a-small-drawing) with `least` and `c.enlarge`.
- `fit: 'box'` fills an element up to 3.5 times as high as it is wide. The limit was 1.5.
- `atlas.with`, `atlas.search`, `atlas.degree` and `atlas.linksBetween` [answer questions](docs/library.md#the-atlas) about the model.
- For [your own view](docs/custom-views.md#a-large-model), `limit`, `most` and `sheet` tell CapViz how much it can show.
- Four new attributes have a meaning: `tolerance`, `restart`, `automation` and `visibility`.

**Learn it and try it**

- The [website](https://thomasrohde.github.io/CapViz/) has a page for each view, guides with examples that you can change, and [nine templates](https://thomasrohde.github.io/CapViz/templates/), each with an Excel file.
- [Nine short games](https://thomasrohde.github.io/CapViz/play/) on the invented bank.
- Six new sample models: an insurer, an online retailer, a manufacturer, a telecom operator, an electricity grid and a university.
- Four complete [examples](README.md#examples): one HTML file, a React app, a dashboard and a report in Node.
- [A finished package](docs/library.md#install) for pnpm, yarn and bun, which do not build a package from GitHub.
- A guide for [contributors](CONTRIBUTING.md), a page about [security](SECURITY.md) and forms for issues.

**Corrected**

- The names in the capability map, Relief and Redline are larger when the picture is small.
- The names of the domains in the territory map stay readable in a narrow element, and the fields stay in place when the size changes a little.
- The territory map and seven other views use the `ground` of your theme.
- An element that you hide keeps its drawing.
- In Relief, a high block does not cover the name of a group. In the periodic table, a number does not touch its symbol.
- A PNG file is complete in Safari.
- A picture or a PDF that you open by mistake gives a clear message.
- In WebKit, the menus of the controls are readable in dark views.
- The library and Atlas are now tested in Chromium, Firefox, WebKit and Safari on a Mac.

### When you update

- **The size.** The 20 new views and the simulation are in the library, so it adds about 320 KB to your bundle after gzip. In 1.0.0, it was 85 KB. For a page with one or two views, import [`capviz/base` and these views](docs/library.md#only-the-views-that-you-use). That is about 35 KB. The code for the files loads only when you use it.
- **The pictures.** The territory map puts its fields in slightly different places, and some views have a better layout. If you compare SVG files in a test, make them again.
- **Fog.** A value now stays good for 12 months. In 1.0.0, it was 14 months. Give `params: { good: 14 }` for the picture from before.
- **The address of Atlas.** The number of levels is now `levels`. A link with `level` still works.
- **The samples.** The names in the hospital and the small city are clearer, and there are 12 more capabilities. The ids are the same.

## 1.0.0 (2026-12-23)

The first release. The version before it, 0.1.0, had the layout engine and the workbench only.

**The library**

- [22 views](docs/views.md) of one capability model. Each view answers one question and writes its findings in sentences.
- [A flexible model](docs/model.md): a tree with any attributes, links and sets. Only the names are necessary. CapViz connects your attributes to the views by their meaning, and `overview` tells what each view needs.
- `mount` puts a live view in a page, with a tooltip, a selection, zoom, keys and controls. When the view changes, each capability moves to its new place.
- `draw` and `toSvg` make a file in Node or in a browser. The same input gives the same file. In a browser, `png` makes a picture.
- `<cap-view>` is an HTML element for a page without a framework.
- `parseTable` and `fromTable` read rows from Excel, Google Sheets, CSV and TSV.
- Light, dark and print themes, and colours and fonts of your own.
- [`defineView`](docs/custom-views.md) makes a view of your own. It gets all that the built-in views have.
- A [JSON schema](schema/model-v1.json) for a model, and four samples: a bank, a hospital, a small city and an airline.

**The Atlas app**

- [Atlas](https://thomasrohde.github.io/CapViz/atlas/) shows a model in all views, side by side or two at a time, with a tour, a table that you can edit and files for your slides. It also reads your own sheet, and the sheet stays in the browser.
- [A link](docs/atlas.md#a-link-to-a-view) opens a view with its options, and `embed=1` puts it in a frame in another page.

**The layout engine**

- The engine of version 0.1.0 is now `capviz/engine`. The import `capviz` has it too, so earlier code continues to work.
- The workbench moved to [`/workbench/`](https://thomasrohde.github.io/CapViz/workbench/).

**The website**

- [A page](https://thomasrohde.github.io/CapViz/) that the library draws, with a film of 86 seconds.
