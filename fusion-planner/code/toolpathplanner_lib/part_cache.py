"""Where one planned body's Toolpath files live on disk.

A body is keyed by its geometry fingerprint (from `tp_import.source.describe`) and the
Engine environment, so the same unchanged body opened again reuses its upload and analysis,
and an edited body gets a fresh one. Fusion measures a body a hair differently from one read to
the next, so an unchanged body finds its folder by a tolerant match (`matching_key`), not by the
exact key alone. Everything bulky (report, mesh, plans, CAM export) is
written here and served to the palette by `file_server`, never pushed through the bridge.

No `adsk` imports.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from typing import Any, Callable, Optional

Json = Any


def default_root() -> str:
    home = os.path.expanduser('~')
    if os.name == 'nt':
        base = os.environ.get('APPDATA') or os.path.join(home, 'AppData', 'Roaming')
    else:
        base = os.path.join(home, 'Library', 'Application Support')
    return os.path.join(base, 'ToolpathPlanner', 'parts')


def part_key(fingerprint: Json, environment: str, document: Optional[str] = None) -> str:
    """Stable folder name for a body's geometry in one Fusion document on one Engine environment.
    A folder made before documents were part of the name (`document` None) is still found
    (`matching_key`)."""
    named = {'fingerprint': fingerprint, 'env': environment}
    if document is not None:
        named['document'] = document
    blob = json.dumps(named, sort_keys=True)
    return hashlib.sha256(blob.encode('utf-8')).hexdigest()[:16]


def matching_key(
    root: str, fingerprint: Json, environment: str, same: Callable[[Json, Json], bool], document: str,
) -> Optional[str]:
    """The folder already kept for this body of this document on this environment, though Fusion
    measures it a hair differently each time it is read (`same`, the importer's tolerant
    comparison, decides): None for none. The same body in another document is another part (a
    copy saved as a new design starts new, Paul 2026-12-08); every version of one document shares
    its creation id (`document`), so a new version keeps its plans. Where several match, the first
    analyzed, which holds the part's plans and draft; a folder's environment is the one its name
    was made with (`part_key`)."""
    if not os.path.isdir(root):
        return None
    found = []
    for key in sorted(os.listdir(root)):
        if not _SAFE.match(key):
            continue
        cache = PartCache(root, key)
        try:
            source = cache.read_json(PartCache.SOURCE) or {}
        except (OSError, ValueError):
            continue
        recorded = source.get('body', {}).get('fingerprint')
        if recorded is None or source.get('document', {}).get('id') != document:
            continue
        named = key in (part_key(recorded, environment, document), part_key(recorded, environment))
        if not named or not same(recorded, fingerprint):
            continue
        report = cache.path(PartCache.REPORT)
        found.append((os.path.getmtime(report) if os.path.exists(report) else float('inf'), key))
    return min(found)[1] if found else None


_SAFE = re.compile(r'^(?!\.+$)[A-Za-z0-9_.-]+$')  # no '.', '..'


class PartCache:
    """One body's folder. File names are fixed here so every caller agrees on them."""

    STEP = 'part.step'
    SOURCE = 'source.json'      # tp_import.source.describe(body): how to find the body again
    ENGINE = 'engine.json'      # {partId, jobId, preparationId}
    REPORT = 'report.json'      # the Engine's part analysis
    MESH = 'mesh.glb'           # a cache's from before meshes were kept per preparation (`mesh`)
    SHEETS = 'sheets.json'      # each feature's datasheet, by tag: hole sizes, depths, threads
    DRAFT = 'draft.json'        # the palette's plan draft, kept between sessions

    def __init__(self, root: str, key: str) -> None:
        if not _SAFE.match(key):
            raise ValueError(f'bad part key: {key!r}')
        self.root = root
        self.key = key
        self.dir = os.path.join(root, key)

    def path(self, *names: str) -> str:
        for name in names:
            if not _SAFE.match(name):
                raise ValueError(f'bad file name: {name!r}')
        return os.path.join(self.dir, *names)

    def plan_dir(self, plan_id: str) -> str:
        return self.path('plans', plan_id)

    def ensure(self) -> None:
        os.makedirs(self.dir, exist_ok=True)

    def read_json(self, *names: str) -> Optional[Json]:
        p = self.path(*names)
        if not os.path.exists(p):
            return None
        with open(p, 'r', encoding='utf-8') as f:
            return json.load(f)

    def write_json(self, value: Json, *names: str) -> str:
        p = self.path(*names)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        tmp = p + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(value, f)
        os.replace(tmp, p)
        return p

    def has(self, *names: str) -> bool:
        return os.path.exists(self.path(*names))

    @staticmethod
    def mesh_named(preparation_id: Optional[str]) -> str:
        """The GLB mesh's file for an analysis numbering its regions as `preparation_id` does."""
        name = f'mesh-{preparation_id}.glb' if preparation_id else PartCache.MESH
        return name if _SAFE.match(name) else PartCache.MESH

    def mesh(self) -> str:
        """The part's GLB mesh file: one per region numbering (`preparationId`, in `engine.json`),
        as the palette's viewer keeps a mesh by its path, so a part analyzed into a new preparation
        is drawn anew. `MESH` where the cache has none of that name, as one from before has."""
        name = self.mesh_named((self.read_json(self.ENGINE) or {}).get('preparationId'))
        return name if self.has(name) else self.MESH

    def plan_ids(self) -> list[str]:
        """The part's plans with a plan read, oldest first, by when each was made: its request is
        written once, as it is made. Not by its folder's time, which moves whenever a file is written
        into it — toolpaths calculated for an older plan would make it the latest."""
        d = os.path.join(self.dir, 'plans')
        if not os.path.isdir(d):
            return []

        def made(plan_id: str) -> float:
            request = os.path.join(d, plan_id, 'request.json')
            return os.path.getmtime(request if os.path.exists(request) else os.path.join(d, plan_id))

        ids = [p for p in os.listdir(d) if _SAFE.match(p) and os.path.exists(os.path.join(d, p, 'plan.json'))]
        return sorted(ids, key=made)

    def url_path(self, *names: str) -> str:
        """The path under the file server's root for one of this part's files."""
        self.path(*names)  # validates
        return '/'.join([self.key, *names])
