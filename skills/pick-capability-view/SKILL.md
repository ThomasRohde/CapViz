---
name: pick-capability-view
description: Choose how to show a business capability model. Reads the shape of the data, asks the user what the picture must say and who will see it, and recommends one CapViz view with a picture made from their own data. Use when a person has capabilities (a capability map, an Excel or CSV export, an ArchiMate file or CapViz JSON) and asks which view, map, chart or diagram fits, how to visualise them, or what they can show about cost, maturity, gaps, dependencies, outages, owners, products or change. Also use when a person wants a CapViz page, picture or slide and has not chosen the view.
license: MIT
compatibility: Needs Node.js 22 or newer, and npx gets the program from npm the first time. Or the program capviz, which needs nothing. Without both, use the notes in references/.
---

# Pick a view for a capability model

CapViz draws one capability model in many views, and each view answers one question. So two things decide which view is right: the data and the question. You can read the data. Only the user knows the question.

Read the data, ask the user, and then recommend one view. Do not recommend a view before you know the question. If the message of the user already has the question, do not ask for it again: `capviz answer FILE "THE QUESTION"` chooses the view, and gives the answer, its proof and two other views. For a complete deck, `capviz deck FILE --about "THE QUESTION" --out board.pptx` chooses all views.

## 1. Read the shape of the data

Find the file: in the message, or in the project. It can be an Excel workbook, CSV, an ArchiMate file or JSON with `roots`. When there are two or more that fit, ask which one. When the model is only in code, write it to a temporary JSON file.

```sh
npx -y @trohde/capviz@latest inspect capabilities.xlsx
npx -y @trohde/capviz@latest views capabilities.xlsx
```

Below, `capviz` means `npx -y @trohde/capviz@latest`. If there is a file `scripts/capviz.mjs` in this folder or in the folder of the skill `capviz` beside it, use `node` with that file. It is the same program, and it needs no network. If `capviz --version` answers with 1.5.0 or higher, use `capviz`. The program runs on this computer and sends no data.

`inspect` prints what the model has: the levels, the attributes, the sets and the links. `views` prints each view that the data fills. **Says** is the first fact that the view tells about this data. **Doubt** is a reason not to use it here. At the end, it tells which data opens more views.

Then check how CapViz read the file. Are the domains correct? Does each important column have the correct role? A wrong role gives a wrong picture and no error. When a column has no role but looks like a cost or a maturity, tell the user, and give the role yourself: `--role "cost=Annual budget"`. `capviz help files` has the other corrections.

**No file yet?** Go to step 2. Then tell the user which columns the view needs. The notes have this under **How to add it**. In a sheet, the columns Owner, Systems, Products, Journeys and Projects become sets, with a semicolon between two names. The column Needs becomes links, such as `Crew Rostering (6 h)`.

