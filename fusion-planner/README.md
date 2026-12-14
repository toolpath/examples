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

You need Autodesk Fusion (Windows or macOS) and a Toolpath account on a team whose admin has
authorized Toolpath for Fusion. The add-in signs in with Toolpath (OpenID Connect, as a public
client with PKCE) and gets an API key of your own from the sign-in: there is no key to paste.

[`config.json`](config.json) names the Engine the add-in uses:

| Key               | Default                    | What it is                                                                    |
| ----------------- | -------------------------- | ----------------------------------------------------------------------------- |
| `api_url`         | `https://api.toolpath.com` | The Toolpath Engine API.                                                      |
| `oauth_client_id` | `tpc_48b485d3d27bb920`     | The add-in's client id in that Engine's Portal. Not a secret.                 |
| `portal_url`      | from `api_url`             | Optional: Portal, where `api_url` isn't `https://api.…` (`portal.…` is used). |

To test against staging, set `api_url` to `https://api.staging.toolpath.com` and
`oauth_client_id` to the staging Portal's client id. Sign-ins are kept per Engine, so going back
keeps the Production one. Toolpath staff register the app in each Portal as a **Desktop /
mobile** (public) client with the loopback redirect URL `http://127.0.0.1/oauth/callback` (the
add-in listens on a port the OS picks), as described in the services repository's
`docs/oauth-apps.md`.

```bash
pnpm install --frozen-lockfile
pnpm --filter @toolpath/example-fusion-planner build
```

Fusion loads the built palette from `app/dist/`. Then, in Fusion:

1. **Utilities → Scripts and Add-Ins** (Shift+S) → **Add-Ins** → **+**, and choose this
   `fusion-planner` folder.
2. Select **ToolpathPlanner** and click **Run**.
3. Open the **Manufacture** workspace: the Toolpath button is in **Milling → Setup**.

The first time, the palette asks you to **Sign in with Toolpath**: your browser opens Toolpath's
sign-in, where you choose your team, and comes back to the add-in. The API key it gives is saved
in your home folder (`~/.toolpath/planner.json`, readable only by you), never in the add-in
folder. Signing in on another computer replaces that key, and this one has to sign in again.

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
