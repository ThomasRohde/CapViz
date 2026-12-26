# The Atlas app

Atlas shows one model in all views, in your browser. You need no code and no account. [Open Atlas](https://thomasrohde.github.io/CapViz/atlas/).

## What you can do

- **Views.** The column at the left shows a live picture of each view. Use `[` and `]` for the view before and after. **All views** shows them side by side.
- **Tour.** The tour tells the story of one organisation in some stops. Page Down goes to the next stop, and Page Up goes back.
- **Notes.** Point to a sentence, and the map shows the capabilities that it is about. Select a capability to see its values and its neighbours. **What if it stops?** shows its failure, hour by hour.
- **Listen.** A voice explains the view in English. In the tour, it tells the story and goes on by itself. No sound starts without a click, and the words are also on the screen.
- **Table.** Change a value, and the picture changes at once.
- **Ask, or find.** Press `/`, and write a question or a part of a name. The answer is a true sentence, and the picture that shows it. See [questions and answers](#questions-and-answers).
- **Two views side by side.** Select **More**. The two views have the same selection.
- **Deck.** Collect answers and views, put them in order, and make a PowerPoint file, also in the template of your company.
- **Export.** SVG, PNG, a poster, a PowerPoint slide or deck, the model as Excel or JSON, or a link.
- **Code.** The code for exactly what is on the screen.

## Questions and answers

Above each view is a headline: the first thing that the data says. **See the rows** opens the capabilities behind it, with their values and the way to the number. **Change the headline** shows the other true sentences, and you can write your own. Atlas compares your own sentence with the data, and tells you when the data says something else.

| You write                         | You get                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| _Where should we invest first?_   | The sentence, the view that shows it, and its rows                                          |
| _weak and important ones of Anna_ | The list, with a ring on each result in the view. **Save as Excel** takes the list with you |
| _payment proc_                    | The capability with that name, on any level                                                 |
| _a deck for the board_            | A complete deck that you can change                                                         |

The rings also go into the picture, the slide, the deck and the link. The same is true for a sentence that you select at the right of the view.

After you [update your model](#a-newer-file-of-your-model), the deck tells which of its headlines are not true any more. One click takes the new ones.

## Your data

Select **Use your data**, or drop a file on the page. Atlas opens an Excel workbook, an ArchiMate file, CSV and JSON. You can also paste rows from a spreadsheet.

- For a workbook, Atlas tells which sheet it reads. You can choose a different one.
- Atlas shows how many views your data opens, and what the other views need.
- A note about the data tells where CapViz had to choose, for example between two parents.

The guide to the model explains the columns of [a sheet](model.md#a-sheet), and what CapViz reads from [Excel](model.md#an-excel-workbook) and [ArchiMate](model.md#an-archimate-file).

The data stays in this browser. Atlas does not send it to a server.

## Your models

Select the name of the model at the top. This page has all your models, the bin and the samples. A model in the bin stays there for 30 days.

**Start a new model** has three ways: an example of your line of business without the domains that you do not have, a list of names with spaces before the lower levels, or an empty map. Then the editor opens.

Atlas stores each change in this browser. It also keeps versions: one for each day of work, and one before each large change. Select **Edit** and then **Versions** to keep a version with a name, to compare one with your model, to look at it, or to go back to it. A step back to a version has an undo, and the present state stays as a version.

The browser can delete the data of a site, for example when the disk is full. **Download a backup of all models** makes one file with all models and all versions. **Open a file** reads it back, and it never replaces a model that you have.

### One model, two computers

In Chrome and Edge, a model can live in a file. On the page with all models, select ⋯ and then **Keep this model in a file**, and choose a folder of OneDrive, SharePoint or Teams that is on both computers. On the other computer, select **Open a file** and choose the same file. Atlas writes each change to the file, and it looks for the changes of the other computer when you come back to the page and each 4 seconds while you see it. When both sides changed the model, Atlas asks what to use, and keeps both states as versions.

Firefox and Safari cannot write to a file. There, you download the file and open it on the other computer. Atlas knows what the two have in common.

## Your data in other programs

To use a model in another program, select **Export** and then **Model as Excel** or **Model as JSON**. You can change the workbook in Excel and open it again. The JSON file keeps [some more details](model.md#an-excel-workbook).

## A newer file of your model

When your own model is open, select **Update**, or drop the newer file on the page. Atlas shows what changed since the last file before anything happens.

- **The answer first.** One sentence tells how many capabilities are new, gone, renamed and moved, and how many values changed. Beside it, a map shows where.
- **Your own changes stay.** Atlas keeps the last file with your model, so it knows who changed what. When you and the file changed the same thing, you decide. Press `1` or `2`.
- **You choose.** Each group and each change has a tick. Open a group to see its changes with their place.
- **A part of the model.** A file with one domain, with some columns, or with only names and values changes only what it talks about. An empty cell does not remove a value. You can also paste the ratings from a workshop.
- **No wrong totals.** When a column has another unit than before, Atlas asks. It can divide the values for you.

An open decision stays open: the next update asks it again. Atlas keeps a version from before and one from after the update, and undo brings the model back. At the end, you get a text for a mail.

## A large model

Choose the sample **Universal bank** to try this. It is invented, and it has 3,073 capabilities in five levels.

- **Go in.** Atlas shows the deepest level with readable names. Double-click a capability to open it, and the view shows what is inside. With the keyboard, press Enter two times.
- **Go back.** The path above the view shows where you are, such as _Universal bank / Payments / Card payments_. Select a name in it, or press Backspace.
- **See more or less.** The buttons + and − beside the path show one level more or less.
- **Find a name.** Press `/`. The field looks at all levels. Select a result, and Atlas opens the part of the model where it is.
- **See all of it.** The [deep map](views.md#deep-map) holds all levels on one sheet. Turn the wheel to zoom in, and more names come.

The table has one row for each capability at the last level of the opened part.

## PowerPoint

Select **Export**. **PowerPoint slide** gives the view on the screen. **PowerPoint deck, all views** gives one slide for each view that has its data, and that can take some seconds. Each slide has a title, the picture, the findings as text, the source and speaker notes.

Select **With shapes that I can edit** first, and each box and each name is a shape of PowerPoint. Without it, each view is one sharp picture.

A deck of a large model goes by level. After the map comes one slide for each domain. In a slide show, select a domain on the map to go to its slide.

## A link to a view

The address holds what you see. You can also write it:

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