**You cannot run the program?** Without Node.js, there is [a complete program for Windows, Mac and Linux](https://github.com/ThomasRohde/CapViz/releases/latest). Ask the user before you get it. If that is not possible, read the names of the columns, and compare them with **Needs** in the notes.

## 2. Ask the user

Ask all questions in one message, and then wait for the answer. If you have a tool that asks questions with options, use it. If not, write the options with numbers.

**Question 1: What must people see or decide with this picture?** Give three or four options, and let the user write a different answer.

- Make the options from the views that the data fills. Take them from different parts of the list below.
- Write each option as a question of the user's business, with a fact from **Says**. For example: "Where does the money go? Five capabilities take 65% of it."
- Do not use the names of the views. Nobody knows yet what an iris or a loom is.
- Leave out a view with a doubt, or tell the doubt.

**Question 2: Who looks at it, and where?**

1. People in a meeting, on a slide or on paper
2. Readers of a live page, an app or a dashboard
3. A group in a workshop, with a shared screen
4. Only the user, to explore the data

**Question 3, only for more than 200 capabilities: All of the model, or one part?** Give the names of the domains.

You cannot ask, because no person can answer now? Take the most probable question, say that you chose it, and give the second one too.

## 3. Choose

The question decides. `capviz answer FILE "THE QUESTION"` finds the nearest views. Or find two or three in the list below. Then read their notes: `capviz help ID`, or the file of their part. The notes tell for whom a view is, what it does not show and when a different view is better. **People say** has the words that people use for this question.

Then look at these points, in this order:

1. **The data.** A view without its data is not possible now. If it is clearly the best answer, tell the user which data opens it, and recommend the best view that works today. Never invent values.
2. **The doubt.** A doubt from the program is a reason to take the next view, or a sentence that you must tell the user.
3. **The place.** A slide and a page of paper do not move. There, the first picture must have the answer. Some views show one thing at a time: `compass`, `shockwave`, `outage`, `division` and `table`. For these, choose the capability, the part or the programme together with the user.
4. **The people.** A group that sees the picture for one minute needs a form that it knows, such as `map`, `territory`, `spread`, `transit`, `bedrock` or `balance`. A picture with a story, such as `ladders`, `pinball`, `eyes`, `orchard` or `clockwork`, is good when a person explains it.

When two views remain, ask one more question. The lines "is better when" in the notes give you the words.

Two different questions need two views. Do not put both in one picture. And do not take `map` because you cannot decide: it answers "Where is it?", and nothing about money, links or time.

## 4. Look at it with the user's data

```sh
capviz draw capabilities.xlsx --view balance,territory --out choice.html
```

This prints all that the views say, and makes one live page with the two views. Does a sentence answer the question of the user? If not, try the next view. If you can see pictures, use `--out choice.png` and look at each one. Give the user the path of the page.

A view can have settings: `--set capability=payments --set hours=12`. `--by size=staff` selects the column for a part of the picture. The program prints the settings and the parts of each view. For one part of the model, add `--focus` with the id of the capability. Then the page holds only that part.

## 5. Recommend one view

Keep it short. Give these five things:

1. The view, with its id, and the question that it answers
2. Why, with a fact from the user's own data
3. What it does not show, and the doubt if there is one
4. The second choice, and when it is better
5. The address of the page, and one question about the next step

For example:

> **Use the balance (`balance`).** The board wants to know where to look first. 3 of your 19 capabilities take 49% of the money, and Heavy Maintenance alone takes more than the 10 smallest together.
>
> It does not show if this money is well spent. If the board asks about each domain, use the territory map (`territory`).
>
> Both views are in choice.html. Do you want the view in your page, or on a slide?

The next step can be:

| The user wants | Do this |
|---|---|
| One page to send | `capviz draw FILE --view balance --out balance.html` |
| A picture | The same with `.svg` or `.png` |
| A slide | The same with `.pptx`. With the answer as its title: `capviz answer FILE "THE QUESTION" --out answer.pptx` |
| A complete deck | `capviz deck FILE --about "THE QUESTION" --out board.pptx` |
| A live view in their own application | `mount('#map', { model, view: 'balance' })` from `@trohde/capviz`. For all options, read [the text for assistants](https://thomasrohde.github.io/CapViz/llms.txt) |
| No code | Open [Atlas](https://thomasrohde.github.io/CapViz/atlas/), drop the file on the page and select the view. The data stays in the browser |

## When no view fits

Say it. A table is better to look up exact values. A line chart is better for one value over some years. A process diagram shows the order of the work, and an organisation chart shows who reports to whom. For a question about capabilities that no view answers, a person can [make a view](https://thomasrohde.github.io/CapViz/docs/custom-views/).

## The questions that the views answer

<!-- questions -->

**What we do and who does it** ([notes](references/overview.md))

- `map` Where does each capability live?
- `deep` Where is each capability, down to the last level?
- `wordmap` Can I read the full model in one minute?
- `periodic` What is each product made of?
- `patchwork` Who does this work, and how many times?
- `constellations` Which capabilities belong together, whatever the organisation chart says?
- `spectrum` Who does the same work?
- `tenants` Which systems do this work, and where do too many do the same?
- `jugglers` Who carries too much, and what has nobody?

**How good we are** ([notes](references/quality.md))

- `iris` How far is each capability from its target?
- `spread` What does the heat map hide?
- `garden` What holds each group back?
- `fog` How much of this map can we trust?
- `ladders` What can pull us down, and what lifts us up?
- `circuit` Where can AI help, and are we ready for it?
- `stadium` Which few of all our capabilities need us first?
- `jigsaw` What does the model not know yet?

**Money and strategy** ([notes](references/strategy.md))

- `territory` Where does the money go?
- `relief` Where is a lot of money on weak ground?
- `mobile` Does the money follow the strategy?
- `sealevel` What still sets us apart when the market catches up?
- `receipt` What does each product cost, line by line?
- `fortress` Where can a rival break in?
- `orchard` Which improvement gives the most for the least effort?
- `autumn` What can we let go, and what does it save?
- `balance` How few capabilities take half of the money?
- `chains` Which goal breaks first, and at which capability?

**What depends on what** ([notes](references/connection.md))

- `transit` How does value flow through the capabilities?
- `contact` Where are the natural seams in the organisation?
- `shockwave` If this capability stops, who feels it, and how soon?
- `outage` What happens, hour by hour, when this stops?
- `bedrock` What does each capability stand on?
- `compass` What is around this one capability?
- `iceberg` How much work is below the water, behind the part that is in sight?
- `clockwork` Where do we wait for ourselves?
- `division` What must we cut or copy if one part leaves?
- `pinball` How many times does the work change hands?
- `freight` Who needs whom, name by name?

**Time and change** ([notes](references/change.md))

- `pulse` When is each capability busy?
- `score` Who plays, and when, in one journey?
- `loom` Where do our change programmes collide?
- `redline` What changed in the model?
- `zipper` What do we keep when two organisations become one?
- `eyes` Which gaps does nobody work on?
- `forecast` Where does trouble come in the next months?
- `arrivals` When does each capability reach its target?
- `table` Who must be in the room for this change?
- `ascent` What must we improve first?
- `regatta` How do we get from today to the target, step by step?

<!-- end of the questions -->
