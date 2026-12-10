"""Fusion's own copies of the Cloud and Hub tool libraries, on disk: read to list them in
milliseconds, off the main thread, where Fusion's library API walks folder by folder on the main
thread (2 s a folder, 91 s for a Cloud of 169 libraries).

The layouts are Autodesk's and undocumented (seen on macOS, Fusion 2026-12): each reader checks
the shape it expects and raises `CacheUnreadable` on anything else, so the caller falls back to
Fusion. No `adsk` here: what only Fusion knows (the user, the active hub and its projects) is
asked for on the main thread and passed in as `ids` (`fusion_context.library_cache_ids`).

- Cloud: `<base>/<userId>/W.login/M2/<regionId>-<project>/CAMTools/<folders…>/<name>.json`, one
  file per library, in the folder of the active hub's project that holds its CAM assets. A
  library `Shop/Mills.json` is Fusion's `cloud://Shop/Mills`.
- Hub: `<base>/<userId>/NsHubLibrariesCache/adsk.libraries.manufacturing.tools/<regionId>-<hub>.json`,
  one file for the hub (`<hub>` from its id, `business:<hub>`): `{libraries: [{folders, items, …}]}`.
  Its folders form a tree under a root folder; each below it says whether it is a library or a
  folder (`components.toolLibraryMetaData.nodeType`). A library `Mills` in folder `Shop` is
  Fusion's `hub://<hub name>/Shop/Mills.hub`, named `Mills.hub`, in `Hub / <hub name> / Shop`. The
  hub's name isn't in the file: it is Fusion's (`ids['hubName']`).
"""

from __future__ import annotations

import base64
import json
import os
import threading
from typing import Any, Optional

Json = Any


class CacheUnreadable(Exception):
    """Fusion's copy isn't there, or isn't in the shape it was seen in: ask Fusion instead."""


def autodesk_folder() -> str:
    """Where Autodesk keeps its apps' data for this user: `%APPDATA%\\Autodesk`, or `~/Library/
    Application Support/Autodesk` on macOS."""
    if os.name == 'nt':
        base = os.environ.get('APPDATA', os.path.expanduser('~'))
    else:
        base = os.path.join(os.path.expanduser('~'), 'Library', 'Application Support')
    return os.path.join(base, 'Autodesk')


def fusion_data_folder() -> str:
    """Where Fusion keeps each signed-in user's data (`<userId>/…`)."""
    return os.path.join(autodesk_folder(), 'Autodesk Fusion 360')


def decoded_id(fusion_id: str) -> str:
    """A Fusion data id read: `a.YnVzaW5lc3M6Z21haWwxMDI4MTcz` → `business:gmail1028173`; a
    project's `business:gmail1028173#D20200715315819106`. Raises `CacheUnreadable` for another kind."""
    if not isinstance(fusion_id, str) or not fusion_id.startswith('a.'):
        raise CacheUnreadable(f'not a Fusion data id: {fusion_id!r}')
    body = fusion_id[2:]
    try:
        return base64.urlsafe_b64decode(body + '=' * (-len(body) % 4)).decode('utf-8')
    except (ValueError, UnicodeDecodeError) as e:
        raise CacheUnreadable(f'not a Fusion data id: {fusion_id!r}') from e


def cloud_tools_folder(base: str, ids: Json) -> str:
    """The active hub's Cloud tool libraries on disk: the `CAMTools` folder of the hub's project
    (`<regionId>-<project number>`, the part of its id after `#`) that Fusion keeps one for. Its
    CAM assets live in one project ("Assets"): where two have a folder, that one is taken."""
    m2 = os.path.join(base, ids['userId'], 'W.login', 'M2')
    found: list[tuple[str, str]] = []
    for project in ids.get('projects') or []:
        number = decoded_id(project['id']).rpartition('#')[2]
        tools = os.path.join(m2, f"{ids['region']}-{number}", 'CAMTools')
        if number and os.path.isdir(tools):
            found.append((project.get('name') or '', tools))
    if not found:
        raise CacheUnreadable('no Cloud tool-library folder for the active hub')
    if len(found) > 1:
        named = [tools for name, tools in found if name == 'Assets']
        if len(named) != 1:
            raise CacheUnreadable('more than one Cloud tool-library folder for the active hub')
        return named[0]
    return found[0][1]


def cloud_cache_index(folder: str) -> Json:
    """The Cloud libraries under `folder` (`cloud_tools_folder`) as Fusion lists them: a file
    `Shop/Mills.json` is `{url: 'cloud://Shop/Mills', name: 'Mills', path: 'Cloud / Shop'}`.
    None at all is taken for a copy Fusion hasn't made yet, not an empty Cloud."""
    from .fusion_context import disk_library_index

    listed = disk_library_index(folder, 'cloud://', 'Cloud')
    if not listed['libraries']:
        raise CacheUnreadable('no Cloud tool libraries on disk')
    return listed


