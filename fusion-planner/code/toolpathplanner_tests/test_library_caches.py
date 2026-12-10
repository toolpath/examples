"""Hub and Cloud tool libraries listed from Fusion's own copies on disk, in folders laid out as
seen on macOS (2026-12), and Fusion asked instead whenever a copy isn't as expected."""

from __future__ import annotations

import base64
import json
import os

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

setup_adsk_modules()

from toolpathplanner_lib.fusion_context import cached_library_index  # noqa: E402
from toolpathplanner_lib.library_caches import (  # noqa: E402
    CacheUnreadable,
    cached_index,
    decoded_id,
)


def fusion_id(text: str) -> str:
    """A Fusion data id as the API answers it: `a.` and the text in unpadded URL-safe base64."""
    return 'a.' + base64.urlsafe_b64encode(text.encode()).decode().rstrip('=')


def cloud_ids(*projects: tuple[str, str]) -> dict:
    return {
        'userId': 'USER1', 'hubId': fusion_id('business:shop1'), 'hubName': 'Shop - Main', 'region': 'us',
        'projects': [{'id': fusion_id(f'business:shop1#{number}'), 'name': name} for name, number in projects],
    }


def cloud_folder(base, project: str):
    folder = base / 'USER1' / 'W.login' / 'M2' / f'us-{project}' / 'CAMTools'
    folder.mkdir(parents=True)
    return folder


def test_a_fusion_data_id_is_read_and_anything_else_refused():
    assert decoded_id('a.YnVzaW5lc3M6Z21haWwxMDI4MTcz') == 'business:gmail1028173'
    try:
        decoded_id('urn:adsk.wipprod:fs.folder:co.x')
    except CacheUnreadable:
        pass
    else:
        raise AssertionError('a URN is not a Fusion data id')


def test_cloud_libraries_are_named_from_the_active_hubs_files_as_fusion_names_them(tmp_path):
    tools = cloud_folder(tmp_path, 'D20200715315819106')
    (tools / '!SYNC TEST').mkdir()
    (tools / '!SYNC TEST' / 'lib1.json').write_text('{}')
    (tools / 'Aluminum.json').write_text('{}')
    # Another hub's Cloud, beside it: not the active hub's.
    (cloud_folder(tmp_path, 'D20230119599676931') / 'Theirs.json').write_text('{}')
    ids = cloud_ids(('Assets', 'D20200715315819106'), ('Jan', '20231011684540206'))
    assert cached_index('Cloud', ids, str(tmp_path)) == {
        'libraries': [
            {'url': 'cloud://Aluminum', 'name': 'Aluminum', 'path': 'Cloud'},
            # As Fusion's walk named it: `cloud://` and the path, no third slash.
            {'url': 'cloud://!SYNC TEST/lib1', 'name': 'lib1', 'path': 'Cloud / !SYNC TEST'},
        ],
        'failed': 0,
    }


def test_of_two_projects_with_a_cloud_folder_the_assets_one_is_read(tmp_path):
    (cloud_folder(tmp_path, 'D1') / 'Parts.json').write_text('{}')
    (cloud_folder(tmp_path, 'D2') / 'Mills.json').write_text('{}')
    listed = cached_index('Cloud', cloud_ids(('Standard Components', 'D1'), ('Assets', 'D2')), str(tmp_path))
    assert [each['url'] for each in listed['libraries']] == ['cloud://Mills']


def test_cloud_comes_from_the_cache_whole_and_says_so(tmp_path):
    (cloud_folder(tmp_path / 'fusion', 'D1') / 'Mills.json').write_text('{}')
    listed = cached_library_index('Cloud', cloud_ids(('Assets', 'D1')), str(tmp_path / 'kept'),
                                  str(tmp_path / 'fusion'), now=50.0)
    assert listed == {'libraries': [{'url': 'cloud://Mills', 'name': 'Mills', 'path': 'Cloud'}],
                      'failed': 0, 'listedAt': 50.0, 'source': 'cache'}


def test_without_a_readable_cloud_copy_the_list_last_made_through_fusion_is_answered(tmp_path):
    kept = tmp_path / 'kept'
    kept.mkdir()
    walked = {'libraries': [{'url': 'cloud://Walked', 'name': 'Walked', 'path': 'Cloud'}], 'failed': 0, 'listedAt': 9.0}
    (kept / 'index-Cloud.json').write_text(json.dumps(walked))
    fusion = tmp_path / 'fusion'
    cloud_folder(fusion, 'D1')  # made, but holding no library yet
    cases = {
        'no user or hub from Fusion': None,
        'no folder for any project': cloud_ids(('Assets', 'D9')),
        'an empty folder': cloud_ids(('Assets', 'D1')),
        'a project id of another kind': {**cloud_ids(), 'projects': [{'id': 'b.project', 'name': 'Assets'}]},
        'a project missing its id': {**cloud_ids(), 'projects': [{'name': 'Assets'}]},
    }
    for case, ids in cases.items():
        listed = cached_library_index('Cloud', ids, str(kept), str(fusion))
        assert (listed['libraries'], listed['source']) == (walked['libraries'], 'fusion'), case
        assert listed['cacheProblem'], case


def test_never_listed_and_no_cloud_copy_is_no_list_yet(tmp_path):
    listed = cached_library_index('Cloud', None, str(tmp_path / 'kept'), str(tmp_path))
    assert (listed['libraries'], listed['listedAt'], listed['source']) == ([], None, 'fusion')


ROOT_PARENT = '00000000-0000-0000-0000-000000000000'


