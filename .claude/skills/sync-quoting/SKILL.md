---
name: sync-quoting
description: Bring Toolpath quoting's latest Plan Part / Review Plan changes into the Fusion planner add-in's ported copy (fusion-planner/app/src/quoting/), then clean them up to this codebase's rules. Use when asked to sync, update, re-copy or catch the fusion planner up with quoting.
---

# Sync the Fusion planner's quoting copy

`fusion-planner/app/src/quoting/` is a copy of quoting's frontend (`public-apps/quoting/src` in
`toolpath/toolpath_services`), cleaned up for this repo: components split one-per-file with named
Props (TS-5), `@toolpath/ui` controls (TS-6), `dark:` zinc classes (TS-9), quoting's spec references
(`D-10`) stripped, and exports nothing uses trimmed. A sync runs **backwards** (3-way merge quoting's
changes into the copy as if it were quoting's file) then **forwards** (redo the cleanup on what came
in). `fusion-planner/scripts/sync-quoting.mjs` does the mechanical parts;
`fusion-planner/scripts/quoting-sync.json` records the commit last synced from and how each file maps.

Run everything from `fusion-planner/`. The services checkout is found as a sibling of this repo
(`../toolpath_services`, or `--services <dir>` / `$TOOLPATH_SERVICES`). The script reads upstream
with `git show <rev>:…` after a fetch, so that checkout's branch and working tree don't matter and are
never touched.

## 1. See what changed

```sh
node scripts/sync-quoting.mjs status            # fetches, compares quoting-sync.json's commit → origin/main
```

Start from a clean tree, on a branch. Note the target sha it prints and use `--to <sha>` from here on,
so every step reads the same upstream even if main moves.

## 2. Bump the packages

Quoting builds against its workspace's `public-packages/*`; the add-in against their npm releases.
Compare `public-packages/{plan,quoting,ui,viewer,dfm,…}/package.json` versions at the target with
`app/package.json`, check there is no pending `.changeset/*.md` at the target (the code would need an
unreleased package), and `pnpm add` the released versions in `app/`. Only `@toolpath/*`: a new
third-party dependency is AUTO-2, ask first.

## 3. Backwards: merge

```sh
node scripts/sync-quoting.mjs merge --to <sha>
```

It prettier-formats both upstream snapshots (upstream uses oxfmt) and `git merge-file`s each 1:1 file
in place, then writes `.quoting-sync/REPORT.md` (gitignored). Work the report:

- **Conflicts** — resolve by hand. Take upstream's behaviour; keep the copy's deliberate
  differences (spec refs stripped, `dark:` classes, trims). Upstream's own refactors (braces,
  renames) are worth taking: the closer the copy, the cleaner the next merge.
- **Split or replaced** — not merged. `.quoting-sync/splits/<file>.diff` is upstream's base→target
  diff (`.base` / `.theirs` beside it). Port each hunk into whichever split file holds that code now
  (`splits` in the config says which); for a **replaced** file (the add-in's own stand-in, e.g.
  `use-plan-draft.ts` → `src/planner/use-local-draft.ts`), port only what applies to the add-in.
- **Deleted upstream** — delete, unless the add-in still uses it.
- **New upstream modules imported** — decide each: port it (pure plan logic, small utils: copy at
  the same path, formatted, so it merges 1:1 next time) or cut the import (quotes, pricing, server,
  assemblies, docs links: the add-in has none).
- **Unmapped** — a file not upstream at the last commit and not in the config: add it to
  `notUpstream` (with where it came from) or `splits`.

Large syncs parallelize well by cluster (the plan tree; the right column with folder details and
holes box; the region session with the draft), each agent owning disjoint files.

## 4. Forwards: clean up

```sh
node scripts/sync-quoting.mjs check
```

Clean means 0 problems; it passes on the copy as it stood after the first port, so every hit is
something a sync brought in. It flags: inline or misnamed Props, `function` components, a second
local Props in a file (TS-5); native form controls (TS-6); a neutral colour class with no `dark:`
counterpart (TS-9); `D-<n>` spec references; conflict markers; and exported values nothing else in
`app/src` uses (TRIM: delete, or drop the `export` where the file still uses it). A hit that is right
as it is goes in `checkAllow` as `"<file> <rule> <message>"`.

Not mechanical, so check by eye: features that need quoting's server, profiles or assemblies cut
minimally; new components with props in their own kebab-case file named after the component (and
added to `splits` under the upstream file they came from); a picker built on quoting's
`ProfilePicker`/modal moved onto the add-in's `SelectField`.

## 5. Verify and record

```sh
cd app && pnpm check-types && pnpm test && pnpm run build && cd ..
pnpm -C .. exec eslint fusion-planner/app/src --max-warnings=0 && pnpm -C .. exec prettier --check fusion-planner
node scripts/sync-quoting.mjs record --to <sha>   # quoting-sync.json now names the commit synced from
```

Also `pnpm audit` after the bumps (DEP-3). Python is untouched by a sync unless the Engine contract
changed. Commit `quoting-sync.json` with the sync: it is the base of the next one.

## Known sources outside main

- `estimate/{detail-fold,library-filter,milling-tool-icon,program-cursor,program-focus,tool-list,tool-sheet}`
  came from quoting's unmerged `pc-estimate-prototype` branch (View program). On main that work later
  landed reshaped under `estimate/program/`; syncing it is a separate job from the plan sync.
- `viewer/part-look.tsx` is from the Kennametal Tool Finder's viewer.