def hub_cache_file(base: str, ids: Json) -> str:
    """The active hub's tool libraries on disk: one file, named by its region and hub."""
    kind, _, hub = decoded_id(ids['hubId']).partition(':')
    path = os.path.join(base, ids['userId'], 'NsHubLibrariesCache', 'adsk.libraries.manufacturing.tools',
                        f"{ids['region']}-{hub}.json")
    if not (kind and hub) or not os.path.isfile(path):
        raise CacheUnreadable('no Hub tool-library file for the active hub')
    return path


def hub_libraries(cache: Json, hub_name: str) -> list[Json]:
    """The libraries in a Hub cache file's contents, as Fusion's walk lists them: its folders' tree
    walked breadth first from the root, a folder's libraries then its folders, each by name, a
    folder or library no longer active left out with all below it."""
    libraries = cache['libraries']
    if not isinstance(libraries, list) or not libraries:
        raise CacheUnreadable('no libraries in the Hub file')
    out: list[Json] = []
    for library in libraries:
        nodes: dict[str, Json] = {}
        for folder in library['folders']:
            attributes = {each['name']: each['value'] for each in folder['attributes']}
            components = folder['components']
            nodes[attributes['externalId']] = {
                'parent': attributes['parentCategoryExternalId'],
                'name': components['info']['name'],
                'kind': (components.get('toolLibraryMetaData') or {}).get('nodeType'),
                'active': attributes.get('lifeCycle', 'active') == 'active',
            }
        roots = [key for key, node in nodes.items() if node['parent'] not in nodes]
        if len(roots) != 1 or nodes[roots[0]]['kind'] is not None or not nodes[roots[0]]['active']:
            raise CacheUnreadable('the Hub file has no one root folder')
        below: dict[str, list[Json]] = {}
        for key, node in nodes.items():
            if key != roots[0]:
                if node['kind'] not in ('library', 'folder') or not isinstance(node['name'], str):
                    raise CacheUnreadable(f"a Hub folder neither library nor folder: {node['kind']!r}")
                below.setdefault(node['parent'], []).append({**node, 'key': key})
        queue: list[tuple[str, list[str]]] = [(roots[0], [hub_name])]
        while queue:
            key, folders = queue.pop(0)
            here = sorted((each for each in below.get(key, []) if each['active']), key=lambda each: each['name'])
            out += [{
                'url': 'hub://' + '/'.join([*folders, f"{each['name']}.hub"]),
                'name': f"{each['name']}.hub",
                'path': ' / '.join(['Hub', *folders]),
            } for each in here if each['kind'] == 'library']
            queue += [(each['key'], [*folders, each['name']]) for each in here if each['kind'] == 'folder']
    return out


# The Hub file last read, `(key, libraries)` by its path, size and time and the hub's name: 10 MB,
# so read again only when Fusion has written it.
_hub_read: Optional[tuple[tuple, list[Json]]] = None
# Several reads can run at once, each on its own thread.
_hub_lock = threading.Lock()


def hub_cache_index(path: str, hub_name: str) -> Json:
    """The Hub libraries in the file at `path` (`hub_cache_file`), as `library_index` answers."""
    if not isinstance(hub_name, str) or not hub_name:
        raise CacheUnreadable('Fusion named no hub')
    seen = os.stat(path)
    key = (path, seen.st_size, seen.st_mtime_ns, hub_name)
    global _hub_read
    with _hub_lock:
        last = _hub_read
    if last is not None and last[0] == key:
        listed = last[1]
    else:
        with open(path, encoding='utf-8') as f:
            listed = hub_libraries(json.load(f), hub_name)
        with _hub_lock:
            _hub_read = (key, listed)
    return {'libraries': [dict(each) for each in listed], 'failed': 0}


def cached_index(place: str, ids: Optional[Json], base: Optional[str] = None) -> Json:
    """A place's libraries (`Cloud`, `Hub`) from Fusion's copy on disk, as `library_index`
    answers; `CacheUnreadable` where there is none to read, or it isn't as expected."""
    if not ids:
        raise CacheUnreadable('Fusion named no signed-in user or active hub')
    base = base or fusion_data_folder()
    try:
        if place == 'Cloud':
            return cloud_cache_index(cloud_tools_folder(base, ids))
        if place == 'Hub':
            return hub_cache_index(hub_cache_file(base, ids), ids['hubName'])
    except CacheUnreadable:
        raise
    except Exception as e:  # noqa: BLE001 - an undocumented layout: anything off means ask Fusion
        raise CacheUnreadable(f'{type(e).__name__}: {e}') from e
    raise CacheUnreadable(f'{place} libraries are not read from disk')
