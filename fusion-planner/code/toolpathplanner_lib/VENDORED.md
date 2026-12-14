# Vendored code

`tp_import/` and `engine/api.py`, `engine/region_mesh.py` are copied unchanged from
toolpath/vibe-kit at commit 2ece075 ("Edit a plan's features the way the quoting planner
does: restate its spec"). They live under this add-in's prefixed package so they cannot
collide with another add-in, or with the vibe-kit itself, on `sys.path` (AGENTS.md PY-5).

- `engine/api.py` — Toolpath Engine API client (stdlib only). Runs on worker threads here.
- `engine/region_mesh.py` — region triangles, centroids, which feature cuts each region.
- `tp_import/` — builds Fusion CAM setups, tools and operations from a plan's cam-export.zip.
  The add-in calls `source.find` + `fusion.populate(body, plan.Plan(zip), generate=False,
delete_made=True)` on the main thread, never `loader.load`.

They keep their own `print()` diagnostics (Text Commands window). To update, copy the files
again from a newer vibe-kit commit and change the commit above. Don't edit them in place; if a
fix is needed, make it in vibe-kit and re-vendor.
