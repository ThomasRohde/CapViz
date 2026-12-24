---
name: capviz
description: Work with a business capability model from the command line. Reads Excel, CSV, ArchiMate and JSON, checks how the data was read, finds and filters capabilities, adds up cost by owner or domain, finds gaps, simulates an outage, compares two versions, converts between formats, and makes a live HTML page, an SVG, a PNG or PowerPoint slides from 42 views. Use when a person has a capability map or a capability model in a file and wants to ask something about it, check it, change it, convert it or show it.
license: MIT
compatibility: Needs Node.js 22 or newer, or the program capviz, which needs nothing. Without the file in scripts/, npx gets it from npm the first time.
---

# CapViz from the command line

`capviz` reads one capability model and answers questions about it in short text. It runs on this computer and sends no data.

## Start it

- Is there a file `scripts/capviz.mjs` beside this file? Then use `node <this folder>/scripts/capviz.mjs`. It is complete and needs no network.
- If not, does `capviz --version` answer with 1.2.0 or higher? Then use `capviz`.
- If not, use `npx -y @trohde/capviz@latest`.
- No Node.js on this computer? Then there is a program for Windows, Mac and Linux at https://github.com/ThomasRohde/CapViz/releases/latest. Ask the person before you get it.

Below, `capviz` means that command. Run it one time without words. It gives all commands in 25 lines.

## Work in this order

1. **Check the data.** Run `capviz inspect FILE`. Are the domains correct? Does each important column have the correct role? A wrong role gives a wrong answer and no error. To correct one: `--role "cost=Annual budget"`. For other faults: `capviz help files`.
2. **Know the question.** If the person did not say what they want to see or decide, ask. `capviz help choose` tells how. For a longer talk about the correct view, use the skill `pick-capability-view`.
3. **Answer in text first.** A picture is not always necessary.
4. **Make the picture.** `capviz draw FILE --view ID` tells what the view says about this data. When it answers the question, add `--out`.
5. **Look at it.** If you can see pictures, make a `.png` and look before you send it. Then give the person the path, one fact from the data, and what the view does not show.

## Which command

| The person asks | Command |
|---|---|
| What is in this file? Is it good? | `inspect FILE`, and `tree FILE` for the names |
| Where is fraud? What does it need? | `find FILE fraud`, then `show FILE ID` |
| What costs the most? What is weak and important? | `query FILE --sort -cost`, `query FILE --where "maturity<2.5" --where "importance>=4"` |
| What does each owner, system or domain cost? | `query FILE --by units --select cost`, `query FILE --level 1 --select cost` |
| Which picture fits? What can I show? | `views FILE`, or `views FILE --ask "their words"` |
| Make a page, a picture or slides | `draw FILE --view ID --out map.html`, or `.svg`, `.png`, `.pptx` |
| What happens when this stops? What is the most dangerous? | `simulate FILE --fail ID --hours 8`, `rank FILE` |
| What changed since last year? | `compare OLD NEW` |
| Give me Excel, CSV or JSON | `convert FILE --out model.xlsx` |

No file? `sample:retail-bank` works in place of a file. To write a new model, read `capviz help json` or `capviz help sheet`.

## Rules

- Never invent a value. When a column is known for a part only, say it. `inspect` tells the part.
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