def hub_folder(key: str, parent: str, name: str, kind: str | None, life: str = 'active') -> dict:
    """A folder of a Hub cache file, in the shape seen (localized names and ids left out)."""
    folder = {
        'attributes': [
            {'category': 'system', 'name': 'etag', 'type': 'String', 'value': 'x'},
            {'category': 'application', 'name': 'externalId', 'type': 'String', 'value': key},
            {'category': 'application', 'name': 'parentCategoryExternalId', 'type': 'String', 'value': parent},
            {'category': 'application', 'name': 'lifeCycle', 'type': 'String', 'value': life},
        ],
        'categories': [],
        'components': {'info': {'name': name}, 'libraryData': {'$typeid': 'autodesk.alp:component.folderLibraryData-2.0.0'}},
        'type': 'autodesk.alp:entity.folder-2.0.0',
    }
    if kind:
        folder['components']['toolLibraryMetaData'] = {'nodeType': kind}
    return folder


# The tree seen on this Mac: an empty library (LI-CNC TOOLS) is still a library, and a folder
# (Tim's 1) holds a library of its own.
HUB_FOLDERS = [
    hub_folder('root', ROOT_PARENT, 'TopLevelFolder', None),
    hub_folder('tims', 'root', "Tim's 1", 'folder'),
    hub_folder('harvey', 'root', 'Harvey Keyseats Uncoated', 'library'),
    hub_folder('licnc', 'root', 'LI-CNC TOOLS', 'library'),
    hub_folder('harvey2', 'tims', 'Harvey Keyseats Uncoated (2)', 'library'),
    hub_folder('gone', 'root', 'Deleted folder', 'folder', life='deleted'),
    hub_folder('in-gone', 'gone', 'In a deleted folder', 'library'),
]


def hub_file(base, folders, name: str = 'us-shop1.json'):
    folder = base / 'USER1' / 'NsHubLibrariesCache' / 'adsk.libraries.manufacturing.tools'
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_text(json.dumps({'libraries': [{'metadata': {}, 'sync': {}, 'items': [], 'folders': folders}]}))
    return path


def hub_ids() -> dict:
    return {'userId': 'USER1', 'hubId': fusion_id('business:shop1'), 'hubName': 'Toolpath - Main', 'region': 'us'}


def test_hub_libraries_are_named_from_the_hub_file_as_fusion_names_them(tmp_path):
    hub_file(tmp_path, HUB_FOLDERS)
    # Another hub's file, beside it.
    hub_file(tmp_path, [hub_folder('r', ROOT_PARENT, 'TopLevelFolder', None),
                        hub_folder('o', 'r', 'Theirs', 'library')], name='us-other.json')
    # As Fusion's walk (index-Hub.json) named them: the hub's name the first folder, `.hub` on each.
    assert cached_index('Hub', hub_ids(), str(tmp_path)) == {
        'libraries': [
            {'url': 'hub://Toolpath - Main/Harvey Keyseats Uncoated.hub', 'name': 'Harvey Keyseats Uncoated.hub',
             'path': 'Hub / Toolpath - Main'},
            {'url': 'hub://Toolpath - Main/LI-CNC TOOLS.hub', 'name': 'LI-CNC TOOLS.hub', 'path': 'Hub / Toolpath - Main'},
            {'url': "hub://Toolpath - Main/Tim's 1/Harvey Keyseats Uncoated (2).hub",
             'name': 'Harvey Keyseats Uncoated (2).hub', 'path': "Hub / Toolpath - Main / Tim's 1"},
        ],
        'failed': 0,
    }


def test_the_hub_file_is_read_again_once_fusion_has_written_it(tmp_path):
    path = hub_file(tmp_path, HUB_FOLDERS[:3])
    assert len(cached_index('Hub', hub_ids(), str(tmp_path))['libraries']) == 1
    written = os.stat(path).st_mtime_ns
    hub_file(tmp_path, HUB_FOLDERS[:4])
    os.utime(path, ns=(written, written + 1_000_000_000))
    assert len(cached_index('Hub', hub_ids(), str(tmp_path))['libraries']) == 2


def test_hub_comes_from_the_cache_and_a_hub_file_not_as_seen_falls_back_to_fusion(tmp_path):
    fusion, kept = tmp_path / 'fusion', tmp_path / 'kept'
    path = hub_file(fusion, HUB_FOLDERS)
    assert cached_library_index('Hub', hub_ids(), str(kept), str(fusion), now=7.0)['source'] == 'cache'

    without_kind = [HUB_FOLDERS[0], {**HUB_FOLDERS[1], 'components': {'info': {'name': "Tim's 1"}}}]
    cases = {
        'no hub file for the active hub': (None, {**hub_ids(), 'hubId': fusion_id('business:elsewhere')}),
        'not JSON': ('{"libraries": [', hub_ids()),
        'no libraries': ('{"libraries": []}', hub_ids()),
        'another top level': ('[]', hub_ids()),
        'a folder missing its attributes': (json.dumps({'libraries': [{'folders': [{'components': {}}]}]}), hub_ids()),
        'no root folder': ([hub_folder('a', 'b', 'A', 'library'), hub_folder('b', 'a', 'B', 'folder')], hub_ids()),
        'a folder that says neither library nor folder': (without_kind, hub_ids()),
        'no hub name from Fusion': (HUB_FOLDERS, {**hub_ids(), 'hubName': None}),
    }
    for case, (contents, ids) in cases.items():
        if isinstance(contents, list):
            hub_file(fusion, contents)
        elif contents is not None:
            path.write_text(contents)
        listed = cached_library_index('Hub', ids, str(kept), str(fusion))
        assert (listed['libraries'], listed['source']) == ([], 'fusion'), case
        assert listed['cacheProblem'], case
