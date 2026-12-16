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

## Local changes, to take to vibe-kit

- **Copies of the part's component** (2026-12-11): a document holding the part's component more
  than once, one occurrence per setup (as documents made for the legacy add-in do), machines one
  part. `tp_import/placement.py` is new (pure matrix math); in `tp_import/fusion.py`,
  `body_setups` matches setups by the component's body (`same_body`) rather than the occurrence,
  `setup_frame`/`setup_statement` take the part and read a setup on another copy in part
  coordinates (`copy_of`, `to_copy`), and `populate` draws that setup's geometry, imports its
  sheets, finds its faces and draws its previews on the copy it machines. `holds` is gone
  (`setup_bodies` replaces it). Re-vendoring from vibe-kit drops this unless it is made there.
- **Bodies as the design sees them** (2026-12-11): a setup's models, and a body clicked in
  Manufacture, come through Manufacture's own occurrences ("CAM Component:1", one named for the
  document), whose tokens the design can't find. `tp_import/fusion.py` gains `design_occurrence`
  and `design_body`, which find the same body through the design's root.
- **Parts inserted from another document (xrefs)** (2026-12-11): such a body's
  `parentComponent.parentDesign` is the source document's. `fusion.part_design` now always answers
  the open document's design, and `source.describe` records the open document.
