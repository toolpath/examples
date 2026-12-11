"""Picking the part or stock body in the Fusion view: the body clicked comes back as the palette's
body row, and Esc (Fusion raises when a selection is aborted) is no pick rather than a failure."""

from __future__ import annotations

import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

adsk, core, adsk_fusion = setup_adsk_modules()
# The vendored importer, which fusion_part imports, needs adsk.cam: no call here reaches it.
adsk.cam = sys.modules['adsk.cam'] = Mock()

from toolpathplanner_lib import fusion_part  # noqa: E402


@pytest.fixture
def design(monkeypatch):
    root = SimpleNamespace(name='Bladev2')
    d = SimpleNamespace(rootComponent=root)
    monkeypatch.setattr(fusion_part, '_design', lambda: d)
    monkeypatch.setattr(adsk_fusion.BRepBody, 'cast', staticmethod(lambda e: e), raising=False)
    return d


def ui():
    return core.Application.get.return_value.userInterface


def test_the_body_clicked_comes_back_as_its_row(design):
    body = SimpleNamespace(
        entityToken='tok-1', name='Body1', assemblyContext=None, nativeObject=None, isVisible=True,
    )
    ui().selectEntity = Mock(return_value=SimpleNamespace(entity=body))
    assert fusion_part.pick_body('Select the part body') == {
        'token': 'tok-1', 'name': 'Body1', 'path': 'Bladev2', 'visible': True,
    }
    ui().selectEntity.assert_called_once_with('Select the part body', 'SolidBodies')


class Items(list):
    @property
    def count(self):
        return len(self)

    def item(self, i):
        return self[i]


def test_a_body_clicked_in_manufacture_comes_back_as_the_design_sees_it(design):
    """barrel_machiningV2 (2026-12-11): Body1, of the inserted fidget_piston_designV2:1, clicked in
    Manufacture comes through its "barrel_machiningV2:1"; Settings then answered "That body is no
    longer in this document" for its token."""
    inserted = SimpleNamespace(name='fidget_piston_designV2:1', fullPathName='fidget_piston_designV2:1')
    design.rootComponent.occurrences = Items([inserted])
    design.rootComponent.allOccurrences = Items([inserted])
    in_design = SimpleNamespace(
        entityToken='tok-design', name='Body1', assemblyContext=inserted, nativeObject=None, isVisible=True,
    )
    native = SimpleNamespace(
        entityToken='tok-native', name='Body1', createForAssemblyContext=lambda occ: in_design,
    )
    through_manufacture = SimpleNamespace(
        entityToken='tok-cam', name='Body1', nativeObject=native, isVisible=True,
        assemblyContext=SimpleNamespace(fullPathName='barrel_machiningV2:1+fidget_piston_designV2:1'),
    )
    ui().selectEntity = Mock(return_value=SimpleNamespace(entity=through_manufacture))
    assert fusion_part.pick_body('Select the part body') == {
        'token': 'tok-design', 'name': 'Body1', 'path': 'fidget_piston_designV2:1', 'visible': True,
    }


def test_esc_is_no_pick(design):
    ui().selectEntity = Mock(side_effect=RuntimeError('3 : selection aborted'))
    assert fusion_part.pick_body('Select the stock body') is None


def test_a_second_pick_while_one_waits_is_refused_and_the_first_still_answers(design):
    body = SimpleNamespace(
        entityToken='tok-1', name='Body1', assemblyContext=None, nativeObject=None, isVisible=True,
    )
    refused = []

    def click(prompt, _filter):
        # The palette asks for another pick while Fusion is still in this prompt.
        with pytest.raises(ValueError, match='already waiting'):
            fusion_part.pick_body('Select the stock body')
        refused.append(prompt)
        return SimpleNamespace(entity=body)

    ui().selectEntity = Mock(side_effect=click)
    assert fusion_part.pick_body('Select the part body')['token'] == 'tok-1'
    assert refused == ['Select the part body']
    # Once it has answered, the next pick opens.
    assert fusion_part.pick_body('Select the stock body')['token'] == 'tok-1'


def test_cancel_ends_the_waiting_pick_as_esc_does(design):
    ui().terminateActiveCommand = Mock()

    def wait(_prompt, _filter):
        assert fusion_part.cancel_pick() is True
        raise RuntimeError('3 : selection aborted')

    ui().selectEntity = Mock(side_effect=wait)
    assert fusion_part.pick_body('Select the part body') is None
    ui().terminateActiveCommand.assert_called_once_with()


def test_cancel_with_no_pick_waiting_ends_no_command_of_the_users(design):
    ui().terminateActiveCommand = Mock()
    assert fusion_part.cancel_pick() is False
    ui().terminateActiveCommand.assert_not_called()


def test_settings_starts_on_the_only_body_and_stops_looking_at_the_second(design, monkeypatch):
    core.Application.get.return_value.activeDocument = SimpleNamespace(name='Bike Clamp')
    monkeypatch.setattr(fusion_part, 'selected_body_token', lambda: None)
    blade = SimpleNamespace(entityToken='tok-1', name='Body1', assemblyContext=None, isVisible=True)
    vise = SimpleNamespace(entityToken='tok-2', name='Vise', assemblyContext=None, isVisible=True)
    seen = []

    def bodies(_design):
        for body in [blade, vise, *[SimpleNamespace(name=f'Frame {i}') for i in range(5000)]]:
            seen.append(body)
            yield body

    monkeypatch.setattr(fusion_part, '_each_solid_body', bodies)
    # Several bodies: none to start on, and the machine model's thousands of bodies never read.
    assert fusion_part.preselected_body() == {'document': 'Bike Clamp', 'bodies': []}
    assert len(seen) == 2
    monkeypatch.setattr(fusion_part, '_each_solid_body', lambda _design: iter([blade]))
    assert fusion_part.preselected_body()['bodies'] == [
        {'token': 'tok-1', 'name': 'Body1', 'path': 'Bladev2', 'visible': True},
    ]


def test_settings_starts_on_the_body_selected_in_fusion(design, monkeypatch):
    core.Application.get.return_value.activeDocument = SimpleNamespace(name='Bike Clamp')
    vise = SimpleNamespace(entityToken='tok-2', name='Vise', assemblyContext=None, isVisible=True)
    monkeypatch.setattr(fusion_part, 'selected_body_token', lambda: 'tok-2')
    design.findEntityByToken = lambda token: [vise] if token == 'tok-2' else []
    assert fusion_part.preselected_body()['bodies'][0]['name'] == 'Vise'
