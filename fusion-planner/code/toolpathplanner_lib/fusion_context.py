"""What the Settings step reads of Fusion: the planned body's material and CAM setups, the
user's machines and tool libraries.

Runs on the main thread (it reads `adsk`). Fusion's modules are imported where they are used, so
the pure pieces — names, ids, the folder walk — load and are tested without Fusion.
"""

from __future__ import annotations

import hashlib
import json
import os
from typing import Any, Iterable, Optional

from . import library_caches
from .part_cache import PartCache

Json = Any

# Where machines are listed from: the user's own and their cloud's. Fusion's 986 samples are left
# out of the list; a machine there is chosen by copying it into the local library.
MACHINE_LOCATIONS = (('Local', 'LocalLibraryLocation'), ('Cloud', 'CloudLibraryLocation'))

# Where tool libraries are listed from. Each location's top level is listed at once; a folder is
# opened when the user opens it, as a cloud folder Fusion hasn't fetched yet takes seconds.
LIBRARY_LOCATIONS = (
    ('Local', 'LocalLibraryLocation'),
    ('Cloud', 'CloudLibraryLocation'),
    ('Hub', 'HubLibraryLocation'),
    ('Fusion', 'Fusion360LibraryLocation'),
)


def library_name(url: str) -> str:
    """A tool library's name, from its URL: its last part (`cloud://Aluminum` → `Aluminum`)."""
    tail = url.split('://', 1)[-1].rstrip('/')
    return tail.rsplit('/', 1)[-1] or url


def unique_ids(ids: Iterable[str]) -> list[str]:
    """`ids` made unique in order: a second of one is `id#2`, as two library machines may share
    a description."""
    seen: dict[str, int] = {}
    out = []
    for each in ids:
        seen[each] = seen.get(each, 0) + 1
        out.append(each if seen[each] == 1 else f'{each}#{seen[each]}')
    return out


def _urls(vector: Any) -> list[str]:
    # API-11: URL lists are URLVectors — len() and indexing.
    return [vector[i].toString() for i in range(len(vector))]


def spindle_rpm(machine: Any) -> Optional[float]:
    """A machine's top spindle speed: the first spindle in its kinematics; None for none."""
    def walk(parts: Any) -> Optional[float]:
        for i in range(parts.count):
            part = parts.item(i)
            spindle = getattr(part, 'spindle', None)
            if spindle is not None and spindle.maxSpeed > 0:
                return float(spindle.maxSpeed)
            found = walk(part.children)
            if found is not None:
                return found
        return None
    try:
        return walk(machine.kinematics.parts)
    except Exception:  # noqa: BLE001 - a machine with no kinematics has no spindle to read
        return None


def machines() -> list[Json]:
    """The user's machines, local then cloud: `{id, name, location, maxRpm}`."""
    import adsk.cam
    import adsk.core

    library = adsk.cam.CAMManager.get().libraryManager.machineLibrary
    rows = []
    for label, location in MACHINE_LOCATIONS:
        try:
            found = library.childMachines(library.urlByLocation(getattr(adsk.cam.LibraryLocations, location)))
        except Exception:  # noqa: BLE001 - a location the user has none in
            continue
        for i in range(len(found)):
            machine = found[i]
            name = ' '.join(part for part in (machine.vendor.strip(), machine.model.strip()) if part)
            rows.append({'id': f'{label}/{name}', 'name': name, 'location': label, 'maxRpm': spindle_rpm(machine)})
    for row, unique in zip(rows, unique_ids(row['id'] for row in rows)):
        row['id'] = unique
    return rows


def library_folder(url: str) -> Json:
    """A tool-library folder's contents: `{libraries, folders}`, each `{url, name}`."""
    import adsk.cam
    import adsk.core

    libraries = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    at = adsk.core.URL.create(url)
    named = lambda urls: [{'url': each, 'name': library_name(each)} for each in urls]  # noqa: E731
    return {
        'libraries': named(_urls(libraries.childAssetURLs(at))),
        'folders': named(_urls(libraries.childFolderURLs(at))),
    }


def walk_libraries(root: str, label: str, read: Any) -> Json:
    """Every library under `root`, folders walked breadth first with `read(url)` (`library_folder`),
    names only: `{libraries: [{url, name, path}], failed}`, `path` the folders it is in
    (`Cloud / Shop`). A folder that can't be read is counted, not fatal."""
    libraries: list[Json] = []
    failed = 0
    queue = [(root, label)]
    while queue:
        url, path = queue.pop(0)
        try:
            folder = read(url)
        except Exception:  # noqa: BLE001 - one unreadable cloud folder loses its libraries only
            failed += 1
            continue
        libraries += [{**each, 'path': path} for each in folder['libraries']]
        queue += [(sub['url'], f"{path} / {sub['name']}") for sub in folder['folders']]
    return {'libraries': libraries, 'failed': failed}


