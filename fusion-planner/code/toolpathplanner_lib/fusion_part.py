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
    return _body_row(design, as_design_sees(body, design)) if body else None


def as_design_sees(body: adsk.fusion.BRepBody, design: adsk.fusion.Design) -> adsk.fusion.BRepBody:
    """`body` as the design's root sees it: a body clicked in Manufacture comes through its own
    occurrence named for the document ("barrel_machiningV2:1"), and the design finds no body by
    that token ('That body is no longer in this document', 2026-12-11). As it came where the
    design holds no such occurrence."""
    try:
        return fusion.design_body(body, design)
    except ValueError:
        return body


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
        return as_design_sees(source.body_of(entities), _design()).entityToken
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


def kept_draft(token: str, root: str, environment: str) -> Optional[Json]:
    """The draft kept for the body, where it was opened before in its document; None for a body
    never opened there."""
    described = source.describe(body_by_token(token))
    key = part_cache.matching_key(
        root,
        described['body']['fingerprint'],
        environment,
        lambda a, b: source.change(a, b) is None,
        described['document']['id'],
    )
    return PartCache(root, key).read_json(PartCache.DRAFT) if key else None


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


def _clear_generated(design: Any, setups: list) -> int:
    """Take out of `setups` (the user's own) the operations an earlier Generate CAM put there, and
    their previews; the user's own operations stay. Answers how many went."""
    gone = 0
    for setup in setups:
        for op in _operations(setup):
            if op.attributes.itemByName(*GENERATED) is not None:
                if not op.deleteMe():
                    raise RuntimeError(f'Fusion did not delete {op.name} from {setup.name}')
                gone += 1
    prefixes = tuple(fusion.preview_prefix(setup) for setup in setups)
    root = design.rootComponent
    for i in reversed(range(root.customGraphicsGroups.count)):
        group = root.customGraphicsGroups.item(i)
        if group.id.startswith(prefixes):
            group.deleteMe()
    return gone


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


def _lay_out(design: Any, summary: list, setups: list, holds: list, names: dict) -> list:
    """Make the import's setups the palette's folders one to one: each held folder's tilts into
    Fusion folders of their names in its setup, and each made setup named for its folder. Answers
    the setups made, to generate. Before generation: nothing is moved under a running one."""
    milling = [i for i, s in enumerate(setups) if plan.is_milling(s)]
    # The summary: lathe setups' rows first, then one per milling setup in the export's order.
    rows = dict(zip(milling, summary[len(summary) - len(milling):]))
    made = []
    held = set()
    for hold in holds:
        members = [rows[i] for i in hold['setups']]
        setup = _made_setup(design, members[0]['fusion_setup'])
        if setup is None:
            continue
        held.update(hold['setups'])
        ops = [setup.operations.item(i) for i in range(setup.operations.count)]
        for (start, end), folder_name in zip(fusion_layout.member_slices([m['passes'] for m in members]),
                                             hold['folders']):
            if folder_name is None or start == end:
                continue
            folder = setup.folders.addFolder(folder_name)
            for op in ops[start:end]:
                op.moveInto(folder)
        setup.name = hold['name']
        made.append(setup)
    for i, row in rows.items():
        if i in held:
            continue
        setup = _made_setup(design, row['fusion_setup'])
        if setup is None:
            continue
        if i in names:
            setup.name = names[i]
        made.append(setup)
    return made


def load_cam(
    cache: PartCache, plan_id: str, use_setups: bool = False, layout: Optional[Json] = None,
    leave_out: Optional[list] = None, left_out_setups: Optional[list] = None,
    stages: Optional[Callable[[str], None]] = None,
) -> Json:
    """Build the plan's setups, tools and operations around the planned body in the active
    document, and start Fusion generating them (without waiting). Raises ValueError, saying why,
    where the body isn't there unchanged.

    `layout` (`fusion_layout`) makes the setups made the palette's folders one to one: a 3+1 or 3+2
    folder one Fusion setup holding its tilts (the importer's `holds`), each tilt's operations in a
    Fusion folder of its name, and each setup named for its folder.

    With `use_setups`, and the body machined in setups of the user's own, each of Toolpath's setups
    goes into the user's setup facing its way, in that setup's WCS as it stands, its stock and
    fixtures kept (the importer's `stated`); a setup facing no way of the user's is made beside
    them. What an earlier load put into the user's setups is taken out first, and the setups it
    made; the user's own operations stay. Otherwise the setups an earlier load made are replaced.
    The importer holds no tilts in the user's setups: there, a held folder loads a setup per tilt.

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
    setups = job.job['setups']
    holds, notes = fusion_layout.holds_for(layout, setups)
    document = adsk.core.Application.get().activeDocument.name
    # Ids as strings: Fusion's are numbers, the palette keeps them as it was given them.
    left_out = {str(each) for each in left_out_setups or []}
    from .fusion_context import one_model_body
    # A setup holding a vise or another body beside the part is never gone into (`ONE_BODY`).
    kept = [
        s for s in fusion.body_setups(body)
        if not fusion.is_made(s) and str(s.operationId) not in left_out and one_model_body(s)
    ] if use_setups else []
    if not kept:
        summary = fusion.populate(
            body, job, generate=False, wait=False, delete_made=True,
            holds=[{'setups': h['setups'], 'direction': h['direction']} for h in holds] or None,
            progress=imported,
        )
        _drop_previews(design)
        stage('Folders and names')
        made = _lay_out(design, summary, setups, holds, fusion_layout.setup_names(layout, setups))
        if made:
            stage('Starting generation')
            fusion.cam_of(design).generateToolpath(fusion.collection(made))
        return {'document': document, 'summary': summary, 'into': [], 'notes': notes}
    if holds:
        notes.append('3+2 folders load as a setup per tilt when going into your own setups')
    _clear_generated(design, kept)
    for setup in fusion.made_beside(body, kept):
        fusion.delete_setup(design, setup)
    stated = []
    before = {}
    for setup in kept:
        statement = fusion.setup_statement(setup, body)
        stated.append({'planned': statement['direction'], 'name': setup.name, 'wcs': statement['wcs'], 'setup': setup})
        before[setup.operationId] = {op.operationId for op in _operations(setup)}
    summary = fusion.populate(body, job, generate=True, wait=False, stated=stated, progress=imported)
    _drop_previews(design)
    apart = fusion_layout.made_apart(summary, {setup.name for setup in kept})
    if apart:
        notes.append(apart)
    for setup in kept:
        for op in _operations(setup):
            if op.operationId not in before[setup.operationId]:
                op.attributes.add(GENERATED[0], GENERATED[1], plan_id)
    return {'document': document, 'summary': summary, 'into': [setup.name for setup in kept], 'notes': notes}
