"""The Fusion side of a planned body: which bodies can be planned, exporting one, and loading a
plan's CAM back onto it. Main thread only (every function here calls the Fusion API).
"""

from __future__ import annotations

import itertools
import os
import sys
from typing import Any, Callable, Iterator, Optional

import adsk.core
import adsk.fusion

from . import cam_choice, fusion_layout, part_cache
from .part_cache import PartCache
from .tp_import import fusion, plan, source, step

Json = Any


def _design() -> Optional[adsk.fusion.Design]:
    app = adsk.core.Application.get()
    doc = app.activeDocument
    if doc is None:
        return None
    return adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType'))


def _is_helper(occ: adsk.fusion.Occurrence) -> bool:
    name = occ.component.name
    return name.startswith((fusion.GEOMETRY_PREFIX, fusion.FACES_PREFIX, 'Toolpath regions'))


def _each_solid_body(design: adsk.fusion.Design) -> Iterator[adsk.fusion.BRepBody]:
    """Every visible-or-not solid body in the design, as the root assembly sees it (proxies for
    bodies in occurrences), leaving out the CAM importer's own helpers; one at a time, so a caller
    that needs only the first few stops there."""
    root = design.rootComponent
    for i in range(root.bRepBodies.count):
        b = root.bRepBodies.item(i)
        if b.isSolid:
            yield b
    occs = root.allOccurrences
    for i in range(occs.count):
        occ = occs.item(i)
        if _is_helper(occ):
            continue
        bodies = occ.bRepBodies  # proxies in the root context
        for j in range(bodies.count):
            b = bodies.item(j)
            if b.isSolid:
                yield b


def _solid_bodies(design: adsk.fusion.Design) -> list:
    return list(_each_solid_body(design))


def preselected_body() -> Json:
    """`{document, bodies}` as `list_bodies` answers, but holding only the body Settings starts on:
    the one selected in Fusion, else the design's only solid body; none where there are several.
    Stops at the second body, so a large assembly (a machine model) answers at once: listing every
    body's token held the palette at "Connecting to Fusion…"."""
    design = _design()
    app = adsk.core.Application.get()
    if design is None:
        return {'document': None, 'bodies': []}
    selected = selected_body_token()
    if selected:
        found = [adsk.fusion.BRepBody.cast(e) for e in design.findEntityByToken(selected)]
        found = [b for b in found if b]
        if found:
            return {'document': app.activeDocument.name, 'bodies': [_body_row(design, found[0])]}
    first_two = list(itertools.islice(_each_solid_body(design), 2))
    rows = [_body_row(design, first_two[0])] if len(first_two) == 1 else []
    return {'document': app.activeDocument.name, 'bodies': rows}


def list_bodies() -> Json:
    """`{document, bodies: [{token, name, path, visible}]}` for the palette's body picker."""
    design = _design()
    app = adsk.core.Application.get()
    if design is None:
        return {'document': None, 'bodies': []}
    rows = []
    for b in _solid_bodies(design):
        rows.append(_body_row(design, b))
    return {'document': app.activeDocument.name, 'bodies': rows}


def _body_row(design: adsk.fusion.Design, b: adsk.fusion.BRepBody) -> Json:
    occ = b.assemblyContext
    return {
        'token': b.entityToken,
        'name': b.name,
        'path': occ.fullPathName if occ else design.rootComponent.name,
        'visible': b.isVisible,
    }


# Whether `pick_body` is waiting in Fusion's selection prompt (main thread only, so a flag will do).
_picking = False


def pick_body(prompt: str) -> Optional[Json]:
    """Have the user click a solid body in the Fusion view: its row, as `list_bodies` gives one, or
    None when they press Esc. `selectEntity` blocks until then, so this runs from a custom event
    (API-5), never from the palette's request handler."""
    global _picking
    design = _design()
    if design is None:
        raise ValueError('Open a design first')
    # Fusion is held in the prompt until it ends; a second one inside it would leave the user in two.
    if _picking:
        raise ValueError('Fusion is already waiting for a body to be clicked')
    ui = adsk.core.Application.get().userInterface
    _picking = True
    try:
        selection = ui.selectEntity(prompt, 'SolidBodies')
    except RuntimeError:
        # Fusion raises when the selection is aborted (Esc, or `cancel_pick`).
        return None
    finally:
        _picking = False
    body = adsk.fusion.BRepBody.cast(selection.entity) if selection else None
    return _body_row(design, fusion.design_body(body, design)) if body else None


def cancel_pick() -> bool:
    """End the body pick Fusion is waiting on, as Esc would: the palette's way out of the prompt,
    which holds the rest of Fusion until it ends. Answers whether there was one to end."""
    if not _picking:
        return False
    adsk.core.Application.get().userInterface.terminateActiveCommand()
    return True


