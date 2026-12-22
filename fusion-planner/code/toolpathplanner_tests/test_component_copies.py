"""A document holding the part's component more than once, one occurrence per setup (Op 1 on
Part:1, Op 2 on a flipped Part:2), as documents made for the legacy add-in often do. The setups
machine one part: each is stated to the Engine in the planned copy's coordinates, and loads onto
its own copy (Paul, 2026-12-11)."""

from __future__ import annotations

import math
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from toolpathplanner_lib.tp_import import placement
from toolpathplanner_tests.mock_adsk import MockCollection, MockPoint3D, MockVector3D, setup_adsk_modules

MM_PER_CM = 10


def flipped(x_cm):
    """Turned 180° about X (upside down), then moved `x_cm` along X."""
    return ((1, 0, 0, x_cm), (0, -1, 0, 0), (0, 0, -1, 0), (0, 0, 0, 1))


def close(a, b):
    assert all(math.isclose(x, y, abs_tol=1e-9) for x, y in zip(a, b)), (a, b)


def test_a_setup_on_a_flipped_copy_reads_on_the_part_as_machining_its_top():
    on_copy = {'origin': [100, 0, -20], 'x_axis': [1, 0, 0], 'z_axis': [0, 0, -1]}
    on_part = placement.move_frame(on_copy, placement.invert(placement.to_copy(placement.IDENTITY, flipped(10))))
    close(on_part['origin'], [0, 0, 20])
    close(on_part['x_axis'], [1, 0, 0])
    close(on_part['z_axis'], [0, 0, 1])


def test_a_point_on_the_part_moves_to_the_copy_wherever_the_part_itself_stands():
    # The part 50 mm along Y; the copy at the origin, turned 90° about Z.
    part = ((1, 0, 0, 0), (0, 1, 0, 5), (0, 0, 1, 0), (0, 0, 0, 1))
    copy = ((0, -1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))
    m = placement.to_copy(part, copy)
    close(placement.move_point(m, [10, 50, 0]), [0, 10, 0])
    close(placement.move_point(placement.invert(m), [0, 10, 0]), [10, 50, 0])
    assert placement.rows(placement.cells(m)) == m


# --- the importer, on stand-ins for Fusion's objects -----------------------------------------


class Occurrence(SimpleNamespace):
    pass


class Body(SimpleNamespace):
    pass



def occurrence(path, rows=placement.IDENTITY):
    return Occurrence(
        name=path.split('+')[-1], fullPathName=path,
        transform2=SimpleNamespace(asArray=lambda: placement.cells(rows)),
    )


# The design of the document the part's component is inserted from (an xref): what its bodies
# answer as their parentDesign, though the open document is the one machining them.
SOURCE_DESIGN = SimpleNamespace(name='fidget_piston_designV2')


def body_in(design, native, occ):
    return Body(
        entityToken=f'{native.entityToken}@{occ.fullPathName}', nativeObject=native, assemblyContext=occ,
        parentComponent=SimpleNamespace(parentDesign=SOURCE_DESIGN), isSolid=True, name=native.name,
    )


def setup(name, bodies, origin, z_axis):
    wcs = (MockPoint3D(*origin), MockVector3D(1, 0, 0), MockVector3D(0, 1, 0), MockVector3D(*z_axis))
    return SimpleNamespace(
        name=name, operationId=name, operationType='milling', isSuppressed=False, models=MockCollection(bodies),
        workCoordinateSystem=SimpleNamespace(getAsCoordinateSystem=lambda: wcs),
    )


