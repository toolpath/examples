# Tool matching

Upload a part and a Fusion tool library, click a feature, pick the direction to machine it from,
and see every tool in the library that can machine it.

Built with [`@toolpath/tool-matching`](https://www.npmjs.com/package/@toolpath/tool-matching),
[`@toolpath/tool-support`](https://www.npmjs.com/package/@toolpath/tool-support),
[`@toolpath/viewer`](https://www.npmjs.com/package/@toolpath/viewer) and
[`@toolpath/icons`](https://www.npmjs.com/package/@toolpath/icons).

## Run it

Copy `.env.example` to `.env` and set `VITE_TOOLPATH_API_KEY`. Then, from the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --filter @toolpath/example-tool-matching dev
```

1. **Upload part**: a CAD file, which the Toolpath API analyzes. Each upload is one billed analysis.
2. **Upload tool library**: a Fusion tool library exported as `.json`. It is read in the browser.
3. **Click a face** on the part. An arrow appears for each direction its features are machined from.
4. **Click an arrow.** The panel lists the tools that machine the feature from that direction.

## Read it

| File                                                   | What it does                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| [`src/part.ts`](src/part.ts)                           | Uploads and analyzes a CAD file, and reads the report matching needs. |
| [`src/tool-library.ts`](src/tool-library.ts)           | Converts a Fusion tool library into the library matching reads.       |
| [`src/tools-for-feature.ts`](src/tools-for-feature.ts) | Finds every tool that machines one feature.                           |
| [`src/main.tsx`](src/main.tsx)                         | The page: the two upload buttons.                                     |
| [`src/part-view.tsx`](src/part-view.tsx)               | The 3D part: click a face, then a direction arrow.                    |
| [`src/tool-list.tsx`](src/tool-list.tsx)               | The list of tools for the picked feature.                             |

## How it works

**The part.** `createPart`, upload, `updatePart` to analyze, `waitForJob`, then read the report.
The report leaves out each feature's datasheet, which matching needs, so they are read with
`getPartFeatures` and put back with `withDatasheets`.

**The tool library.** `readFusionLibrary` from `@toolpath/tool-support/import/fusion` converts each
Fusion entry into a tool and its holder, in millimetres. `matchable` keeps the tools matching
knows (drills, taps, end mills, chamfer mills) and `withReach` works out how far each one reaches.

**Picking a feature.** One face can belong to several features, each machined from its own
direction. Clicking a face gives its features (`pick.owners`). The page groups them by their
`machiningDirection` and shows an arrow for each with `DirectionArrows`. Clicking an arrow picks
the features from that direction.

**Finding the tools.** `readFeature` reads what the feature asks of a tool. `mapFeature` lists the
ways to make it (drill, helical mill, mill, chamfer, tap…). `solveFor` finds every tool in the
library that fits each way, or a `gap` that says why none does.

## Before you ship something like this

Keep your API key on a server. This example puts it in the browser to stay short, so anyone who
can load the page can read it.