def body_by_token(token: str) -> adsk.fusion.BRepBody:
    design = _design()
    if design is None:
        raise ValueError('Open a design first')
    found = [adsk.fusion.BRepBody.cast(e) for e in design.findEntityByToken(token)]
    found = [b for b in found if b]
    if not found:
        raise ValueError('That body is no longer in this document')
    return found[0]


def selected_body_token() -> Optional[str]:
    """The body the Fusion selection is on, if exactly one: a convenience for the picker."""
    ui = adsk.core.Application.get().userInterface
    sel = ui.activeSelections
    entities = [sel.item(i).entity for i in range(sel.count)]
    if not entities:
        return None
    try:
        return fusion.design_body(source.body_of(entities), _design()).entityToken
    except ValueError:
        return None


def cache_key(described: Json, root: str, environment: str) -> str:
    """The cache folder of the body `described` (`source.describe`): the one already kept for it in
    its document, though Fusion measured it a hair differently then, else a new one. The same body
    in another document is a new part."""
    fingerprint = described['body']['fingerprint']
    document = described['document']['id']
    same = lambda recorded, current: source.change(recorded, current) is None  # noqa: E731
    return part_cache.matching_key(root, fingerprint, environment, same, document) or part_cache.part_key(
        fingerprint, environment, document
    )


def kept_cache(body: adsk.fusion.BRepBody, root: str, environment: str) -> Optional[PartCache]:
    """The body's cache, where it was opened before in its document unchanged; None for a body
    never opened there."""
    described = source.describe(body)
    same = lambda recorded, current: source.change(recorded, current) is None  # noqa: E731
    key = part_cache.matching_key(
        root, described['body']['fingerprint'], environment, same, described['document']['id'],
    )
    return PartCache(root, key) if key else None


def export_body(token: str, root: str, environment: str) -> PartCache:
    """Write the body as STEP into its cache folder (unless that unchanged body already has one)
    and record how to find it again. Returns the cache."""
    body = body_by_token(token)
    described = source.describe(body)
    cache = PartCache(root, cache_key(described, root, environment))
    cache.ensure()
    # The token can change between sessions; the fingerprint is what identifies the geometry.
    cache.write_json(described, PartCache.SOURCE)
    if not cache.has(PartCache.STEP):
        tmp = cache.path('part.tmp.step')
        step.export_body(body, tmp, thumbnail=cache.path('thumbnail.png'))
        os.replace(tmp, cache.path(PartCache.STEP))
    return cache


# What an operation Generate CAM put into one of the user's own setups carries, so the next
# Generate CAM takes out only those: the importer marks the setups it makes, not operations.
# Kept from before the rename to Toolpath Planner: documents already carry it on loaded CAM.
GENERATED = ('ToolpathShindig', 'generated')


def _operations(setup: Any) -> list:
    every = setup.allOperations
    return [every.item(i) for i in range(every.count)]


def _all_folders(parent: Any) -> list:
    """The folders in `parent` (a setup or a folder), and every one nested in them, outer first:
    Fusion lists a setup's top folders alone."""
    folders = parent.folders
    out: list = []
    for i in range(folders.count):
        folder = folders.item(i)
        out.append(folder)
        out.extend(_all_folders(folder))
    return out


def _generated_folders(setup: Any) -> list:
    """The frame folders a load made in `setup`, marked as its operations are, nested or not."""
    return [folder for folder in _all_folders(setup) if folder.attributes.itemByName(*GENERATED) is not None]


def _clear_generated(design: Any, setups: list) -> int:
    """Take out of `setups` (the user's own) the operations an earlier Generate CAM put there, their
    previews, and the frame folders it made that they leave empty; the user's own operations stay,
    and so do the user's folders and any folder holding the user's operations. Answers how many
    operations went."""
    gone = 0
    for setup in setups:
        for op in _operations(setup):
            if op.attributes.itemByName(*GENERATED) is not None:
                if not op.deleteMe():
                    raise RuntimeError(f'Fusion did not delete {op.name} from {setup.name}')
                gone += 1
        # Innermost first: a folder holding only an emptied one is then empty too.
        for folder in reversed(_generated_folders(setup)):
            if folder.children.count == 0 and not folder.deleteMe():
                raise RuntimeError(f'Fusion did not delete {folder.name} from {setup.name}')
    prefixes = tuple(fusion.preview_prefix(setup) for setup in setups)
    root = design.rootComponent
    for i in reversed(range(root.customGraphicsGroups.count)):
        group = root.customGraphicsGroups.item(i)
        if group.id.startswith(prefixes):
            group.deleteMe()
    return gone


