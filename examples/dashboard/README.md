# A dashboard with two linked views

A tool for the person who asks: if this stops, who feels it? One HTML file, without a framework. Open [`index.html`](index.html) in a browser.

- **Two views, one selection.** Select a capability in one view, and the other view follows. Point at it, and both views mark it.
- **The time changes both.** Move the time after the failure. The map shows who feels it until then.
- **Findings.** Each sentence comes from CapViz. Point to one to see its capabilities, and select it to keep them.
- **Light and dark.** One button changes the page and the views.

The functions to read first are `mount`, with `onSelect`, `onHover` and `onParams`, and `mark`, which sets the `highlight` of both views.

The page reads the library, the fonts and the model from `thomasrohde.github.io`. To put it on your own server, install CapViz, serve the folders `dist`, `fonts` and `models` of the package, and change the three addresses in the file.

The hospital and all its data are invented.
