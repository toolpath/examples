"""Loading in Fusion shows Fusion's toolpaths alone: the importer's previews of Toolpath's own
(ModuleWorks) toolpaths, drawn as custom graphics and shown on selection, are taken out after it
loads (Paul, 2026-12-09)."""

from __future__ import annotations

import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from toolpathplanner_tests.mock_adsk import setup_adsk_modules


@pytest.fixture
def fusion_part(monkeypatch):
    """fusion_part with a user interface of the test's own. Imported here, not at collection: another
    test file's adsk mocks bind fusion_part when it imports it first, and this one leaves them be."""
    if 'adsk.core' not in sys.modules:
        adsk, _, _ = setup_adsk_modules()
        # The vendored importer, which fusion_part imports, needs adsk.cam: no call here reaches it.
        adsk.cam = sys.modules['adsk.cam'] = Mock()
    from toolpathplanner_lib import fusion_part as module

    ui = Mock()
    app = SimpleNamespace(get=lambda: SimpleNamespace(userInterface=ui))
    monkeypatch.setattr(module, 'adsk', SimpleNamespace(core=SimpleNamespace(Application=app)))
    monkeypatch.setattr(sys, '_tp_preview_follower', None, raising=False)
    module.test_ui = ui
    return module


class Groups:
    def __init__(self, ids):
        self.items = [SimpleNamespace(id=each) for each in ids]
        for group in self.items:
            group.deleteMe = (lambda g: lambda: self.items.remove(g))(group)

    @property
    def count(self):
        return len(self.items)

    def item(self, i):
        return self.items[i]


def design_with(ids):
    return SimpleNamespace(rootComponent=SimpleNamespace(customGraphicsGroups=Groups(ids)))


def test_takes_out_every_preview_of_toolpaths_and_leaves_other_graphics(fusion_part):
    prefix = fusion_part.fusion.PREVIEW_PREFIX
    design = design_with([f'{prefix}11: Setup1 Face', 'regions overlay', f'{prefix}12: Setup2 Drill'])
    assert fusion_part._drop_previews(design) == 2
    assert [g.id for g in design.rootComponent.customGraphicsGroups.items] == ['regions overlay']


def test_unhooks_the_handler_that_shows_a_preview_on_selection(fusion_part):
    follower = object()
    sys._tp_preview_follower = follower
    event = fusion_part.test_ui.activeSelectionChanged
    fusion_part._drop_previews(design_with([]))
    event.remove.assert_called_once_with(follower)
    assert sys._tp_preview_follower is None
    # A second load, with nothing hooked, unhooks nothing.
    event.remove.reset_mock()
    fusion_part._drop_previews(design_with([]))
    event.remove.assert_not_called()