def _mark_generated(setups: list, before: dict, plan_id: str) -> None:
    """Mark the operations a load made in `setups` (the user's own) as the load's, so the next one
    takes them out (`_clear_generated`): each one not there before it (`before`, by setup id)."""
    for setup in setups:
        for op in _operations(setup):
            if op.operationId not in before[setup.operationId]:
                op.attributes.add(GENERATED[0], GENERATED[1], plan_id)


def _drop_previews(design: Any) -> int:
    """Take out the importer's previews of Toolpath's own (ModuleWorks) toolpaths, every one in the
    design, and the handler that shows them on selection: Fusion's toolpaths alone are shown (Paul,
    2026-12-09: "we should show only the Fusion toolpaths"). The importer draws them as it loads;
    it is vendored, so they go here, after. Answers how many went."""
    follower = getattr(sys, '_tp_preview_follower', None)
    if follower is not None:
        adsk.core.Application.get().userInterface.activeSelectionChanged.remove(follower)
        sys._tp_preview_follower = None
    groups = design.rootComponent.customGraphicsGroups
    gone = 0
    for i in reversed(range(groups.count)):
        group = groups.item(i)
        if group.id.startswith(fusion.PREVIEW_PREFIX):
            group.deleteMe()
            gone += 1
    return gone


def _users_setup(stated: list, spec: Json, name: Optional[str]) -> Optional[Any]:
    """The user's setup the importer filled with the export's setup `spec`: the one stated for its
    direction (`fusion.stated_for`, as the importer places it), where its summary row names it
    (`name`), not one it went elsewhere than. By the setup itself, as two of the user's can share a
    name."""
    setup = (fusion.stated_for(stated, spec['direction']) or {}).get('setup')
    return setup if setup is not None and setup.name == name else None


def _made_setup(design: Any, name: str) -> Optional[Any]:
    """The setup an import made of `name` (the importer names each in its summary)."""
    cam = fusion.cam_of(design)
    if cam is None:
        return None
    for i in range(cam.setups.count):
        setup = cam.setups.item(i)
        if setup.name == name and fusion.is_made(setup):
            return setup
    return None


def _into_folders(setup: Any, ops: list, folders: list) -> None:
    """Move `ops`, operations an import made in `setup` in the order it made them, each into the
    Fusion folder of its name in `folders` (one per operation; None stays in the setup), each
    folder made once and marked as the load's (`_clear_generated` takes it out once it is empty),
    then lay them out in their order again: a folder stands where its first operation stood. A
    folder an earlier load made that still stands, holding the user's own operations, is used
    again. Before generation: nothing is moved under a running one."""
    made: dict = {folder.name: folder for folder in reversed(_generated_folders(setup))}
    order: list = []
    for op, name in zip(ops, folders):
        if name is None:
            item = op
        else:
            item = made.get(name)
            if item is None:
                item = made[name] = setup.folders.addFolder(name)
                item.attributes.add(GENERATED[0], GENERATED[1], 'folder')
            op.moveInto(item)
        if not any(each is item for each in order):
            order.append(item)
    for before, item in zip(order, order[1:]):
        item.moveAfter(before)


def _lay_out(design: Any, job: Json, summary: list, laid: dict, stated: list, before: dict) -> list:
    """Make the import's setups the palette's folders one to one: each setup it made named for the
    plan's setup (`laid`, by place in the export), and each 3+2 setup's operations in a Fusion
    folder per frame, those of its own direction in the setup (`fusion_layout`), in a setup it made
    or one of the user's (`stated`, as the importer was given them; their operations from before the
    load, `before` by setup id, stay as they were). A summary row names the setup it went into as it
    is named now. Answers the setups the import made, and the operations it made in the user's, to
    generate."""
    milling = [i for i, s in enumerate(job['setups']) if plan.is_milling(s)]
    # The summary: lathe setups' rows first, then one per milling setup in the export's order.
    rows = dict(zip(milling, summary[len(summary) - len(milling):]))
    # Each Fusion setup the import filled, in the export's order, and its export setups there.
    filled: dict = {}
    for index, row in rows.items():
        name = row.get('fusion_setup')
        setup = _users_setup(stated, job['setups'][index], name) or (_made_setup(design, name) if name else None)
        if setup is None:
            continue
        entry = filled.setdefault(setup.operationId, {'setup': setup, 'members': []})
        folders = (laid.get(index) or {}).get('folders') or []
        entry['members'].append((index, row, fusion_layout.pass_folders(job, index, folders)))
    made = []
    for entry in filled.values():
        setup = entry['setup']
        old = before.get(setup.operationId)
        ops = [op for op in _operations(setup) if old is None or op.operationId not in old]
        folders = fusion_layout.operation_folders([(row['passes'], f) for _, row, f in entry['members']])
        if any(folders):
            _into_folders(setup, ops, folders)
        if old is None:
            index = entry['members'][0][0]
            if index in laid:
                setup.name = laid[index]['name']
                for _, row, _ in entry['members']:
                    row['fusion_setup'] = setup.name
            made.append(setup)
        else:
            # A note (a Manual NC comment) has nothing to generate.
            made.extend(op for op in ops if op.strategy != 'manual')
    return made


