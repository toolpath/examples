# Vendored code

`tp_import/` and `engine/api.py`, `engine/region_mesh.py` are copied from toolpath/vibe-kit at
commit 13531de (main, "Merge pull request #29 from toolpath/native-three-plus-two": eb1ab5b, "Plan
3+2 setups natively with the 1.53.0 engine API"), with the local changes below. They live under
this add-in's prefixed package so they cannot collide with another add-in, or with the vibe-kit
itself, on `sys.path` (AGENTS.md PY-5).

- `engine/api.py` — Toolpath Engine API client (stdlib only). Runs on worker threads here.
- `engine/region_mesh.py` — region triangles, centroids, which feature cuts each region.
- `tp_import/` — builds Fusion CAM setups, tools and operations from a plan's cam-export.zip, a
  pass tilted off its setup (3+2) in a tool orientation of its tool frame: `assembly.py`,
  `cld.py`, `fixes.py`, `fusion.py`, `library.py`, `operations.py`, `plan.py`, `source.py`,
  `stated.py`, `step.py`, `turning.py`, and the add-in's own `placement.py`. The add-in calls
  `source.find` + `fusion.populate(body, plan.Plan(zip), generate=False, delete_made=True)` on the
  main thread, never `loader.load`.

They keep their own `print()` diagnostics (Text Commands window). To update, copy the files
again from a newer vibe-kit commit, carry the local changes below onto them, and change the
commit above. Don't edit them in place otherwise; if a fix is needed, make it in vibe-kit and
re-vendor.

## Local changes, to take to vibe-kit

Against vibe-kit 13531de; `handoff/vibe-kit-local-changes.patch` (not in git) has them as a patch
on vibe-kit's paths.

- **Copies of the part's component** (2026-12-11; onto 13531de's `populate` 2026-12-22): a
  document holding the part's component more than once, one occurrence per setup (as documents
  made for the legacy add-in do), machines one part. `tp_import/placement.py` is new (pure matrix
  math). In `tp_import/fusion.py`, `body_setups` matches setups by the component's body
  (`same_body`, over `setup_bodies`) rather than the occurrence, and finds the CAM through
  `part_design`: vibe-kit's `holds(model, wanted, design)` is gone. `setup_frame`, `place_setup`
  and `setup_statement` (kept here: vibe-kit removed it) take the part and read a setup on another
  copy in part coordinates (`copy_of`, `to_copy`, `design_matrix`). `populate`, for a milling
  setup filling one of the user's on another copy, draws its geometry in a helper occurrence
  standing on that copy (`geometry_component` and `hidden_occurrence` take `moved`; `matrix`),
  imports its sheets there (`Sheets(design, job, moved)`), finds its faces there (`part_faces`
  takes `moved` and matches by `body_key`), draws its previews there (`preview_toolpath` takes
  `moved`), and reads its WCS back in part coordinates before `stated.frame_mismatch`.
  Re-vendoring from vibe-kit drops this unless it is made there.
- **Bodies as the design sees them** (2026-12-11): a setup's models, and a body clicked in
  Manufacture, come through Manufacture's own occurrences ("CAM Component:1", one named for the
  document), whose tokens the design can't find. `tp_import/fusion.py` gains `design_occurrence`
  and `design_body` (with `component_key`), which find the same body through the design's root.
- **Parts inserted from another document (xrefs)** (2026-12-11; refusal 2026-12-22): such a body's
  `parentComponent.parentDesign` is the source document's. `source.describe` records the open
  document. vibe-kit's `fusion.part_design` answers the open document's design, as the add-in's
  did (only its docstring differs here). vibe-kit's `populate` refuses, in
  `check_in_active_design`, every part whose component is another document's; here it refuses
  only one seen through no occurrence (`foreign_why`'s `linked` false). A part seen through an
  occurrence of the open document, an xref's included, is programmed in the open document and
  selected through that occurrence.
