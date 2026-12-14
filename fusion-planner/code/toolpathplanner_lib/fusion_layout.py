"""How the palette's folders come into Fusion one to one, apart from Fusion: which of the export's
setups a 3+1 or 3+2 folder holds as one Fusion setup, which operations of that setup go into each
of its tilts' Fusion folders, and which name each made setup takes.

The palette sends a layout (`app/src/planner/holds.ts`): the folder each of the plan's first
setups is stated by (`setupNames`), and each held folder (`holds`: the plan setups it holds, their
directions, its own, its name, and a Fusion folder name per member, None for its own direction).
Toolpath keeps stated setups first and in order, which this checks by direction before trusting a
place: a folder whose setups aren't where the layout says is loaded as Toolpath's setups are.
"""

from __future__ import annotations

from typing import Any, Optional

from .tp_import import plan

Json = Any


def _direction(setup: Json) -> Optional[list]:
    wcs = setup.get('wcs') or {}
    return wcs.get('z_axis')


def _at(setups: list, index: Any, direction: Any) -> bool:
    """Whether the export's setup `index` is a milling setup facing `direction`."""
    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(setups):
        return False
    setup = setups[index]
    z = _direction(setup)
    return plan.is_milling(setup) and z is not None and direction is not None and plan.same_axis(z, direction)


def holds_for(layout: Optional[Json], setups: list) -> tuple[list, list]:
    """The layout's held folders the export bears out, each `{setups, direction, name, folders}`,
    and a note for each it doesn't: one of its setups missing, turned, or facing elsewhere."""
    holds, notes = [], []
    for hold in (layout or {}).get('holds') or []:
        members = hold.get('setups') or []
        directions = hold.get('directions') or []
        if len(members) < 2 or len(directions) != len(members) or not all(
            _at(setups, i, d) for i, d in zip(members, directions)
        ):
            notes.append(f"{hold.get('name', 'A 3+2 folder')} is loaded as a setup per direction: "
                         "Toolpath's plan doesn't have its setups where it stated them")
            continue
        holds.append({
            'setups': list(members),
            'direction': list(hold['direction']),
            'name': hold['name'],
            'folders': list(hold.get('folders') or [None] * len(members)),
        })
    return holds, notes


def setup_names(layout: Optional[Json], setups: list) -> dict:
    """The name each of the export's setups takes from the folder it was stated by, by index: only
    where it faces that folder's way (`directions` of the layout's holds aside, a stated setup's
    direction is checked against the plan by the setup's own)."""
    names = (layout or {}).get('setupNames') or []
    directions = (layout or {}).get('setupDirections') or []
    return {
        i: name for i, (name, d) in enumerate(zip(names, directions))
        if isinstance(name, str) and name and _at(setups, i, d)
    }


def is_heading(row: Json) -> bool:
    """Whether a summary row is a note the importer heads a setup with, before every pass."""
    return row.get('kind') is None


def member_slices(rows: list) -> list[tuple[int, int]]:
    """Where each held member's operations stand among its Fusion setup's, `(start, end)`, from its
    summary rows in order: the notes heading the members come first, every member's, then each
    member's passes' operations in turn, one per operation row (a note in the place of one Fusion
    would not make included)."""
    start = sum(len(row['operations']) for member in rows for row in member if is_heading(row))
    out = []
    for member in rows:
        count = sum(len(row['operations']) for row in member if not is_heading(row))
        out.append((start, start + count))
        start += count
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
