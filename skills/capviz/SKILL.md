---
name: capviz
description: Work with a business capability model from the command line. Reads Excel, CSV, ArchiMate and JSON, checks how the data was read, answers a question in plain words with a true headline and its proof, makes a complete deck for a board in one command, finds and filters capabilities, adds up cost by owner or domain, finds gaps, simulates an outage, compares two versions, converts between formats, and makes a live HTML page, an SVG, a PNG or PowerPoint slides from 49 views. Use when a person has a capability map or a capability model in a file and wants to ask something about it, check it, change it, convert it or show it.
license: MIT
compatibility: Needs Node.js 22 or newer, or the program capviz, which needs nothing. Without the file in scripts/, npx gets it from npm the first time.
---

# CapViz from the command line

`capviz` reads one capability model and answers questions about it in short text. It runs on this computer and sends no data.

## Start it

- Is there a file `scripts/capviz.mjs` beside this file? Then use `node <this folder>/scripts/capviz.mjs`. It is complete and needs no network.
- If not, does `capviz --version` answer with 1.5.0 or higher? Then use `capviz`.
- If not, use `npx -y @trohde/capviz@latest`.
- No Node.js on this computer? Then there is a program for Windows, Mac and Linux at https://github.com/ThomasRohde/CapViz/releases/latest. Ask the person before you get it.

Below, `capviz` means that command. **Run it one time without words, and read that page.** It is enough for most work, and most work needs 1 to 3 commands.

## Work in this order

1. **Know the question.** If the person did not say what they want to see or decide, ask. `capviz help choose` tells how. For a longer talk about the correct view, use the skill `pick-capability-view`.
2. **Start with the command that answers it.** Each answer has a line **Read**: how CapViz read the columns. Is a role wrong? Then the answer is wrong too, without an error. Correct it with `--role "cost=Annual budget"`. For a file that is new to you or untidy, run `capviz inspect FILE` first: it shows the domains, each column and the faults.
3. **A question?** `capviz answer FILE "THE QUESTION"` gives the answer in one true sentence, the rows behind it, each doubt and the best view. When the line **Near to the question** comes in place of **Answer**, the data does not have what the person asks for: say this first. Add `--out answer.pptx` (or `.html`, `.png`, `.svg`) for the picture with this sentence as its title.
4. **More than one picture?** `capviz deck FILE --about "THE QUESTION" --out board.pptx` makes the complete deck, and prints the headline and the proof of each slide. You do not need to draw or look at the views before that. Change a headline with `--headline ID="…"`.
5. **Read the lines Look out and Doubt**, and tell them to the person. If you can see pictures, look at the finished file one time. Then give the person the path, the answer with its number, and what it does not show.

## Which command

| The person asks | Command |
|---|---|
| Any question in plain words | `answer FILE "their words"`, with `--out answer.pptx` for a slide |
| A deck for the board, or some slides about one thing | `deck FILE --about "their question" --out board.pptx`, with `--template company.pptx` for the look of the company |
| The same deck with the data of this month | `deck NEW --from deck.json --out board.pptx`, after a first deck with `--save deck.json` |
| What can this data tell us? | `answer FILE`, or `views FILE` for all views |
| What is in this file? Is it good? | `inspect FILE`, and `tree FILE` for the names |
| Where is fraud? Who uses the CRM? | `find FILE fraud`, `query FILE --where "systems=CRM"` |
| How is our part? | `show FILE "Risk management"`: its parts and its largest gaps. With `--focus "Risk management"`, each command is about this part only |
| What costs the most? What is weak and important? | `query FILE --sort -cost`, `query FILE --where "maturity<=2 and importance>=4"`, `query FILE --where "gap>=1" --sort -gap,-importance` |
| What does each owner, system or domain cost? | `query FILE --by owners --sort -cost`, `query FILE --level 1 --select cost` |
| Where do we spend most, and are we good at it? | `draw FILE --view relief --theme traffic --out spend.pptx` |
| Who owns what, and how mature is it? | `draw FILE --view map --by list=owners --out map.html` |
| How far are we from the target? | `draw FILE --view iris --out gaps.html`, or the map with `--by color=gap --theme traffic` |
| A deck from views that they choose | `draw FILE --view map,relief,outage --title "COVER" --title map="HEADLINE" --text map="SENTENCE" --out board.pptx` |
| What happens when this stops? What is the most dangerous? | `simulate FILE --fail NAME --hours 8 --at 09:00 --out outage.png`, `rank FILE` |
| What changed since last year? | `compare OLD NEW --out changes.html` |
| Give me Excel, CSV or JSON | `convert FILE --out model.xlsx` |

No file? `sample:retail-bank` works in place of a file. To write a new model, use the CSV on the first page. `capviz help json` explains the JSON.

## Rules

- Never invent a value. When a column is known for a part only, say it. `inspect` tells the part. It also shows a text such as "All values are samples" or "Draft": tell the person.
- Take a number for a headline from the answer of a command, and not from your memory of it. CapViz checks your `--title`, `--headline` and `--text`. A line **Look out** has the correct number, so write the sentence again. **Not checked** means that you must compare it yourself.
- Most answers end with **Next**: complete commands that you can copy.
- The program shortens long lists and tells you so. In a large model, use `--focus ID`, `--where` or `--level`. Do not read the complete file.
- Put quotation marks around a test with `<` or `>`.
- A live page holds the model. With `--focus ID`, it holds only that part.
- `--json` gives data for a script. Exit codes: 0 done, 1 the answer is no, 2 wrong command, 3 a problem with the file, 4 a fault in CapViz.

## Help, only when you need it

- `capviz help draw`: the options and examples of one command
- `capviz help iris`: one view, when to use it, and what it does not show
- `capviz help topics`: the list of short guides
- `capviz help brand colours`: a search in all help
