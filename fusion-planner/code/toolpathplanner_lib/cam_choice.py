"""The operations the user left out of a load (Review's unticked operations), taken out of a CAM
export's job before the importer builds it.

The export holds the plan's actions setup by setup, each setup's in the plan's order, and each with
its own toolpath file, so an action is the plan's by its setup and its place in that setup. The
Engine still calculates every operation: leaving one out only keeps it out of Fusion.
"""

from typing import Iterable, Sequence

Json = dict


def actions_kept(actions: Sequence[Json], left_out: Iterable[Sequence[int]]) -> list:
    """`actions` without those `left_out` names, each `[setup, place]`: the setup's index in the
    export and the action's place among that setup's actions. Raises ValueError for a name no
    action has, so a list made of another plan never takes out the wrong operations."""
    wanted = {(int(setup), int(place)) for setup, place in left_out}
    kept = []
    seen = set()
    places: dict = {}
    for action in actions:
        setup = action['setup']
        place = places.get(setup, 0)
        places[setup] = place + 1
        if (setup, place) in wanted:
            seen.add((setup, place))
        else:
            kept.append(action)
    missing = sorted(wanted - seen)
    if missing:
        raise ValueError(f"This plan has no operation {', '.join(f'{s + 1}.{p + 1}' for s, p in missing)}: review it again")
    return kept
