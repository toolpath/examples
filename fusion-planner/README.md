# Fusion planner

An [Autodesk Fusion](https://www.autodesk.com/products/fusion-360) add-in that plans a part with
Toolpath and loads the CAM back into the open document. Pick a body, decide which features each
direction machines, let Toolpath plan it, review the operations and tools, then load the setups,
tools and toolpaths into Fusion's Manufacture workspace.

It is a Python add-in with a React palette built on
[`@toolpath/ui`](https://www.npmjs.com/package/@toolpath/ui),
[`@toolpath/viewer`](https://www.npmjs.com/package/@toolpath/viewer) and
[`@toolpath/plan`](https://www.npmjs.com/package/@toolpath/plan).

## Run it

You need Autodesk Fusion (Windows or macOS) and a Toolpath API key. See the
[authentication guide](https://developers.toolpath.com/authentication).

```bash
pnpm install --frozen-lockfile
pnpm --filter @toolpath/example-fusion-planner build
```

Fusion loads the built palette from `app/dist/`. Then, in Fusion:

1. **Utilities → Scripts and Add-Ins** (Shift+S) → **Add-Ins** → **+**, and choose this
   `fusion-planner` folder.
2. Select **ToolpathPlanner** and click **Run**.
3. Open the **Manufacture** workspace: the Toolpath button is in **Milling → Setup**.

The first time, the palette asks for your API key. It is saved in your home folder
(`~/.toolpath/planner.json`, readable only by you), never in the add-in folder.

After changing anything under `app/src/`, build again and reopen the palette. After changing the
Python, stop and run the add-in again: Fusion keeps the old modules loaded.

## Read it

| Path                                                                 | What it is                                                                     |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`ToolpathPlanner.py`](ToolpathPlanner.py)                           | Fusion's entry point: puts `code/` on the path and starts the commands.        |
| [`code/toolpathplanner_commands/`](code/toolpathplanner_commands/)   | The toolbar button, the palette and its message handlers.                      |
| [`code/toolpathplanner_lib/`](code/toolpathplanner_lib/)             | Reading bodies and tool libraries, Toolpath API jobs, loading CAM into Fusion. |
| [`app/src/`](app/src/)                                               | The palette: Settings, Plan and Review steps.                                  |
| [`app/src/api/fusion-bridge.ts`](app/src/api/fusion-bridge.ts)       | The one bridge between the palette and Python.                                 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md), [`PRACTICES.md`](PRACTICES.md) | Patterns and practices for Fusion add-ins with a React palette.                |
| [`AGENTS.md`](AGENTS.md)                                             | Rules for working on the add-in, for people and coding agents.                 |

## Check it

```bash
pnpm --filter @toolpath/example-fusion-planner check-types
pnpm --filter @toolpath/example-fusion-planner test        # Vitest
python -m pytest fusion-planner/code/toolpathplanner_tests  # Python, with a stand-in adsk
```

Integration tests run inside Fusion: the add-in's **Run Tests** button writes
`code/toolpathplanner_tests/fusion_test_results.json`, and CI checks that it matches the code.

`python3 fusion-planner/scripts/package.py` builds an install zip from the last commit.
