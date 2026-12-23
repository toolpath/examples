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

There are two ways to install it: download the ready-made zip and install it like any Fusion
add-in, or build it yourself from a clone of this repository. Use one or the other: both are the
same add-in, and two copies running at once clash.

### Install the zip

1. Download
   [`ToolpathPlanner.zip`](https://github.com/toolpath/examples/releases/latest/download/ToolpathPlanner.zip)
   and unzip it on your computer in a folder you can find. Keep the unzipped folder named
   `ToolpathPlanner`: Fusion needs the folder named like the add-in. CI builds the zip from `main`
   whenever the add-in changes; every build is on the
   [releases page](https://github.com/toolpath/examples/releases).
2. In Fusion, open the **Scripts and Add-Ins** dialog (Shift+S), click **+** to add a script or
   add-in from your device, and choose that `ToolpathPlanner` folder (the one holding
   `ToolpathPlanner.manifest`).
3. Select **ToolpathPlanner** and click **Run**. Check **Run on Startup** to start the Toolpath
   Planner automatically whenever you open Fusion.
4. The Toolpath icon shows in the **Setup** section of the **Manufacture** workspace. Click it and
   [sign in](#sign-in) using your portal.toolpath.com account.

To update, stop the add-in, replace the folder with the one from a newer zip, and run it again.

### Build it yourself

From a clone of this repository:

```bash
pnpm install --frozen-lockfile
pnpm --filter @toolpath/example-fusion-planner build
```

Fusion loads the built palette from `app/dist/`. Then, in Fusion:

1. Open the **Scripts and Add-Ins** dialog (Shift+S), click **+** to add a script or add-in from
   your device, and choose this `fusion-planner` folder.
2. Select **ToolpathPlanner** and click **Run**.

After changing anything under `app/src/`, build again and reopen the palette. After changing the
Python, stop and run the add-in again: Fusion keeps the old modules loaded.

### Sign in

Click the Toolpath icon in the **Setup** section of the **Manufacture** workspace. The first
time, the palette asks you to **Sign in with Toolpath**: your browser opens Toolpath's sign-in,
where you choose your team, and comes back to the add-in. The API key it gives is saved in your
home folder (`~/.toolpath/planner.json`, readable only by you), never in the add-in folder.
Signing in on another computer replaces that key, and this one has to sign in again. To sign out
or change team, click **Connection** on the palette's start page.

### Choose the Engine

[`config.json`](config.json), in the add-in's folder whichever way you installed it, names the
Engine the add-in uses:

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

`python3 fusion-planner/scripts/package.py` builds `release/ToolpathPlanner.zip` from the last
commit. CI runs it on `main` and publishes the zip as a
[release](https://github.com/toolpath/examples/releases).
