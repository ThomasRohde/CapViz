# Security

## Report a problem

Do not open a public issue for a security problem. Use the private form of GitHub:

**[Report a vulnerability](https://github.com/ThomasRohde/CapViz/security/advisories/new)**

You can also find it on the security tab of the repository, with the button **Report a vulnerability**. You need a GitHub account. Only you and the maintainer can read the report.

Write what an attacker can do, the steps or a small model that shows it, and the version. Use invented data.

CapViz has one maintainer, so an answer can take some time.

## Versions

The latest version gets the corrections.

## What is in scope

CapViz draws data that can come from other people, so these are important:

- Text in a model, a sheet or a link that runs as HTML or as a script, in a page or in an SVG file.
- An Excel, ArchiMate, CSV or JSON file that does more than give a model, for example one that uses all the memory of the computer. The readers have limits for this.
- A file or a link that makes the Atlas app send data to another place.
- Code in the package or on the website that is not from this repository.

A very large model that makes a page slow is not a security problem. Open an issue for it.

## What CapViz does with your data

The library sends no data. It reads a file only when you give it the file or its address, for example in `<cap-view src="model.json">`. Your browser itself opens the Excel and ArchiMate files, and makes the PowerPoint files. Atlas keeps your model in the storage of your browser, and nowhere else.
