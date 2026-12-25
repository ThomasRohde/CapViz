# How to contribute

Thank you for your time. The most useful things are small: a view that looks wrong with your model, a sentence in a guide that is not clear, or a question that no view answers. [Open an issue](https://github.com/ThomasRohde/CapViz/issues/new/choose) for these.

For a large change, open an issue first. Then we agree on the idea before you write the code.

**Do not post confidential data.** Issues and pull requests are public. Use invented names and numbers, or one of the [sample models](models).

## Run it

You need Git and Node.js 22 or newer.

```sh
git clone https://github.com/ThomasRohde/CapViz.git
cd CapViz
npm ci
npm run dev
```

Open [localhost:4186](http://127.0.0.1:4186/) for the Atlas app, and [localhost:4186/workbench/](http://127.0.0.1:4186/workbench/) for the layout engine. After a change in `src/` or `app/`, run `npm run build` and load the page again.

| Folder | What it holds |
|---|---|
| `src/model` | The model: the tree, the attributes, the links, the sets and the tables |
| `src/scene` | Text, colours and shapes. This part needs no browser |
| `src/views` | One file for each view |
| `src/office` | Excel, ArchiMate and PowerPoint files, without a dependency |
| `src/cli` | The command line. `tools/cli.mjs` makes one file of it, `dist/bin/capviz.mjs`, with the library, the guides and the skills. The folder `cli` is the old command line of the layout engine |
| `src/dom` | The live view in a page: `mount`, the keys, the movement and the files |
| `app` | The Atlas app. It uses only the public functions of the library |
| `site`, `tools/site` | The website |
| `docs`, `examples`, `models` | The guides, the examples and the sample models |
| `skills` | [The skills](docs/cli.md#give-it-to-your-ai-assistant) for AI assistants. The files in `.agents` and `.claude` lead to them |

## Test it

```sh
npm test               # The model, the views and the engine. Run this for each change.
npm run test:browser   # The workbench, the app and a model with 3,000 capabilities.
npm run test:pages     # The website and the guides.
npm run test:package   # The package in an empty project.
```

The browser tests need Chromium. Run `npx playwright install chromium` one time, or set `CAPVIZ_BROWSER` to the path of Chrome or Edge.

`npm run build && node tests/engines.mjs firefox` tests the library and the app in Firefox. It needs Firefox and `geckodriver`. With `webkit`, it needs the driver of WebKitGTK, which is for Linux only. With `safari`, it needs a Mac. GitHub runs all three for each pull request, so you do not have to.

`npm run test:pages` takes some minutes. After one time, `npm run build:pages && node tests/pages.mjs docs` runs only the tests of the guides. `CAPVIZ_ENGINE=firefox` or `CAPVIZ_ENGINE=webkit` runs the same tests in that browser, after `npx playwright install firefox webkit`. GitHub does it for each pull request.

`npx prettier --check <files>` checks the format of the code. The guides in `docs/` keep their own format.

## Add a view

1. Start with the question. A view answers one question, and it must be a different question from [the others](docs/views.md).
2. Make the view in your own page first. [Make a view](docs/custom-views.md) explains all parts, and you do not have to change the library for this.
3. Try it with 10 capabilities, with 100 and with [3,000](docs/custom-views.md#a-large-model), at 680 and at 2400 pixels wide, in the light, dark and print themes.
4. To propose it for the library, put it in `src/views/`, and add it to `src/views/index.ts`. Then run `npm run build` and `node tools/guide.mjs --pictures`. This writes the page about the views and draws its pictures. `node tools/skill.mjs` adds the view to the notes for AI assistants. Run `npm run build` again, because the command line holds these texts. `node tools/all-views.mjs` draws the picture with all views, and `npm test` shows each text that has an old number of views.
5. Send a pull request with a picture and the findings that the view writes.

The rules are short. The same input gives the same drawing, so do not use `Math.random` or the date. Colour alone does not carry a meaning. Each finding is true for each model.

## Change the command line

The help, the check of the options and the table in the guide all come from one list: `src/cli/commands.ts`. `src/cli/answer.ts` and `src/cli/deck.ts` are thin: the answers come from `src/answer`. The words that people use for a view are in `site/content/views`. After a change there, run `node tools/words.mjs`, and `node --test tests/answer-ask.test.mjs` tells how many of the 375 questions find their view. Use only the first half of these questions to make it better, so that the other half stays a check. After a change of a command, a guide or a skill, run `npm run build && node tools/guide.mjs && npm run build`. The first build gives the guide its table, and the second one puts the guide in the program. `node dist/bin/capviz.mjs` starts it.

`node tools/program.mjs` puts Node.js in it, and makes one program for your computer in `dist/program`. This needs Node.js 26. With `CAPVIZ_PROGRAM=dist/program/capviz`, `node --test tests/command-line.test.mjs` tests that program. GitHub does this on Windows, Mac and Linux.

Assistants pay for each word that they read. Keep an answer short, tell what you left out and how to get it, and end with the next command.

## Files that you cannot change

The layout engine is part of [a study](research/BLIND-REVIEW.md). AI reviewers compared its drawings without the names of the algorithms. Their votes are only valid for exactly these drawings, so the code that made them is frozen:

`src/index.ts`, `src/core`, `src/algorithms`, `src/render`, `src/evaluation`, `src/experiments`, `data`, `cli`, `package-lock.json` and some files in `tools`.

`npm run verify:freeze` checks them, and the tests on GitHub draw the study again to see that nothing moved. Because `package-lock.json` is in the list, the library also gets no new dependencies. If you find a fault in one of these files, open an issue.

## Write it

The text in the guides, the app and the findings uses Simplified Technical English. Many readers do not have English as their first language.

- One idea in each sentence. Short sentences, and common words.
- The active voice: "The view shows the cost", not "The cost is shown".
- The same word for the same thing. We say *capability*, *domain*, *group*, *view* and *finding*.
- No idioms, no slogans, and no claim that you did not check.
- A comment in the code says why, not what.

The code uses American spelling for names, such as `color`. The text uses British spelling, such as *colour*.

## Make a release

This part is for the maintainer. The example is version 1.5.0.

1. Change the version in `package.json` and in `CITATION.cff`, with its date. In the changelog, change the heading **Unreleased** to the version and the date.
2. Commit, and open a pull request. Wait until all its checks are green.
3. Add the tag `v1.5.0` to the last commit of the pull request, and push it. [A workflow](.github/workflows/publish.yml) tests the package and publishes it as [`@trohde/capviz`](https://www.npmjs.com/package/@trohde/capviz) on npm.
4. When npm has the version, merge the pull request with a merge commit, so that the tag stays in `main`. The merge publishes the website, so its guides must not be older or newer than the package on npm.
5. Make a release on GitHub from the tag. [A second workflow](.github/workflows/program.yml) adds the programs for Windows, Mac and Linux to it, in some minutes. Look at the release after that: the links in the guide need these three files.

There is no npm token. npm trusts this repository and the file `publish.yml`, and it refuses each other source. A version on npm can never change. For a fault, publish the next version.

Versions 1.0.0 and 1.1.0 are not on npm. They had the name `capviz` and came from GitHub. Never change or remove their files in `site/packages/`: the lock files of other projects have their hashes.

## Send it

Make a branch, and open a pull request to `main`. Say what changes for a person who uses CapViz, and how you tested it. Add a line below **Unreleased** at the top of the [changelog](CHANGELOG.md), and add this heading when it is not there. Your work gets the [MIT licence](LICENSE).

Be kind. The [code of conduct](CODE_OF_CONDUCT.md) is short.