@pytest.fixture
def doc(monkeypatch):
    """Blade:1 where the part stands, Blade:2 flipped 100 mm along X, both of a component inserted
    from another document; a plate body of another component; Op 1 on Blade:1, Op 2 on Blade:2,
    Plate on the plate. As Manufacture sees them, each setup's bodies come through "CAM
    Component:1"."""
    if 'adsk.core' not in sys.modules:
        setup_adsk_modules()
    # The importer needs adsk.cam, which another test file's mocks may leave out.
    sys.modules.setdefault('adsk.cam', Mock())
    from toolpathplanner_lib.tp_import import fusion

    monkeypatch.setattr(fusion, 'adsk', SimpleNamespace(
        core=SimpleNamespace(Point3D=MockPoint3D),
        fusion=SimpleNamespace(
            Design=SimpleNamespace(cast=lambda d: d),
            BRepBody=SimpleNamespace(cast=lambda o: o if isinstance(o, Body) else None),
            Occurrence=SimpleNamespace(cast=lambda o: o if isinstance(o, Occurrence) else None),
            BRepEntityTypes=SimpleNamespace(BRepFaceEntityType='face'),
        ),
        cam=SimpleNamespace(OperationTypes=SimpleNamespace(MillingOperation='milling')),
    ))
    one, two, plate_occ = occurrence('Blade:1'), occurrence('Blade:2', flipped(10)), occurrence('Plate:1')
    design = SimpleNamespace(rootComponent=SimpleNamespace(
        occurrences=MockCollection([one, two, plate_occ]), allOccurrences=MockCollection([one, two, plate_occ]),
    ))
    blade = SimpleNamespace(entityToken='blade', name='Blade')
    plate = SimpleNamespace(entityToken='plate', name='Plate')
    part = body_in(design, blade, one)
    cam = lambda o: occurrence(f'CAM Component:1+{o.fullPathName}')  # noqa: E731
    op1 = setup('Op 1', [body_in(design, blade, cam(one))], [0, 0, 20], [0, 0, 1])
    op2 = setup('Op 2', [body_in(design, blade, cam(two))], [100, 0, -20], [0, 0, -1])
    other = setup('Plate', [body_in(design, plate, cam(plate_occ))], [0, 0, 0], [0, 0, 1])
    # The open document's design: the only one with the user's setups.
    monkeypatch.setattr(fusion, 'app', SimpleNamespace(activeDocument=SimpleNamespace(
        products=SimpleNamespace(itemByProductType=lambda kind: design),
    )))
    monkeypatch.setattr(fusion, 'cam_of', lambda d: SimpleNamespace(setups=[op1, op2, other] if d is design else []))
    return SimpleNamespace(fusion=fusion, design=design, part=part, op1=op1, op2=op2, other=other)


def test_every_setup_on_a_copy_of_the_part_is_one_of_its_setups_and_no_other_component_s(doc):
    assert [s.name for s in doc.fusion.body_setups(doc.part)] == ['Op 1', 'Op 2']


def test_each_setup_is_stated_in_the_planned_copy_s_coordinates(doc):
    fusion = doc.fusion
    assert fusion.copy_of(doc.op1, doc.part) is None
    assert fusion.setup_statement(doc.op1, doc.part)['wcs'] == {
        'origin': [0, 0, 20], 'x_axis': [1, 0, 0], 'z_axis': [0, 0, 1],
    }
    flipped_op = fusion.setup_statement(doc.op2, doc.part)
    close(flipped_op['direction'], [0, 0, 1])
    close(flipped_op['wcs']['origin'], [0, 0, 20])
    # Without the part, as the document lists its setups, each reads where it stands.
    assert fusion.setup_statement(doc.op2)['direction'] == [0, 0, -1]


def test_a_setup_holding_the_planned_copy_and_another_machines_the_planned_one(doc):
    both = setup('Both', [*doc.op2.models, *doc.op1.models], [0, 0, 20], [0, 0, 1])
    assert doc.fusion.copy_of(both, doc.part) is None
    assert doc.fusion.copy_of(doc.op2, doc.part).assemblyContext.fullPathName == 'CAM Component:1+Blade:2'


def test_a_hole_on_the_copy_is_found_where_the_copy_stands_and_on_its_faces_only(doc):
    fusion = doc.fusion
    copy = fusion.copy_of(doc.op2, doc.part)
    asked = []
    on_part = SimpleNamespace(body=doc.part)
    on_copy = SimpleNamespace(body=body_in(doc.design, doc.part.nativeObject, occurrence('Blade:2')))
    doc.design.rootComponent.findBRepUsingPoint = lambda p, kind, tol, hidden: asked.append(p) or [on_part, on_copy]
    found = fusion.part_faces(copy, [0, 0, 20], moved=fusion.to_copy(doc.part, copy))
    assert found == [on_copy]
    close([asked[0].x * MM_PER_CM, asked[0].y * MM_PER_CM, asked[0].z * MM_PER_CM], [100, 0, -20])
    # The planned copy's own faces, unmoved.
    assert fusion.part_faces(doc.part, [0, 0, 20]) == [on_part]


