"""How the palette's folders come into Fusion one to one, apart from Fusion: the name each of the
plan's setups takes, and which of a 3+2 setup's operations go into each of its frames' Fusion
folders.

Toolpath plans a 3+2 setup as one setup (Engine API 1.53: its machine sent with `maxTiltDeg`), each
pass's tool pointing from one of its frames: the export's tool frame for the pass
(`plan.action_frame`), which the importer tool-orients the pass's operations in. The palette sends a
layout (`app/src/planner/holds.ts` `fusionLayoutOf`): each of the plan's setups planned from one of
the draft's, by its place in the export (`setup`), its direction, its name, and a 3+2 setup's
frames but its own direction's (`folders`: each a name and a direction), named as Review lists
them. A pass goes into the folder of the frame its tool points from; one from the setup's own
direction, or a direction no frame faces, stays in the setup. A setup is laid out only where the
export's setup at that place faces the way the layout says.
"""

from __future__ import annotations

from typing import Any, Optional

from .tp_import import plan

Json = Any


def _direction(setup: Json) -> Optional[list]:
    wcs = setup.get('wcs') or {}
    return wcs.get('z_axis')


def _axis(value: Any) -> bool:
    return isinstance(value, list) and len(value) == 3 and all(
        isinstance(c, (int, float)) and not isinstance(c, bool) for c in value
    )


def _at(setups: list, index: Any, direction: Any) -> bool:
    """Whether the export's setup `index` is a milling setup facing `direction`."""
    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(setups):
        return False
    setup = setups[index]
    z = _direction(setup)
    return plan.is_milling(setup) and z is not None and _axis(direction) and plan.same_axis(z, direction)


def setups_for(layout: Optional[Json], setups: list) -> tuple[dict, list]:
    """The layout's setups the export bears out, by their place in the export, each `{name,
    folders}`; and a note for each 3+2 setup it doesn't, whose frames then load in no folders."""
    laid, notes = {}, []
    for each in (layout or {}).get('setups') or []:
        name = each.get('name')
        folders = [
            {'name': f['name'], 'direction': list(f['direction'])}
            for f in each.get('folders') or []
            if isinstance(f, dict) and isinstance(f.get('name'), str) and f['name'] and _axis(f.get('direction'))
        ]
        if not isinstance(name, str) or not name or not _at(setups, each.get('setup'), each.get('direction')):
            if folders:
                notes.append(f"{name or 'A 3+2 setup'} is loaded with its frames' operations in no folders: "
                             "Toolpath's plan doesn't have it where it was stated")
            continue
        laid[each['setup']] = {'name': name, 'folders': folders}
    return laid, notes


def folder_of(direction: list, folders: list) -> Optional[str]:
    """The folder a pass whose tool points from `direction` goes in: the frame's facing that way,
    or None for one no folder faces (the setup's own direction)."""
    return next((f['name'] for f in folders if plan.same_axis(f['direction'], direction)), None)


def pass_folders(job: Json, index: int, folders: list) -> list:
    """The folder each pass of the export's setup `index` goes in, in the order the importer makes
    them: by the direction its tool points from (`plan.action_frame`)."""
    return [
        folder_of(plan.action_frame(job, action)['z_axis'], folders)
        for action in job['actions']
        if action['setup'] == index
    ]


def is_heading(row: Json) -> bool:
    """Whether a summary row is a note the importer heads a setup with, before every pass."""
    return row.get('kind') is None


def operation_folders(members: list) -> list:
    """The folder each operation an import made in one Fusion setup goes in, in the order it made
    them, from the export setups it filled there (`members`, each its summary rows and its passes'
    folders, in the export's order): the notes heading them come first, every member's, in no
    folder; then each member's passes' operations in turn, one per operation row (a note in the
    place of one Fusion would not make included), each in its pass's folder."""
    out = [None for rows, _ in members for row in rows if is_heading(row) for _ in row['operations']]
    for rows, folders in members:
        passes = [row for row in rows if not is_heading(row)]
        for row, folder in zip(passes, folders):
            out += [folder] * len(row['operations'])
    return out


def made_apart(summary: list, mine: set) -> Optional[str]:
    """A note naming the Fusion setups a load into the user's own setups `mine` (by name) made
    beside them, because none of the user's machines from those directions; None where every
    setup went into one of theirs."""
    apart = []
    for row in summary:
        name = row.get('fusion_setup')
        if name and name not in mine and name not in apart:
            apart.append(name)
    if not apart:
        return None
    return (f"Made {', '.join(apart)} beside your setups: none of yours machines from "
            f"{'its direction' if len(apart) == 1 else 'their directions'}")
