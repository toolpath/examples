"""The pure pieces of what Settings reads of Fusion: library names, machine ids, a body's material and setups."""

from __future__ import annotations

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

setup_adsk_modules()

from toolpathplanner_lib.fusion_context import library_name, unique_ids  # noqa: E402


def test_a_library_is_named_by_the_last_part_of_its_url():
    assert library_name('cloud://Aluminum') == 'Aluminum'
    assert library_name('toollibraryroot://Local/KMT/Drills') == 'Drills'
    assert library_name('systemlibraryroot://Samples/Cutting Tools (Inch)') == 'Cutting Tools (Inch)'


def test_two_machines_of_one_name_get_ids_apart():
    assert unique_ids(['Local/Autodesk Generic 3-axis', 'Local/Hurco BX40Ui', 'Local/Autodesk Generic 3-axis']) == [
        'Local/Autodesk Generic 3-axis', 'Local/Hurco BX40Ui', 'Local/Autodesk Generic 3-axis#2',
    ]


def test_a_body_not_analyzed_yet_answers_its_material_and_the_setups_holding_it(monkeypatch):
    from types import SimpleNamespace

    from toolpathplanner_lib import fusion_context

    top = {'id': 's1', 'name': 'Top', 'direction': [0, 0, 1], 'wcs': None}
    monkeypatch.setattr(fusion_context, 'setup_statements', lambda body: [top] if body.name == 'Blade' else [])
    blade = SimpleNamespace(name='Blade', material=SimpleNamespace(name='Aluminum 6061'))
    assert fusion_context.body_context(blade) == {'material': 'Aluminum 6061', 'setups': [top]}
    # A body with no material, or one Fusion can't read, is planned on without one.
    assert fusion_context.body_context(SimpleNamespace(name='Bare', material=None)) == {'material': None, 'setups': []}

    class Unreadable:
        name = 'Odd'

        @property
        def material(self):
            raise RuntimeError('2 : InternalValidationError')

    assert fusion_context.body_context(Unreadable()) == {'material': None, 'setups': []}


def test_a_location_is_listed_in_one_walk_names_and_folder_paths_only():
    from toolpathplanner_lib.fusion_context import walk_libraries

    tree = {
        'cloud://': {'libraries': [{'url': 'cloud://Drills', 'name': 'Drills'}], 'folders': [{'url': 'cloud://Shop', 'name': 'Shop'}, {'url': 'cloud://Gone', 'name': 'Gone'}]},
        'cloud://Shop': {'libraries': [{'url': 'cloud://Shop/Mills', 'name': 'Mills'}], 'folders': [{'url': 'cloud://Shop/Old', 'name': 'Old'}]},
        'cloud://Shop/Old': {'libraries': [{'url': 'cloud://Shop/Old/Taps', 'name': 'Taps'}], 'folders': []},
    }

    def read(url):
        if url not in tree:
            raise RuntimeError('3 : cloud folder unavailable')
        return tree[url]

    assert walk_libraries('cloud://', 'Cloud', read) == {
        'libraries': [
            {'url': 'cloud://Drills', 'name': 'Drills', 'path': 'Cloud'},
            {'url': 'cloud://Shop/Mills', 'name': 'Mills', 'path': 'Cloud / Shop'},
            {'url': 'cloud://Shop/Old/Taps', 'name': 'Taps', 'path': 'Cloud / Shop / Old'},
        ],
        # The folder that couldn't be read loses its own libraries, not the rest.
        'failed': 1,
    }


def test_the_documents_setups_are_listed_with_the_bodies_they_machine_each_once(monkeypatch):
    from types import SimpleNamespace

    from toolpathplanner_lib import fusion_context
    blade = SimpleNamespace(entityToken='t-blade', name='Blade')
    vise = SimpleNamespace(entityToken='t-vise', name='Vise')
    top = SimpleNamespace(name='Top', operationId=11)
    side = SimpleNamespace(name='Side', operationId=12)
    monkeypatch.setattr(fusion_context, '_user_setups', lambda design: [top, side])
    # A body reached twice (as itself and through its occurrence) is one body.
    monkeypatch.setattr(fusion_context, '_model_bodies', lambda setup: [blade, vise, blade] if setup is top else [blade])
    monkeypatch.setattr(
        fusion_context, '_statement',
        lambda setup: {'id': setup.operationId, 'name': setup.name, 'direction': [0, 0, 1], 'wcs': None},
    )
    assert fusion_context.document_setups(object()) == [
        {'id': 11, 'name': 'Top', 'direction': [0, 0, 1],
         'bodies': [{'token': 't-blade', 'name': 'Blade'}, {'token': 't-vise', 'name': 'Vise'}]},
        {'id': 12, 'name': 'Side', 'direction': [0, 0, 1], 'bodies': [{'token': 't-blade', 'name': 'Blade'}]},
    ]
    assert fusion_context.document_setups(None) == []


def test_local_libraries_are_named_from_their_files_as_fusion_names_them(tmp_path):
    from toolpathplanner_lib.fusion_context import disk_library_index

    (tmp_path / 'Samplers' / 'Samplers V2').mkdir(parents=True)
    (tmp_path / 'Samplers' / 'Samplers V2' / 'Ferrous CORE.json').write_text('{}')
    (tmp_path / 'All Tools.json').write_text('{}')
    (tmp_path / 'notes.txt').write_text('')
    (tmp_path / '.DS_Store').write_text('')
    (tmp_path / '.hidden').mkdir()
    (tmp_path / '.hidden' / 'Old.json').write_text('{}')
    assert disk_library_index(str(tmp_path), 'toollibraryroot://Local', 'Local') == {
        'libraries': [
            {'url': 'toollibraryroot://Local/All Tools', 'name': 'All Tools', 'path': 'Local'},
            # The URL a crib already holds for it (`toollibraryroot://Local/Samplers/Samplers V2/Ferrous CORE`).
            {'url': 'toollibraryroot://Local/Samplers/Samplers V2/Ferrous CORE', 'name': 'Ferrous CORE',
             'path': 'Local / Samplers / Samplers V2'},
        ],
        'failed': 0,
    }


def test_hub_and_cloud_are_listed_through_fusion_only_when_asked_then_kept(tmp_path):
    from toolpathplanner_lib.fusion_context import kept_library_index

    calls = []

    def read(place):
        calls.append(place)
        return {'libraries': [{'url': f'cloud://{len(calls)}', 'name': 'Mills', 'path': place}], 'failed': 0}

    # Never listed: no walk of every folder until one is asked for.
    assert kept_library_index('Cloud', str(tmp_path), False, read) == {'libraries': [], 'failed': 0, 'listedAt': None}
    assert calls == []
    first = kept_library_index('Cloud', str(tmp_path), True, read, now=100.0)
    assert first['listedAt'] == 100.0 and calls == ['Cloud']
    # Answered from what was kept: Fusion isn't asked again.
    assert kept_library_index('Cloud', str(tmp_path), False, read, now=200.0) == first
    assert calls == ['Cloud']
    refreshed = kept_library_index('Cloud', str(tmp_path), True, read, now=300.0)
    assert (refreshed['libraries'][0]['url'], refreshed['listedAt'], calls) == ('cloud://2', 300.0, ['Cloud', 'Cloud'])
    # Local is read from its files every time: nothing kept.
    kept_library_index('Local', str(tmp_path), False, read, now=400.0)
    kept_library_index('Local', str(tmp_path), False, read, now=500.0)
    assert calls[-2:] == ['Local', 'Local']
    assert not (tmp_path / 'index-Local.json').exists()