def test_a_setup_s_body_is_listed_as_the_design_sees_it_not_through_manufacture(doc):
    """barrel_machiningV2 (2026-12-11): Settings looked Body1 up by the token Op 1's model gave it,
    seen through "CAM Component:1", and Fusion answered "That body is no longer in this document"."""
    native = doc.part.nativeObject
    native.createForAssemblyContext = lambda occ: ('Body1 through', occ.fullPathName)
    [seen_by_op2] = doc.op2.models
    assert doc.fusion.design_body(seen_by_op2, doc.design) == ('Body1 through', 'Blade:2')
    in_root = Body(entityToken='root-body', nativeObject=None, assemblyContext=None)
    assert doc.fusion.design_body(in_root, doc.design) is in_root


def test_a_body_through_an_occurrence_the_design_lacks_comes_back_as_it_came(doc):
    """One such body never breaks the setups list Settings shows: it is listed as Fusion gave it."""
    native = SimpleNamespace(entityToken='inner', name='Inner')
    lost = body_in(doc.design, native, occurrence('CAM Component:1+Blade:1+Inner:1'))
    assert doc.fusion.design_body(lost, doc.design) is lost


def test_a_part_inserted_from_another_document_loads_and_one_the_open_document_never_shows_is_refused(
    doc, monkeypatch,
):
    """vibe-kit's importer refuses any part whose component is another document's; the add-in
    loads onto Blade:1, inserted from fidget_piston_designV2, in the open document's design, which
    selects it through that occurrence. A body of the other document seen through no occurrence
    here stays refused."""
    monkeypatch.setattr(SOURCE_DESIGN, 'parentDocument', SimpleNamespace(
        creationId='piston-id', name='fidget_piston_designV2',
    ), raising=False)
    active = doc.fusion.app.activeDocument
    monkeypatch.setattr(active, 'creationId', 'barrel-id', raising=False)
    monkeypatch.setattr(active, 'name', 'barrel_machiningV2', raising=False)
    doc.fusion.check_in_active_design(doc.part)
    loose = Body(
        entityToken='t-body1', nativeObject=None, assemblyContext=None, name='Body1',
        parentComponent=SimpleNamespace(parentDesign=SOURCE_DESIGN),
    )
    with pytest.raises(ValueError, match="'Body1' is in the document 'fidget_piston_designV2', not in the active"):
        doc.fusion.check_in_active_design(loose)


def test_a_part_inserted_from_another_document_is_recorded_as_the_open_document_s(monkeypatch):
    """barrel_machiningV2 (2026-12-11): Body1 is in fidget_piston_designV2, inserted. The cache
    recorded that document, so the open one never held "the body as it was analyzed"."""
    if 'adsk.core' not in sys.modules:
        setup_adsk_modules()
    from toolpathplanner_lib.tp_import import source

    open_doc = SimpleNamespace(creationId='barrel-id', name='barrel_machiningV2')
    app = SimpleNamespace(activeDocument=open_doc)
    # The module swapped, not the shared mock's attribute, which other tests read.
    monkeypatch.setitem(sys.modules, 'adsk.core', SimpleNamespace(Application=SimpleNamespace(get=lambda: app)))
    monkeypatch.setattr(source, 'fingerprint', lambda body: {'faces': 89})
    body = SimpleNamespace(
        entityToken='t-body1', name='Body1',
        parentComponent=SimpleNamespace(parentDesign=SimpleNamespace(
            parentDocument=SimpleNamespace(creationId='piston-id', name='fidget_piston_designV2'),
        )),
    )
    assert source.describe(body) == {
        'document': {'id': 'barrel-id', 'name': 'barrel_machiningV2'},
        'body': {'token': 't-body1', 'name': 'Body1', 'fingerprint': {'faces': 89}},
    }