def load_cam(
    cache: PartCache, plan_id: str, use_setups: bool = False, layout: Optional[Json] = None,
    leave_out: Optional[list] = None, left_out_setups: Optional[list] = None,
    stages: Optional[Callable[[str], None]] = None,
) -> Json:
    """Build the plan's setups, tools and operations around the planned body in the active
    document, and start Fusion generating them (without waiting). Raises ValueError, saying why,
    where the body isn't there unchanged.

    The importer makes a setup per plan setup, a 3+2 setup's tilted passes in a tool orientation
    of their tool frames. `layout` (`fusion_layout`) makes them the palette's folders one to one:
    each setup made named for the plan's setup, and a 3+2 setup's operations in a Fusion folder
    per frame, its own direction's in the setup.

    With `use_setups`, and the body machined in setups of the user's own, each of Toolpath's setups
    goes into the user's setup facing its way, in that setup's WCS as it stands, its stock and
    fixtures kept (the importer's `stated`), a 3+2 setup's frames in their folders there too; a
    setup facing no way of the user's is made beside them. What an earlier load put into the
    user's setups is taken out first, and the setups it made; the user's own operations stay.
    Otherwise the setups an earlier load made are replaced.

    `leave_out` are operations not to load, each `[setup, place]` (`cam_choice.actions_kept`).
    `left_out_setups` are ids of the user's setups Settings left unticked: nothing goes into them.

    `stages(name)` hears each stage of the load as it starts, for timings.log: reading the export,
    the importer's drawing of each pass's geometry and making of its operations (its own progress
    messages' first word), the folders and names, generation's start.
    """
    stage = stages or (lambda name: None)
    # The importer's progress is `Drawing <setup>, <pass>` then `Making <setup>, <pass>`.
    imported = lambda done, total, message: stage(message.split(' ', 1)[0])  # noqa: E731
    stage('Reading the export')
    zip_path = cache.path('plans', plan_id, 'cam-export.zip')
    if not os.path.exists(zip_path):
        raise ValueError('Calculate this plan\'s toolpaths first')
    described = cache.read_json(PartCache.SOURCE)
    found = source.find(described)
    body = found['body']
    if body is None:
        raise ValueError(f"Can't load onto {described['body']['name']}: {found['reason']}")
    design = _design()
    if fusion.is_part_design(design):
        # The importer adds helper occurrences, which a part-intent design refuses.
        design.designIntent = adsk.fusion.DesignIntentTypes.HybridDesignIntentType
    job = plan.Plan(zip_path)
    if leave_out:
        job.job['actions'] = cam_choice.actions_kept(job.job['actions'], leave_out)
    laid, notes = fusion_layout.setups_for(layout, job.job['setups'])
    document = adsk.core.Application.get().activeDocument.name
    # Ids as strings: Fusion's are numbers, the palette keeps them as it was given them.
    left_out = {str(each) for each in left_out_setups or []}
    from .fusion_context import plannable_setups
    kept = [s for s in plannable_setups(body) if str(s.operationId) not in left_out] if use_setups else []
    stated = []
    before = {}
    if kept:
        _clear_generated(design, kept)
        for setup in fusion.made_beside(body, kept):
            fusion.delete_setup(design, setup)
        for setup in kept:
            statement = fusion.setup_statement(setup, body)
            stated.append({
                'planned': statement['direction'], 'name': setup.name, 'wcs': statement['wcs'], 'setup': setup,
            })
            before[setup.operationId] = {op.operationId for op in _operations(setup)}
    # Generated once laid out: nothing is moved under a running operation.
    summary = fusion.populate(
        body, job, generate=False, wait=False, delete_made=not kept, stated=stated or None, progress=imported,
    )
    _drop_previews(design)
    stage('Folders and names')
    made = _lay_out(design, job.job, summary, laid, stated, before)
    if made:
        stage('Starting generation')
        fusion.cam_of(design).generateToolpath(fusion.collection(made))
    if kept:
        apart = fusion_layout.made_apart(summary, {setup.name for setup in kept})
        if apart:
            notes.append(apart)
        _mark_generated(kept, before, plan_id)
    return {'document': document, 'summary': summary, 'into': [setup.name for setup in kept], 'notes': notes}

