# The film, the clips and the pictures

Each frame here is output of the real library. A page has a clock: `seek(t)` draws the picture at `t` seconds, and never depends on the frame before it. A script takes a picture of each frame, and ffmpeg joins them.

First run `npm run build:pages`. You also need `ffmpeg` and Chromium. If the scripts do not find a browser, run `npx playwright install chromium`, or set `CAPVIZ_BROWSER` to the path of Chrome or Edge.

| Command | What it makes |
|---|---|
| `node site/film/render.mjs` | The film with its music, `site/media/capviz-film.mp4` |
| `node site/voice/build.mjs --film` | The voice in this film, after each new render, and its captions |
| `node site/film/render.mjs --cover` | The picture for links, and the picture on the film |
| `node site/film/demo.mjs` | The recording of the app |
| `node site/film/social.mjs square` | A clip of 1080 × 1350 for a feed |
| `node site/film/social.mjs vertical` | The same clip in 1080 × 1920 |
| `node site/film/social.mjs loop` | A loop of 6 seconds, as MP4 and GIF |
| `node site/film/social.mjs size-square size-vertical` | A clip of 20 seconds about a model with 3,073 capabilities, in the same two shapes |
| `node site/film/social.mjs talk-square talk-vertical` | A clip of 22 seconds about the command line for an AI assistant, in the same two shapes |
| `node site/film/social.mjs cards` | One picture for each question, and the picture for the repository |

The home page shows a small WebP of the two pictures: `ffmpeg -i site/media/capviz-film.jpg -vf scale=1280:-2 -quality 74 site/media/capviz-film.webp`, and the same for `capviz-app`.

Name more than one part to make them together. The files go to `.tmp/film/social`. `--to <folder>` gives them a different place.

## Change a clip

`social.js` has the scenes, the times and the words. To look at some moments without a film:

```sh
node site/film/social.mjs square vertical --stills 0,1.7,7.4,14.9,23
```

The pictures go to `.tmp/film/social`. `--fast` uses the small pictures of the views from the last time.

Rules for a clip:

- The clips have no sound. The words and the picture must be sufficient.
- One idea in each scene, and not more than eight words together.
- The first frame already has the question. Some apps show it before the clip starts.
- In the vertical clip, the words stay between 250 and 1250 pixels from the top. The apps put their buttons above, below and at the right side.
- The numbers come from the model through `site/js/kit.js`. Do not type them.
- One scene says that the data is invented.

`tiles.html`, `cover.html` and `cards.html` are pages for single pictures. `cues.js` has the times of the film, for the picture, the music and the voice. `wall.js` puts all views on one wall, for the film and the clips, and `words.js` has the words of the clips. `size.js` is the clip about a large model, and `talk.js` the clip about an AI assistant.

The library says which views there are. When a view comes or goes, the wall, its number and the cards are correct after the next render. A quick scene of the film without its view shows the next one from `spare` in `cues.js`.