def local_library_folder() -> str:
    """Where Fusion keeps the Local tool libraries on disk, one JSON file per library."""
    return os.path.join(library_caches.autodesk_folder(), 'CAM360', 'libraries', 'Local')


def disk_library_index(folder: str, root: str, label: str) -> Json:
    """The libraries under `folder` by their files' names, as `walk_libraries` answers: a library
    `Shop/Mills.json` is `{url: root + '/Shop/Mills', name: 'Mills', path: 'Local / Shop'}` (under
    a bare scheme, `cloud://Shop/Mills`).

    Fusion's own listing (`childAssetURLs`) opens and parses every library to list them, all
    their tools and presets, on the main thread: minutes for a large Local folder, with every other
    request the palette makes waiting behind it. Names from the files take milliseconds."""
    prefix = root if root.endswith('://') else root.rstrip('/') + '/'
    libraries: list[Json] = []
    for here, folders, files in os.walk(folder):
        folders[:] = sorted(each for each in folders if not each.startswith('.'))
        relative = os.path.relpath(here, folder)
        parts = [] if relative == '.' else relative.split(os.sep)
        for name in sorted(files):
            stem, extension = os.path.splitext(name)
            if extension.lower() != '.json' or name.startswith('.'):
                continue
            libraries.append({
                'url': prefix + '/'.join([*parts, stem]),
                'name': stem,
                'path': ' / '.join([label, *parts]),
            })
    return {'libraries': libraries, 'failed': 0}


def library_index(place: str) -> Json:
    """Every tool library in one location (`Local`, `Hub`, `Cloud`), by name, in one call: the
    palette lists and searches these; a library's tools are read only when a plan is made, and only
    for the libraries in the crib. Local is read from its files (`disk_library_index`)."""
    import adsk.cam

    location = dict(LIBRARY_LOCATIONS).get(place)
    if location is None:
        raise ValueError(f'No tool-library location named {place}')
    if place == 'Local' and os.path.isdir(local_library_folder()):
        return disk_library_index(local_library_folder(), 'toollibraryroot://Local', place)
    libraries = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    try:
        root = libraries.urlByLocation(getattr(adsk.cam.LibraryLocations, location)).toString()
    except Exception:  # noqa: BLE001 - a location the user has none in
        return {'libraries': [], 'failed': 0}
    return walk_libraries(root, place, library_folder)


