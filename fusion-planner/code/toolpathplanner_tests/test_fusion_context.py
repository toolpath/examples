"""The pure pieces of what Settings reads of Fusion: library names, machine ids, a body's material and setups."""

from __future__ import annotations

import sys
from unittest.mock import Mock

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

setup_adsk_modules()
# Listing the document's setups goes through the vendored importer, which needs adsk.cam.
sys.modules.setdefault('adsk.cam', Mock())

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


def _document(monkeypatch, setups, bodies_of):
    """`document_setups` over `setups`, each machining `bodies_of[setup.name]`, every WCS +Z in the
    document and, read on a part, +Z unless the setup says `on_part`."""
    import adsk.cam

    from toolpathplanner_lib import fusion_context
    from toolpathplanner_lib.tp_import import fusion

    monkeypatch.setattr(fusion_context, '_listed_setups', lambda design: setups)
    monkeypatch.setattr(fusion_context, '_model_bodies', lambda setup: bodies_of[setup.name])
    monkeypatch.setattr(fusion, 'design_body', lambda body, design: body)
    monkeypatch.setattr(
        fusion, 'setup_statement',
        lambda setup, part=None: {
            'id': setup.operationId, 'name': setup.name, 'wcs': None,
            'direction': getattr(setup, 'on_part', [0, 0, 1]) if part is not None else [0, 0, 1],
        },
    )
    return fusion_context, adsk.cam.OperationTypes


def _setup(name, op_id, kind=None, suppressed=False, **more):
    import adsk.cam
    from types import SimpleNamespace

    kind = adsk.cam.OperationTypes.MillingOperation if kind is None else kind
    return SimpleNamespace(name=name, operationId=op_id, operationType=kind, isSuppressed=suppressed, **more)


def _body(token, name, native=None):
    from types import SimpleNamespace

    return SimpleNamespace(entityToken=token, name=name, nativeObject=native, assemblyContext=None)


def test_each_setup_is_listed_with_the_part_it_machines_copies_of_one_body_as_one_part(monkeypatch):
    """barrel_machiningV2: Op1 and Op2 machine copies of Body1, Soft Jaws the jaw. Op3 holds a vise
    beside Body1: which is the part can't be told, so it can't be sent (Paul, 2026-12-11)."""
    native = _body('t-body1', 'Body1')
    one, two = _body('t-body1@1', 'Body1', native), _body('t-body1@2', 'Body1', native)
    jaw, vise = _body('t-jaw', 'SoftJaw'), _body('t-vise', 'Vise')
    op1, op2 = _setup('Op1', 1), _setup('Op2', 2, on_part=[0, 0, -1])
    jaws, op3 = _setup('Soft Jaws', 3), _setup('Op3', 4)
    fusion_context, _ = _document(
        monkeypatch, [op1, op2, jaws, op3],
        {'Op1': [one], 'Op2': [two], 'Soft Jaws': [jaw], 'Op3': [vise, one, one]},
    )
    rows = fusion_context.document_setups(object())
    assert [(row['name'], row['part'] and row['part']['token'], row['reason']) for row in rows] == [
        ('Op1', 't-body1@1', None), ('Op2', 't-body1@2', None),
        ('Soft Jaws', 't-jaw', None), ('Op3', None, 'Setups can only contain one model body'),
    ]
    # Op2's flipped copy reads on the part as machining its bottom; its WCS in the document is +Z.
    assert rows[1]['direction'] == [0, 0, -1]
    # A body reached twice (as itself and through its occurrence) is one body.
    assert rows[3]['bodies'] == [
        {'token': 't-vise', 'name': 'Vise', 'component': 't-vise', 'componentName': None},
        {'token': 't-body1@1', 'name': 'Body1', 'component': 't-body1', 'componentName': None},
    ]
    assert fusion_context.document_setups(None) == []


def test_a_setup_toolpath_can_t_plan_into_is_listed_with_why(monkeypatch):
    import adsk.cam

    blade = _body('t-blade', 'Blade')
    turned = _setup('Lathe', 1, kind=adsk.cam.OperationTypes.TurningOperation)
    asleep = _setup('Old', 2, suppressed=True)
    empty = _setup('Empty', 3)
    fusion_context, _ = _document(
        monkeypatch, [turned, asleep, empty], {'Lathe': [blade], 'Old': [blade], 'Empty': []},
    )
    assert [(row['name'], row['reason']) for row in fusion_context.document_setups(object())] == [
        ('Lathe', 'A turning setup: Toolpath plans milling'),
        ('Old', 'Suppressed in Fusion'),
        ('Empty', 'Machines no body: give it a model in Fusion'),
    ]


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


def test_each_copy_of_a_body_is_listed_with_the_component_body_every_copy_shares():
    """Op 1 on Blade:1, Op 2 on Blade:2: Settings finds the part as the body both machine by it."""
    from types import SimpleNamespace

    from toolpathplanner_lib import fusion_context
    native = SimpleNamespace(entityToken='t-blade', name='Blade')
    one = SimpleNamespace(entityToken='t-blade@Blade:1', name='Blade', nativeObject=native)
    two = SimpleNamespace(entityToken='t-blade@Blade:2', name='Blade', nativeObject=native)
    assert fusion_context.unique_bodies([one, two]) == [
        {'token': 't-blade@Blade:1', 'name': 'Blade', 'component': 't-blade', 'componentName': None},
        {'token': 't-blade@Blade:2', 'name': 'Blade', 'component': 't-blade', 'componentName': None},
    ]


def test_a_body_is_named_with_its_component_to_tell_two_parts_bodies_of_one_name_apart():
    """barrel_machiningV2 (2026-12-11): the piston's body and the soft jaw's are both "Body1"."""
    from types import SimpleNamespace

    from toolpathplanner_lib import fusion_context
    jaw = SimpleNamespace(
        entityToken='t-jaw', name='Body1', nativeObject=None,
        parentComponent=SimpleNamespace(name='HWR+SoftJaw'),
    )
    assert fusion_context.unique_bodies([jaw])[0]['componentName'] == 'HWR+SoftJaw'


def test_a_setup_holding_a_vise_beside_the_part_is_never_planned_into(monkeypatch):
    """Its folder isn't seeded in Plan, and a load doesn't go into it (`one_model_body`)."""
    from toolpathplanner_lib import fusion_context
    from toolpathplanner_lib.tp_import import fusion

    part, vise = _body('t-body1', 'Body1'), _body('t-vise', 'Vise')
    op1, op3 = _setup('Op1', 1), _setup('Op3', 3)
    models = {'Op1': [part, part], 'Op3': [vise, part]}
    monkeypatch.setattr(fusion, 'body_setups', lambda body: [op1, op3])
    monkeypatch.setattr(fusion, 'is_made', lambda setup: False)
    monkeypatch.setattr(fusion, 'setup_statement', lambda setup, body=None: setup.name)
    monkeypatch.setattr(fusion_context, '_model_bodies', lambda setup: models[setup.name])
    monkeypatch.setattr(fusion, 'design_body', lambda body, design: body)
    monkeypatch.setattr(fusion, 'part_design', lambda part: 'design')
    assert fusion_context.setup_statements(part) == ['Op1']
    assert [fusion_context.one_model_body(s, 'design') for s in (op1, op3)] == [True, False]
