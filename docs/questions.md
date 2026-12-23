# Questions

Short and honest answers for the day before you decide. If an answer is not here, [ask on GitHub](https://github.com/ThomasRohde/CapViz/issues).

## Is my data sent anywhere?

No. CapViz draws in your browser, or in your own Node program. It has no server, no account and no statistics. The library uses the network in two places only, and only when you ask for it: `<cap-view src="…">` reads your model from the address that you give, and `embedFonts` reads the font files.

Atlas keeps the last model that you opened in the storage of your browser, so it is there when you come back. The storage stays on your computer. To remove it, delete the data of this site in your browser. A link from Atlas holds the view and the selection, and never your model.

This site is on GitHub Pages. GitHub can see that you asked for a page, as each web server can.

## How large can a model be?

The views are at their best with up to about 200 capabilities. The names must stay readable, and that is the limit, not the speed. On our test computer, the slowest view took about half a second for 200 capabilities.

For a larger model, show the groups first and let the reader open one. See [large models, depth and focus](library.md#large-models-depth-and-focus).

## Which browsers work?

The tests run in Chromium, the base of Chrome and Edge. We do not test in Firefox or Safari yet. CapViz uses standard SVG, CSS and ES modules, and nothing that is only for Chromium on purpose. If you see a fault in another browser, please [tell us](https://github.com/ThomasRohde/CapViz/issues).

Without a browser, `draw` and `toSvg` work in Node.js 22 or newer.

## Is it on npm?

Not yet. With npm, install it from GitHub. Git is necessary:

```sh
npm install github:ThomasRohde/CapViz#v1.0.0
```

The part after `#` is the version. Without it, you get the newest code, and that can change from one day to the next.

pnpm, yarn and bun do not build a package from GitHub without your permission. For them, there is [a finished package on this site](library.md#install). Each version has its own file, and that file never changes.

## Can I use it at work, and sell a product with it?

Yes. CapViz has the [MIT licence](https://github.com/ThomasRohde/CapViz/blob/main/LICENSE). You can use it, change it and sell a product that contains it. Keep the text of the licence with your copy. There is no paid version. The licence gives no warranty.

The two fonts have [their own licence](https://github.com/ThomasRohde/CapViz/blob/main/fonts/LICENSE), the SIL Open Font License. You can use them in your product too, but not sell the font files alone.

Pictures that you make from your own data are yours.

## How does it compare with other tools?

| You need | Use |
|---|---|
| A shared repository of applications, owners and projects, with rights and workflows | An enterprise architecture tool. CapViz stores nothing. It can draw the [export](recipes.md#an-export-with-your-own-column-names) of such a tool |
| One picture that you arrange by hand, with each box where you want it | A drawing tool. CapViz selects the places itself, and you cannot drag a box |
| Many views of one model, in your own page, report or app | CapViz |
| A chart that nobody has made before | D3 or a similar library gives you more freedom and more work. You can also [make your own view](custom-views.md) in CapViz, and get the text, the colours and the keys from it |
| Standard charts, such as lines and bars | A chart library |

## Can people with a disability use the views?

We work on it, and it is not complete.

- Each view works with a keyboard. The arrow keys go to the nearest capability, Enter selects it and Escape goes back.
- A screen reader gets a description of the view, and the name and values of each capability that you go to.
- With the setting for less motion, nothing moves.
- The text has a colour that is readable on its shape. The views use a number, a word or a shape beside colour where the space permits it.

A picture of 90 capabilities is still a picture. Give the same data as a table beside it. The `findings` of a view are good sentences for a text version. We have not done a test with users of a screen reader.

## What does a capability map not show?

A capability is what an organisation can do, such as "Payment processing". The map shows all of them, and one or two facts about each.

- It is not an organisation chart. It does not show who reports to whom.
- It is not a process. It does not show the order of the work. A [journey](views.md#score) comes nearest.
- It does not prove that a value is correct. A maturity of 2 is an opinion until somebody measures it. The [fog](views.md#fog) shows how old each opinion is.
- A colour for a group is a mean, and a mean can hide a weak capability. [Behind the mean](views.md#behind-the-mean) shows them.

## How stable is it?

The version numbers follow [semantic versioning](https://semver.org). In all versions 1.x, your code and your models continue to work. That applies to the functions and options in [the library](library.md) and [make a view](custom-views.md), and to the [JSON schema](../schema/model-v1.json).

A new version can change how a picture looks, for example the place of a label. If you compare pictures in a test, stay on one version until you want the change.

CapViz is a young project with one maintainer. The model is plain JSON, so you can always take your data to another tool.

## How do I get help?

Open an [issue on GitHub](https://github.com/ThomasRohde/CapViz/issues). Write what you did, what you saw and which version you have. A small model that shows the fault helps most. Change the names and the values first: an issue is public.

Nobody promises an answer within a time. There is no paid support.