def kept_library_index(place: str, folder: str, refresh: bool, read: Any = None,
                       now: Optional[float] = None) -> Json:
    """A location's libraries as `library_index` answers, with `listedAt` (epoch seconds) for
    when they were listed. Local is read from its files each time: that is instant. Hub and Cloud
    are read from Fusion's copy where it can be (`cached_library_index`); through Fusion they are
    a walk of every folder that takes minutes on the main thread: so they are listed only on
    `refresh`, and kept in `folder` (`index-<place>.json`); until then there is no list
    (`listedAt` None), and the palette opens them a folder at a time (`library_folder`)."""
    import time

    read = read or library_index
    when = time.time() if now is None else now
    if place == 'Local':
        return {**read(place), 'listedAt': when}
    path = os.path.join(folder, f'index-{place}.json')
    if not refresh:
        try:
            with open(path, encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            # Never listed, or kept unreadably: no list until one is asked for.
            return {'libraries': [], 'failed': 0, 'listedAt': None}
    listed = {**read(place), 'listedAt': when}
    os.makedirs(folder, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(listed, f)
    return listed


# The active hub's projects, by hub id: asked of Fusion once a session (a second the first time).
_hub_projects: dict[str, list[Json]] = {}


def library_cache_ids(place: str) -> Optional[Json]:
    """What only Fusion knows of where its copy of a place's libraries is (main thread): the
    signed-in user, the active hub (id, name, region) and, for Cloud, the hub's projects. None
    where Fusion names no user or hub (signed out, offline)."""
    import adsk.core

    try:
        app = adsk.core.Application.get()
        hub = app.data.activeHub
        ids = {'userId': app.userId, 'hubId': hub.id, 'hubName': hub.name, 'region': hub.regionId}
        if place == 'Cloud':
            if hub.id not in _hub_projects:
                projects = hub.dataProjects
                _hub_projects[hub.id] = [
                    {'id': projects.item(i).id, 'name': projects.item(i).name} for i in range(projects.count)]
            ids['projects'] = _hub_projects[hub.id]
    except Exception:  # noqa: BLE001 - no user or hub to read: the libraries are asked of Fusion
        return None
    return ids if ids['userId'] and ids['hubId'] else None


def cached_library_index(place: str, ids: Optional[Json], folder: str, base: Optional[str] = None,
                         now: Optional[float] = None) -> Json:
    """Hub or Cloud libraries for Settings, read off the main thread (no `adsk`): from Fusion's own
    copy on disk (`library_caches`), every library at once, `source: 'cache'`. Where that can't be
    read, as last listed through Fusion (`kept_library_index`), `source: 'fusion'`, with
    `cacheProblem` saying why, and the palette opens folders through Fusion as before."""
    import time

    try:
        listed = library_caches.cached_index(place, ids, base)
    except library_caches.CacheUnreadable as e:
        return {**kept_library_index(place, folder, False), 'source': 'fusion', 'cacheProblem': str(e)}
    return {**listed, 'listedAt': time.time() if now is None else now, 'source': 'cache'}


def tool_libraries() -> list[Json]:
    """Each library location's top level: `{location, url, libraries, folders}`; none where the
    user has no such location."""
    import adsk.cam

    libraries = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    rows = []
    for label, location in LIBRARY_LOCATIONS:
        try:
            root = libraries.urlByLocation(getattr(adsk.cam.LibraryLocations, location)).toString()
            rows.append({'location': label, 'url': root, **library_folder(root)})
        except Exception:  # noqa: BLE001 - a location the user has none in
            continue
    return rows


def library_json(url: str) -> str:
    """A tool library as Fusion writes it, the JSON Toolpath takes."""
    import adsk.cam
    import adsk.core

    libraries = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    library = libraries.toolLibraryAtURL(adsk.core.URL.create(url))
    if library is None:
        raise ValueError(f'Fusion has no tool library at {url}')
    return library.toJson()


def body_of(cache: PartCache) -> Optional[Any]:
    """The planned body in the open document, or None where it isn't there unchanged."""
    from .tp_import import fusion, source

    described = cache.read_json(PartCache.SOURCE)
    return source.find(described)['body'] if described else None


def setup_statements(body: Any) -> list[Json]:
    """The user's own milling setups holding `body`, or another copy of it, as a calculation states
    them: `{id, name, direction, wcs}` (`fusion.setup_statement`) in `body`'s coordinates, in browser
    order. Setups an import made are not the user's: Generate CAM replaces them."""
    from .tp_import import fusion

    return [fusion.setup_statement(setup, body) for setup in plannable_setups(body)]


def plannable_setups(body: Any) -> list[Any]:
    """The user's own milling setups Toolpath may plan `body` into, in browser order: those
    holding it or another copy of it (`fusion.body_setups`: milling, not suppressed), but those an
    import made and those holding more than the part (`ONE_BODY`)."""
    from .tp_import import fusion

    design = fusion.part_design(body)
    return [
        setup for setup in fusion.body_setups(body)
        if not fusion.is_made(setup) and one_model_body(setup, design)
    ]


# A setup whose model holds a vise or another part beside the part (Paul, 2026-12-11): which body
# is the part can't be told, and the Engine takes no fixture bodies, so it is never planned into.
ONE_BODY = 'Setups can only contain one model body'


def _distinct(bodies: Iterable[Any]) -> list[Any]:
    """`bodies` each once, by token: a body reached as itself and through its occurrence is one."""
    seen: dict[str, Any] = {}
    for body in bodies:
        seen.setdefault(body.entityToken, body)
    return list(seen.values())


def one_model_body(setup: Any, design: Any) -> bool:
    """Whether `setup`'s model holds one solid body: the only setups Toolpath plans into."""
    return len(_setup_parts(setup, design)) == 1


def _setup_parts(setup: Any, design: Any) -> list[Any]:
    """The solid bodies `setup`'s model holds, each once, as the design sees them (`design_body`):
    Settings looks a part up by its token (`body_context`), and a body reached as itself and
    through its occurrence is one."""
    from .tp_import import fusion

    return _distinct(fusion.design_body(body, design) for body in _model_bodies(setup))


def _listed_setups(design: Any) -> list[Any]:
    """Every setup of the user's own in the design, in browser order: those Toolpath can't plan
    into too (suppressed, not milling), which Settings lists with why (`setup_reason`). Setups an
    import made are not the user's."""
    from .tp_import import fusion

    cam = fusion.cam_of(design)
    if cam is None:
        return []
    return [setup for setup in fusion.items(cam.setups) if not fusion.is_made(setup)]


# What Settings says of a setup that isn't milling, by its operation type's name in adsk.cam.
OTHER_KINDS = {
    'TurningOperation': 'A turning setup',
    'JetOperation': 'A cutting (jet) setup',
    'AdditiveOperation': 'An additive setup',
}


def setup_reason(setup: Any, bodies: list[Any]) -> str | None:
    """Why Toolpath can't plan into `setup`, which machines `bodies` (each once), or None where it
    can."""
    import adsk.cam

    if setup.operationType != adsk.cam.OperationTypes.MillingOperation:
        kinds = adsk.cam.OperationTypes
        kind = next((name for name in OTHER_KINDS if getattr(kinds, name, None) == setup.operationType), None)
        return f"{OTHER_KINDS.get(kind, 'Not a milling setup')}: Toolpath plans milling"
    if setup.isSuppressed:
        return 'Suppressed in Fusion'
    if not bodies:
        return 'Machines no body: give it a model in Fusion'
    if len(bodies) > 1:
        return ONE_BODY
    return None


def _model_bodies(setup: Any) -> list[Any]:
    """The solid bodies a setup's model holds: a body, or the bodies under an occurrence."""
    from .tp_import import fusion

    return [body for body in fusion.setup_bodies(setup) if body.isSolid]


def unique_bodies(bodies: Iterable[Any]) -> list[Json]:
    """Bodies as Settings names them, `{token, name, component, componentName}`, each once (by
    token), in order: `component` is the body's token in its component, which every copy of it
    shares, and `componentName` that component's name."""
    from .tp_import import fusion

    return [
        {
            'token': body.entityToken, 'name': body.name, 'component': fusion.component_key(body),
            # Told apart by it where two parts' bodies share a name ("Body1" and "Body1").
            'componentName': _component_name(body),
        }
        for body in _distinct(bodies)
    ]


def document_setups(design: Any) -> list[Json]:
    """Every setup of the user's own in the open design, for Settings to list by the part each
    machines: `{id, name, direction, bodies, part, reason}`. `bodies` are those its model holds, as
    the design sees them (`unique_bodies`); `part` its one body, the part (None where it holds none
    or several: `ONE_BODY`); `direction` its WCS Z, on the part where Toolpath can plan into it, as
    the first setup machining any copy of the part holds it; and `reason` why Toolpath can't plan
    into it, or None (`setup_reason`)."""
    if design is None:
        return []
    from .tp_import import fusion

    # Where each part is first machined: its other setups' directions are read on that copy.
    first_copy: dict[str, Any] = {}
    rows = []
    for setup in _listed_setups(design):
        # As the design sees them: Settings looks the part up by its token (`body_context`).
        bodies = _setup_parts(setup, design)
        reason = setup_reason(setup, bodies)
        rows_of_bodies = unique_bodies(bodies)
        # Where Toolpath can plan into it, `bodies` is the part alone.
        reference = first_copy.setdefault(fusion.component_key(bodies[0]), bodies[0]) if reason is None else None
        statement = fusion.setup_statement(setup, reference)
        rows.append({
            'id': statement['id'], 'name': statement['name'], 'direction': statement['direction'],
            'bodies': rows_of_bodies,
            'part': rows_of_bodies[0] if len(bodies) == 1 else None,
            'reason': reason,
        })
    return rows


def _component_name(body: Any) -> Optional[str]:
    """The name of the component `body` is in; None where it can't be read."""
    try:
        return body.parentComponent.name
    except Exception:  # noqa: BLE001
        return None


def material_name(body: Any) -> Optional[str]:
    """A body's Fusion material's name; None for none, or one Fusion can't read."""
    try:
        return body.material.name if body.material else None
    except Exception:  # noqa: BLE001
        return None


def body_context(body: Any) -> Json:
    """What Settings shows for a body before it is analyzed: its Fusion material and the user's
    setups holding it."""
    return {'material': material_name(body), 'setups': setup_statements(body)}


def part_context(cache: PartCache) -> Json:
    """What Settings shows for the analyzed part but its tool libraries (`tool_libraries`, which can
    take seconds while Fusion refreshes its cloud listing): its body's Fusion material and setups
    (none where the body isn't in the open document). Not the machines: Settings has no machine
    choice yet, and reading the machine library held every call (Load in Fusion asks first)."""
    body = body_of(cache)
    found = body_context(body) if body is not None else {'material': None, 'setups': []}
    return {'bodyFound': body is not None, **found}


def write_library(url: str, folder: str) -> str:
    """Write the library at `url` into `folder` as JSON for upload; answers its path."""
    os.makedirs(folder, exist_ok=True)
    text = library_json(url)
    json.loads(text)  # Fusion's own, but an upload of something else would cost a plan
    path = os.path.join(folder, hashlib.sha1(url.encode('utf-8')).hexdigest()[:16] + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    return path
