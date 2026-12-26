# The Atlas app

Atlas shows one model in all views, in your browser. You need no code and no account. [Open Atlas](https://thomasrohde.github.io/CapViz/atlas/).

## What you can do

- **Views.** The column at the left shows a live picture of each view. Use `[` and `]` for the view before and after. **All views** shows them side by side.
- **Tour.** The tour tells the story of one organisation in some stops. Page Down goes to the next stop, and Page Up goes back.
- **Notes.** Point to a sentence, and the map shows the capabilities that it is about. Select a capability to see its values and its neighbours. A value that comes from a capability above it says so. **What if it stops?** shows its failure, hour by hour.
- **Listen.** A voice explains the view in English. In the tour, it tells the story and goes on by itself. No sound starts without a click, and the words are also on the screen.
- **Edit.** A grid with one row for each capability. Change a value, a name or the place in the tree, and the picture changes at once.
- **Check.** Atlas finds what is wrong or old in the model, and repairs it with one click.
- **Ask, or find.** Press `/`, and write a question or a part of a name. The answer is a true sentence, and the picture that shows it. See [questions and answers](#questions-and-answers).
- **Two views side by side.** Select **More**. The two views have the same selection.
- **Deck.** Collect answers and views, put them in order, and make a PowerPoint file, also in the template of your company.
- **Export.** SVG, PNG, a poster, a PowerPoint slide or deck, the model as Excel or JSON, or a link.
- **Code.** The code for exactly what is on the screen.

## Questions and answers

Above each view is a headline: the first thing that the data says. **See the rows** opens the capabilities behind it, with their values and the way to the number. **Change the headline** shows the other true sentences, and you can write your own. Atlas compares your own sentence with the data, and tells you when the data says something else. Your sentence stays when you update the model. When Atlas now has another sentence for the same picture, **Look** stands beside yours, with the difference.

| You write                         | You get                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| _Where should we invest first?_   | The sentence, the view that shows it, and its rows                                          |
| _weak and important ones of Anna_ | The list, with a ring on each result in the view. **Save as Excel** takes the list with you |
| _payment proc_                    | The capability with that name, on any level                                                 |
| _a deck for the board_            | A complete deck that you can change                                                         |

You can leave something out: _weak capabilities outside Payments_, or _how many capabilities does Anna not own_. When you ask two questions in one, Atlas answers the first one and names the other one.

A picture is sometimes only near to your question. Then the line above the headline says so: **Near to your question. Not used: “March”.** A number never comes with such a line, because Atlas gives a number only when it uses all your words.

When a filter finds 60 capabilities or fewer, the map has only these, in their domains, and you can read each name. **Only these 11** changes between this map and the complete map with rings. A number in a ring tells how many of the found ones are inside that box.

The rings also go into the picture, the slide, the deck and the link. The same is true for a sentence that you select at the right of the view.

The deck starts with its answer: one or two sentences with the names and the numbers of its slides. When you write your own title on the slide that answers the question, your words are the answer.

After you [update your model](#a-newer-file-of-your-model), the deck tells which of its headlines are not true any more. One click takes the new ones. It also names the capabilities that are new behind a headline and those that are gone. A title in your own words stays. When CapViz now has a different number for its picture, the slide says **Look**, with the number of before and of now.

A slide shows the level that you see. When this level has more names than a slide can show with 10 points or more, the slide shows a higher level, and Atlas tells you before it makes the file. A template can have less room than the slides on the screen. Then Atlas tells which pictures of your deck have a higher level in the file.

## Your data

Select **Use your data**, or drop a file on the page. Atlas opens an Excel workbook, an ArchiMate file, CSV and JSON. You can also paste rows from a spreadsheet, or names with spaces before the lower levels.

Atlas reads all sheets of a workbook, and it shows what it understood before the map opens:

- **The map.** The number of capabilities on each level, and the tree. A wrong level is easy to see here.
- **Questions.** When a wrong guess gives a wrong number or a wrong name, Atlas asks. For example, 216 costs are a million times larger than the others, or 48 names of owners look like 12 names in other forms. The most probable answer is chosen already, and each choice shows what it gives, such as the total.
- **Sheets and columns.** For each one, Atlas tells what it is for. Is something wrong? Choose what it really is, for example "Maturity (to-be)" is the target. Atlas reads the data again at once.
- **Views.** How many views your data opens, and what the other ones need.
- **Values of.** The date of your values. Atlas takes it from the file, or from its name, such as `Map 2026-11.xlsx`. Without both, it is today. Projects that ended, and values that are old, count from this date.

Atlas remembers your answers with the model. When you open the file of the next month, it asks only what is new.

The guide to the model explains the columns of [a sheet](model.md#a-sheet), and what CapViz reads from [Excel](model.md#an-excel-workbook) and [ArchiMate](model.md#an-archimate-file).

The data stays in this browser. Atlas does not send it to a server. In a private window, a browser can refuse to keep data. Then your model goes away with the page. Atlas tells you this, and you can save the model as a file.

## Change the model

Select **Edit**. The grid stands beside the view, so you see what a change does.

- **Values.** Type in a cell, and press Enter. `2,5` and `2.5` are the same number. A wrong text stays in the cell, with the reason, and the old value stays in the model.
- **Many cells.** Copy and paste a block between Atlas and Excel. Select many rows, and set one value for all of them.
- **The tree.** Add, rename, move, merge and remove a capability with the menu of its row, with the keys, or with the mouse. All that belongs to a capability moves with it. When you remove one, its cost goes out of the groups that have their own cost, and Atlas says so. When it had no cost of its own, the group keeps its cost, and Atlas tells you which share goes to the other parts.
- **Names.** To give one owner or one system another name at all capabilities, open the menu of its cell and select **Rename … everywhere**. A name that is there already makes one of the two. For many rows, **to only** also changes the groups that you selected and that have an owner of their own.
- **Links.** The columns **Needs** and **Supplies** have the links between capabilities. Write a name, and a delay behind it when there is one, such as `Identity (4 h)`.
- **Columns.** Add one, give it another name, or say what it means to the views. For a number, you can give the scale and [the limits for the colours](library.md#limits-for-red-amber-and-green).
- **Find rows.** Sort by a column, filter it, or show only the rows without a value.
- **The date.** **Values of** below the grid tells from when the values are. Change it when you brought them up to date.

These keys save time:

| Key | What it does |
|---|---|
| Enter | On a name: a new capability below it. On a value: open the cell, and store it |
| F2 | Change the name or the value |
| Tab, Shift+Tab | On a name: one level down or up |
| Ctrl+Enter | On a name: a new capability inside it. In an open cell: the same value in all selected rows |
| Alt+Enter | A new line in a text |
| Alt+↑, Alt+↓ | Move the row up or down |
| F6 | Go to the bar for the selected rows, and Escape to come back |
| Ctrl+X, Ctrl+V | Move rows. On a domain, they go inside it |

Each change has an undo with Ctrl+Z, also after you close the editor. The undo goes back 200 steps, but not past the moment when you opened the model. The versions go back further.

**Check** beside the grid lists what a careful colleague would find: missing values, equal names, one owner in two forms, a value outside its scale, a review of long ago, and links that go in a circle. Select a line to see its rows. Many of them have a repair, and you see what it changes before you accept it. When a thing is correct as it is, tell Atlas to leave it out.

## Your models

Select the name of the model at the top. This page has all your models, the bin and the samples. A model in the bin stays there for 30 days.

**Start a new model** has three ways: an example of your line of business without the domains that you do not have, a list of names with spaces before the lower levels, or an empty map. Then the editor opens. A list that you write stays there until you make a map from it, also after a reload.

Atlas stores each change in this browser, at the latest two seconds after it. It also keeps versions: one for each day of work, and one before each large change. The older ones become fewer with time: one for each day, then one for each week, and then one for each month. A version with a name stays. Select **Edit** and then **Versions** to keep a version with a name, to compare one with your model, to look at it, or to go back to it. A step back to a version has an undo, and the present state stays as a version.

When the browser has no more room, Atlas removes the pictures of the models and then the oldest versions that it kept by itself, but only as many as necessary, and it tells you. When that is not enough, your changes stay in the page, and Atlas asks you to save the model as a file.

When a drawing did not finish and you closed the page, the next start shows the list of your models. The model that you had opens in another view.

The browser can delete the data of a site, for example when the disk is full. **Download a backup of all models** makes one file with all models and all versions, but without the models in the bin. **Open a file** reads it back, and it never replaces a model that you have. When only the settings of a model are different, such as the findings that you ignored, the state of the backup comes as a version of that model.

### One model, two computers

In Chrome and Edge, a model can live in a file. On the page with all models, select ⋯ and then **Keep this model in a file**, and choose a folder of OneDrive, SharePoint or Teams that is on both computers. On the other computer, select **Open a file** and choose the same file. Atlas writes each change to the file, and it looks for the changes of the other computer when you come back to the page and each 4 seconds while you see it.

When both sides changed the model, Atlas puts the changes together. It asks only when both changed the same thing, or when it does not know the last state that the two had in common. Then it shows both states, you choose one of them or, when that is possible, both together, and Atlas keeps both as versions. Two tabs with the same model work in the same way. When one tab deletes a model for ever, the other tab says so, and a change there makes a new model of it.

Firefox and Safari cannot write to a file. There, you download the file and open it on the other computer. Atlas knows what the two have in common.

## Your data in other programs

To use a model in another program, select **Export** and then **Model as Excel** or **Model as JSON**. You can change the workbook in Excel and open it again. The JSON file keeps [some more details](model.md#an-excel-workbook).

## A newer file of your model

When your own model is open, select **Update**, or drop the newer file on the page. Atlas shows what changed since the last file before anything happens.

- **The answer first.** One sentence tells how many capabilities are new, gone, renamed and moved, and how many values changed. Beside it, a map shows where.
- **Your own changes stay.** Atlas keeps the last file with your model, so it knows who changed what. When you and the file changed the same thing, you decide. Press `1` or `2`.
- **New names.** When a group and its parts have new names, Atlas asks if it is the same group. One answer is enough for the group and its parts.
- **You choose.** Each group and each change has a tick. Open a group to see its changes with their place.
- **The date.** The model gets the date of the new file. You can change it. For a list, or a file with a part of the model, the date stays. Atlas tells you when a file is older than the model.
- **A part of the model.** A file with one domain, with some columns, or with only names and values changes only what it talks about. An empty cell does not remove a value. When an owner stays for this reason, and the group above gets another owner, the page tells you. You can also paste the ratings from a workshop.
- **No wrong totals.** When a column has another currency, size or scale than the model, Atlas asks before a value of it comes in. It shows one capability as an example, and you can type the rate between two currencies. Atlas converts the values, or it changes the full model to the new unit, or it leaves the column out. It knows the answer in the next month.
- **You can correct the reading.** Open **How Atlas reads the columns** to give a column another meaning. When rows have no name, Atlas cannot read them. Then it does not remove what is not in the file, unless you tick it.

An open decision stays open: the next update asks it again. When an old group then stays beside a new one, Atlas says how much money may count two times. You can close the review and go on later with the same file, because your decisions stay until you close the page. Atlas keeps a version from before and one from after the update, and undo brings the model back. At the end, you get a text for a mail.

## A large model

Choose the sample **Universal bank** to try this. It is invented, and it has 3,073 capabilities in five levels.

- **Go in.** Atlas shows the deepest level with readable names. Double-click a capability to open it, and the view shows what is inside. With the keyboard, press Enter two times.
- **Go back.** The path above the view shows where you are, such as _Universal bank / Payments / Card payments_. Select a name in it, or press Backspace.
- **See more or less.** The buttons + and − beside the path show one level more or less.
- **Use the keyboard.** The views at the left are one stop: go from one to the next with the arrow keys. The two links before them jump to the menu and to the answer.
- **Find a name.** Press `/`. The field looks at all levels. Select a result, and Atlas opens the part of the model where it is.
- **See all of it.** The [deep map](views.md#deep-map) holds all levels on one sheet. Turn the wheel to zoom in, and more names come.

## PowerPoint

Select **Export**. **PowerPoint slide** gives the view on the screen. **PowerPoint deck, all views** gives one slide for each view that has its data, and that can take some seconds. Each slide has a title, the picture, the findings as text, the source and speaker notes.

Select **With shapes that I can edit** first, and each box and each name is a shape of PowerPoint. Without it, each view is one sharp picture.

A deck of a large model goes by level. After the map comes one slide for each domain. In a slide show, select a domain on the map to go to its slide.

## A link to a view

The address holds what you see. For your own model, it stands behind a `#`, so that a browser never sends a name from your model to the website. You can also write an address:

| Key         | Example                     | Meaning                                                                                                                                                                        |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `view`      | `view=shockwave`            | The id of [a view](views.md)                                                                                                                                                   |
| `with`      | `with=territory`            | A second view                                                                                                                                                                  |
| `model`     | `model=city-hospital`       | A sample: `retail-bank`, `insurer`, `online-retailer`, `manufacturer`, `telecom-operator`, `electricity-grid`, `city-hospital`, `university`, `universal-bank` or `small-city` |
| `select`    | `select=payment-processing` | The selected capability                                                                                                                                                        |
| `focus`     | `focus=payments`            | The opened capability. The view shows what is inside                                                                                                                           |
| `levels`    | `levels=2`                  | How many levels the view shows. Without it, Atlas selects the level                                                                                                            |
| `theme`     | `theme=dark`                | `light` or `dark`. Without it, Atlas follows the setting of the computer                                                                                                       |
| `by-…`      | `by-size=people`            | The attribute for a channel                                                                                                                                                    |
| `where`     | `where=maturity<3`          | A filter. The view puts a ring on each result                                                                                                                                  |
| `finding`   | `finding=2`                 | The second sentence at the right of the view, and a ring on what it is about                                                                                                   |
| A parameter | `hours=12`                  | A parameter of the view                                                                                                                                                        |
| `embed`     | `embed=1`                   | Only the view and its controls, for a frame in another page                                                                                                                    |

Example: [what stops in 12 hours when payments fail](https://thomasrohde.github.io/CapViz/atlas/?view=shockwave&capability=payment-processing&hours=12&theme=dark).

A link holds no data. A person who opens a link to your own model gets a page that tells this, and how to get the model. They never see a sample in its place. Send them the model as a file. Atlas also tells you this before it copies such a link. To put your own model in a page of Confluence, SharePoint or Notion, use [this recipe](recipes.md#a-live-view-in-confluence-sharepoint-or-notion).

## Build your own app

Atlas is also an example of an app on top of CapViz. It has no framework, and it uses only the public functions of the library. The code is in [`app/`](../app). To run it on your computer:

```sh
git clone https://github.com/ThomasRohde/CapViz.git
cd CapViz
npm ci
npm run dev
```

Then open the address that you see in the terminal.
