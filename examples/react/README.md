# CapViz in React

A small app with Vite, React and TypeScript. It shows any view of a model, with a panel for the selected capability. Move a slider in the panel, and the picture changes.

```sh
npm install
npm run dev
```

You need Git and Node.js 22 or newer. The first install builds CapViz from GitHub, and that takes about a minute. With pnpm, yarn or bun, first put [the finished package](../../docs/library.md#install) in `package.json`.

| File | What it does |
|---|---|
| [`src/CapView.tsx`](src/CapView.tsx) | The component. Copy it into your app: the props are [the options of `mount`](../../docs/library.md#a-live-view) |
| [`src/App.tsx`](src/App.tsx) | Holds the model, the view and the selection. The findings below the picture highlight their capabilities |
| [`src/Panel.tsx`](src/Panel.tsx) | The values and the neighbours of one capability |

Two things to know:

- Keep the model in a state, and give a new object when a value changes. `withValues` makes one.
- Make the atlas in `useMemo`. It keeps its layouts, so the next drawing is faster.

The sample model is a bank. All its data is invented.
