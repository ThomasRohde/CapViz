# Make your first map

CapViz takes one list of business capabilities and draws it in 22 views. Each view answers one question. There are three ways to start. Choose the one that fits you.

- [I have a sheet, and I write no code](#a-sheet-and-no-code)
- [I want one HTML file](#one-html-file)
- [I build an app with npm](#an-app-with-npm)

## A sheet and no code

1. Open [Atlas](https://thomasrohde.github.io/CapViz/atlas/) and select **Use your data**.
2. Go to your sheet in Excel or Google Sheets. Select the rows and the row with the column names. Copy them.
3. Paste them in Atlas. It tells you how many views your data opens, and what the other views need.
4. Select **Show my map**.

You have no sheet yet? Copy this one, or start from [a template](https://thomasrohde.github.io/CapViz/templates/).

```text
Domain	Capability	Maturity	Target	Cost
Bikes	Buy bikes	3	4	6
Bikes	Repair bikes	2	4	9
Bikes	Move bikes	4	4	12
Stations	Choose places	3	3	2
Stations	Keep stations clean	3.5	4	4
Stations	Supply power	2	3.5	5
Riders	Sell passes	4	4.5	3
Riders	Answer riders	1.5	4	3
Riders	Take payments	4.5	4.5	2
```

This sheet opens 9 of the 22 views. Only the names are necessary, and each column that you add opens more views. Your rows stay in the browser: Atlas does not send them anywhere.

For your slides, select **Export** and then **Picture as PNG**. To continue on another day, or on another computer, export the **Model as JSON** and open that file later.

**Next:** [which columns CapViz knows](model.md#a-sheet), and [a picture for PowerPoint](recipes.md#a-picture-for-your-slides).

## One HTML file

Save this text as `map.html` and open the file in a browser. You do not install anything.

```html live
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>City bikes</title>
  <link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />

  <div id="map"></div>

  <script type="module">
    import { mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

    const model = [
      { name: 'Bikes', children: [
        { name: 'Buy bikes', cost: 6 },
        { name: 'Repair bikes', cost: 9 },
        { name: 'Move bikes', cost: 12 },
      ] },
      { name: 'Stations', children: [
        { name: 'Choose places', cost: 2 },
        { name: 'Keep stations clean', cost: 4 },
        { name: 'Supply power', cost: 5 },
      ] },
      { name: 'Riders', children: [
        { name: 'Sell passes', cost: 3 },
        { name: 'Answer riders', cost: 3 },
        { name: 'Take payments', cost: 2 },
      ] },
    ]

    mount('#map', { model, view: 'territory', fonts: 'atlas' })
  </script>
</html>
```

Try it here first. Change a number or a name in the code, and the picture changes. Change `territory` to `wordmap` or `map`, and you get a different view.

The file gets CapViz from this site, so the computer must be online. Your capabilities do not leave the computer. That address always has the newest version. For a page that other people depend on, use [your own copy](recipes.md#your-own-copy-of-the-library).

**Next:** [all options of a view](library.md#a-live-view), and [the 22 views](views.md).

## An app with npm

CapViz is not on npm yet. This command gets version 1.0.0 from GitHub and builds it. You need Git, and Node.js 22 or newer.

```sh
npm install github:ThomasRohde/CapViz#v1.0.0
```

Do you use pnpm, yarn or bun? Then the address on GitHub does not work well. Use the finished package:

```sh
pnpm add https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz
```

It needs no Git and no build. [Install](library.md#install) tells more.

The package has no dependencies. It contains TypeScript types, and a sample bank that you can use while you build:

```js live wide
import { mount } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

// What stops when payments fail? Move the slider, or select a name.
const view = mount('#map', {
  model: bank,
  view: 'shockwave',
  params: { capability: 'payment-processing', hours: 12 },
  controls: true,
  fonts: 'atlas',
  onSelect: (id) => console.log(id),
})
```

The page needs an element with `id="map"`. The view takes the width of that element. All values of the bank are invented.

**Next:** [the library](library.md), [React, Vue and Svelte](recipes.md#react-vue-and-svelte), and [your data](model.md).

## Not sure yet?

- To see what is possible, look at [the views](views.md) or open [Atlas](https://thomasrohde.github.io/CapViz/atlas/) with a sample.
- To know if you can use CapViz at work, read [the questions](questions.md).
- To let an AI assistant write your model, use [this prompt](recipes.md#let-an-ai-assistant-make-your-model).
