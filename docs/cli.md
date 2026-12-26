# The command line

`capviz` reads a capability model and answers in text: what the data has, what costs the most, what stops when a system fails. It also makes pages, pictures and a complete deck. It is made for AI assistants, and it works well for people and for scripts too.

It is one file. It needs [Node.js](https://nodejs.org) 22 or newer, no other package and no network. No Node.js? Then get [the program](#a-program-without-node). Both run on your computer and send no data.

## Start

Try it with an invented bank. You do not install anything:

```sh
npx -y @trohde/capviz@latest answer sample:retail-bank "Where do we spend a lot on weak work?" --out bank.html
npx -y @trohde/capviz@latest deck sample:retail-bank --about "Where should we invest?" --out board.pptx
```

The first line answers a question in text, and makes a live page that you can open, send and keep. The second line makes a complete deck.

For daily use, install it with `npm install --global @trohde/capviz`. Then the command is `capviz`, and it is much faster: `npx` looks for a new version each time, which can take 4 seconds on Windows. CapViz itself needs less than half a second for most questions. The skills use an installed `capviz` when there is one.

No npm? Save [the file](https://thomasrohde.github.io/CapViz/cli/capviz.mjs), and copy it to any place:

```sh
curl -O https://thomasrohde.github.io/CapViz/cli/capviz.mjs
node capviz.mjs inspect capabilities.xlsx
```

## A program without Node

For a computer without Node.js, there is a program that has all in it. Get the file for your computer from [the newest release](https://github.com/ThomasRohde/CapViz/releases/latest):

| Computer               | File                      |
| ---------------------- | ------------------------- |
| Windows                | `capviz-windows-x64.zip`  |
| Mac with Apple silicon | `capviz-mac-arm64.tar.gz` |
| Linux, x64             | `capviz-linux-x64.tar.gz` |

In a terminal on Windows, these lines get the program and start it:

```sh
curl.exe -LO https://github.com/ThomasRohde/CapViz/releases/latest/download/capviz-windows-x64.zip
tar -xf capviz-windows-x64.zip
.\capviz.exe inspect sample:retail-bank
```

On a Mac, or on Linux with the other name:

```sh
curl -LO https://github.com/ThomasRohde/CapViz/releases/latest/download/capviz-mac-arm64.tar.gz
tar -xf capviz-mac-arm64.tar.gz
./capviz inspect sample:retail-bank
```

To start it from any folder with the word `capviz`, put its folder in the `PATH`. Then the skills find it too.

- The file to get has about 40 MB, and the program has 100 to 160 MB, because Node.js is in it. It does the same as the npm package, but not the old commands of the layout engine.
- The program has no signature of a known company. When you get it with a browser, Windows or a Mac can stop it and ask you. The computer of your work can refuse it. Then use `npx`, or ask your IT department.
- It does not update itself. Get the new file after a new release.

## Give it to your AI assistant

In the folder of your project, run:

```sh
npx -y @trohde/capviz@latest skill install
```

This writes two skills to `.claude/skills` and `.agents/skills`. There, Claude Code, Codex, GitHub Copilot, Cursor and others find them. A skill is a folder with instructions that an assistant reads when it needs them.

- `capviz` tells how to answer a question, make a deck, draw, simulate, compare and convert.
- `pick-capability-view` makes the assistant [ask you what the picture must say](recipes.md#let-an-ai-assistant-choose-the-view-with-you), before it chooses a view.

Then ask in your own words: "Which five capabilities in `capabilities.xlsx` cost the most, and are they good enough?"

| Option        | What it does                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--to claude` | Only for Claude Code. `--to agents` is for the others, and `--to FOLDER` is for a folder of your own                                                  |
| `--global`    | For all your projects                                                                                                                                 |
| `--with-cli`  | Also copies the file `capviz.mjs`, so the assistant needs no npm and no network. The [program without Node](#a-program-without-node) does not need it |
| `--force`     | Replaces skills from an older version                                                                                                                 |

An assistant without skills can use the program too. Tell it: "Run `npx -y @trohde/capviz@latest` and do what it says."

Your assistant reads what the program prints: names, sums and findings. Before you use data from work, know the rules of your organisation for AI services.

## How it helps an assistant

- **One page is enough for most work.** The first page shows the usual commands, the usual views, your own words on a slide, and how to write a new model. New assistants tested it in ten rounds, with work such as "make one slide for the management meeting". The help has more levels for the rest: `help draw` explains one command, `help iris` one view, and `help model/links` one part of a guide.
- **A question and a deck are one command each.** `answer` and `deck` print each headline with the rows behind it, so an assistant does not need to look at the pictures before it can tell what they say.
- **It checks what an assistant writes.** A headline with a wrong number gets a line **Look out** with the correct one.
- **Each answer tells how it read your columns.** So a wrong role is visible, and an assistant does not need a check before each question.
- **It knows the words of people.** "Customer check" finds "Know your customer assessment", `owners` finds the column "Responsible", and a sheet can have Danish or German headings.
- **The answers are short.** A model with 3,000 capabilities gives the same length of answer as a small one. When a list is longer, the program tells how many lines are left and how to get them.
- **Each answer has a next step.** Below **Next**, there are complete commands to copy.
- **An error tells how to go on.** `capviz drw` answers with `draw`, and a wrong column answers with the nearest name.
- **It tells its doubts.** A cost that is known for 33% only, or a delay that is a guess, is in the answer.

## The commands

| Command                   | What it gives                                                  |
| ------------------------- | -------------------------------------------------------------- |
| `inspect FILE`            | What the model has, and how each column was read               |
| `tree FILE`               | The names with their ids, as a tree                            |
| `find FILE WORDS…`        | Search for a capability by its name                            |
| `show FILE ID…`           | All facts about one capability, or a domain with its parts     |
| `query FILE`              | Filter, sort and group the capabilities, with sums             |
| `views [FILE]`            | The questions that this data answers, with the answers         |
| `answer FILE [QUESTION…]` | A question in your words: the answer, its rows and the picture |
| `deck [FILE] [QUESTION…]` | A complete deck for one question, with true headlines          |
| `draw FILE`               | Draw views that you choose: a live page, SVG, PNG or slides    |
| `convert FILE`            | Write the model as JSON, Excel or CSV                          |
| `simulate FILE`           | What stops, hour by hour, when something fails                 |
| `rank FILE`               | The single points of failure, the worst first                  |
| `compare BEFORE AFTER`    | What changed between two versions of a model                   |
| `help [WORDS…]`           | One command, one view, one topic, or a search                  |
| `sample [ID]`             | Invented models to try, or to start from                       |
| `skill [NAME…]`           | Teach an AI assistant to use CapViz                            |

`capviz help` and the name of a command gives its options and examples.

## Ask a question

```sh
capviz answer bank.xlsx "Where do we spend a lot on weak work?"
capviz answer bank.xlsx "What stops if the payment hub fails at 9 am for 6 hours?" --out outage.png
capviz answer bank.xlsx "Which important capabilities of Group risk are weak?" --out risk.pptx
```

`answer` takes the best view for your words, and prints:

- **Answer**: one sentence that is true for the complete model. It is the title of the file that `--out` makes.
- **Where it comes from**, and the most important rows with their values.
- **The data also says**: other facts of the same picture, or the sum of the money in a list.
- **Doubt**: a reason to be careful, such as a cost that is known for a part only.
- Two other views, for a person who wanted a different picture.

A question for a number, a name or a ranking gets it as the answer, with all its rows: "Which owner has the highest cost?", "What is the total budget of our projects?", "Which applications run out of support before the end of 2027?", "Is Payments more mature than Lending?" The picture is a map or a land that shows it, and the sentence is its title. `--limit 3000` prints all rows. A cost of a shared capability counts with an equal part for each owner, product or system, and the proof says so. When the data has nothing about the question, the first line says so, and what follows has the name "Near to the question".

A question that chooses capabilities gives the list, and the picture marks them. A name in the question can be a capability, a system, an owner, a product or a project. When the model does not have the name, `answer` says so, and does not answer about something else. Without a question, it gives questions that this data can answer.

## Make a deck

```sh
# Plan and make the deck, and keep it for next month
capviz deck bank.xlsx --about "Where should we invest?" --out board.pptx --save deck.json

# Your own words for the cover and for one slide, on the template of your company
capviz deck bank.xlsx --about "Where should we invest?" --title "Three choices for 2027" --headline relief="42% of our money is on weak ground" --template company.pptx --out board.pptx

# The same deck with new data. It tells what changed in each headline
capviz deck new.xlsx --from deck.json --out board.pptx
```

`deck` chooses the views, puts them in an order that tells a story, and writes the cover, the answer on one page, one slide for each view and the notes for the speaker. For each slide, it prints the headline, its proof and the id of the view. With `--out board.html`, it makes a page to send.

- `--about` takes any question, or one of the usual reasons: `invest`, `save`, `stop`, `target`, `changed`, `first`, `domain` and `what`. `capviz deck` alone tells what each one is about.
- `--slides 4` makes it shorter, and `--focus Payments` makes it about one part.
- In a template, the slides get its layouts, colours, fonts and logo. `draw --out deck.pptx` takes `--template` too.
- With `--from`, the headlines of CapViz are those of the new data. Your own headlines stay, and CapViz tells which ones are not true now, and which ones need a look because the number of CapViz for their picture is different. For these it shows the headline of CapViz before and what changed. When most names of the first two levels are not in the new file, CapViz says that the deck was made for a different model, and leaves out the words of a person that it cannot prove.

## Your own headlines

`--title` and `--text` of `draw`, `--title` of `answer`, and `--headline` and `--text` of `deck` take your words. CapViz compares them with the data:

```text
Look out: your headline is not true: "Technology and data takes 38% of the yearly spend". Technology and data has
28% of the yearly spend. Correct: "Technology and data takes 28% of the yearly spend"
```

CapViz makes the file also when a headline is not true, because it is your headline. **Not checked** means that a sentence has a number, and CapViz does not understand the sentence. Then compare it with the text yourself.

## Examples

```sh
# Where do we spend most, and are we good at it? One slide with your own words
capviz draw bank.xlsx --view relief --theme traffic --title "42% of the money is on weak ground" --out spend.pptx

# A deck from views that you choose, with a headline and a sentence for each slide
capviz draw bank.xlsx --view map,relief,outage --title "Where we are" --title map="We do 87 things" --text map="Payments is strong." --out board.pptx

# The owners below each name, and the gap to the target as the colour
capviz draw bank.xlsx --view map --by list=owners --by color=gap --theme traffic --out map.html

# Who has the most money in capabilities that are far below the target?
capviz query bank.xlsx --where "gap>=1.5 and importance>=4" --by owners --sort -cost

# The same kind of list, in your own words
capviz query bank.xlsx --where "only the weak and important ones of Group risk"

# One domain in short: its parts, and its largest gaps
capviz show bank.xlsx "Risk and compliance"

# What stops when a system fails at nine, with the times of the day and a picture
capviz simulate bank.xlsx --fail "Customer platform" --hours 8 --at 09:00 --out outage.png

# What changed since last year: names, places, costs, scores and owners
capviz compare 2025.xlsx 2026.xlsx --out changes.html
```

- In a picture, `gap` is the maturity minus the target. So a value below 0 is far from the target, and it is red with `--theme traffic`. In `query`, `gap` is the target minus the maturity.
- Capabilities that need each other are a loop. In `simulate` and `rank`, people start a loop by hand after 4 hours, as in the view of the outage. `--cold-start 8` is a different time, and with `--cold-start never` nobody helps.

## Choose a view with the user

The data tells which views are possible. Only the user knows the question. So ask before you choose, when the user did not tell it.

1. Run `capviz views FILE`. It gives the question of each view, and the first fact that the view tells about this data.
2. Ask the user two things in one message. **What must people see or decide with this picture?** Give three or four options from the data, as questions of the user's business, with a fact. **Who looks at it, and where?** A slide, a live page, a workshop, or only the user.
3. Read `capviz help ID` for the two nearest views. It tells for whom a view is, what it does not show, and when a different view is better.
4. Run `capviz draw FILE --view ID,ID --out choice.html`, and look at the two views with the user's data.
5. Recommend one view. Give the reason with a fact, what it does not show, and the second choice.

You cannot ask? Then take the question from the request: `capviz answer FILE "where do we spend most"`. It chooses the view, and names two others. Tell the user what you chose and why.

Do not use the names of the views in your question. Nobody knows yet what an iris or a loom is. Do not take `map` because you cannot decide: it answers "Where is it?", and nothing about money, links or time.

`capviz skill pick-capability-view` gives the complete method.

## Files and columns

A file can be an Excel workbook, CSV or text with tabs, an ArchiMate file from Archi or in the exchange format, or [JSON](model.md#start-with-names). `-` reads from stdin, and `sample:retail-bank` is a sample.

CapViz finds the names, the levels and the meaning of the columns. `capviz inspect FILE` tells what it found. When something is wrong, tell it with an option. Each command that reads a file has these options:

| Wrong                                  | Option                                                              |
| -------------------------------------- | ------------------------------------------------------------------- |
| The wrong sheet of a workbook          | `--sheet "Model 2026"`                                              |
| The wrong domains or levels            | `--tree "Pillar,Function,Capability"`, from the top down            |
| A list in which each row has a parent  | `--tree id=Key,name=Title,parent=Above`                             |
| A column has the wrong role, or none   | `--role "cost=Run 2026"`, `--role units=Team`, `--role needs=Input` |
| A number has no unit                   | `--unit "Run 2026=million euro"`                                    |
| The values are in a second file        | `--values costs.csv`. The ID or the name connects the rows          |
| An earlier version is in a second file | `--baseline 2025.xlsx`                                              |
| Only one part is necessary             | `--focus ID`                                                        |

You do not want to write these each time? Write the result to a new file: `capviz convert FILE --role "cost=Run 2026" --out model.json`. A JSON file keeps all. [The guide to the model](model.md#attributes) has all roles.

## Output and exit codes

The result goes to stdout as text. Errors and hints go to stderr. With `--json`, both are JSON on one line, and `next` has the next commands.

| Exit code | Meaning                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| 0         | Done                                                                                                                      |
| 1         | The answer is no: a fault in the data or a difference, with `--strict`. Or the skills in the folder have a different text |
| 2         | The command is wrong. The text tells the correct form                                                                     |
| 3         | A problem with the file or the data                                                                                       |
| 4         | A fault in CapViz. [Please report it](https://github.com/ThomasRohde/CapViz/issues), without your data                    |

In a `.csv` or `.tsv` file, a text that starts as a formula, such as `=1+1`, gets an apostrophe before it, so Excel does not calculate it. CapViz reads the text without the apostrophe.

`--limit N` changes the length of a list. `--out -` writes to stdout: an SVG from `draw`, and JSON from `convert`.

A `.png` needs Chrome, Edge or Chromium on the computer. CapViz looks in the usual places. For a different place, set `CAPVIZ_BROWSER` to the path of the program. `.html`, `.svg` and `.pptx` need no browser.

A `.html` page has all names of the model, but only the columns that its views use. CapViz tells which ones, and which of them can have names of people. For a page with all columns, add `--all-columns` to `draw`. A `.json` file holds the complete model. When a reader can see only a part of the data, use `--focus`: then the file holds only that part.

## Check a model in a build

`--strict` makes a check for a pull request. This step for GitHub Actions stops when the model has a fault, and makes a new page when it has none:

```yaml
- run: npx -y @trohde/capviz@latest inspect model.json --strict
- run: npx -y @trohde/capviz@latest draw model.json --view map,iris,territory --out site/index.html
```

For a build that other people depend on, use a fixed version in place of `latest`.

## The commands before version 1.2

`capviz` was the command of [the layout engine](engine.md) before. Its commands `list`, `layout`, `render`, `validate` and `benchmark` still work in the npm package. A new script can use `capviz engine layout`.
