"""Loading into the user's own setups again leaves one set of frame folders: a load takes out what an
earlier one made there, its operations and the frame folders they emptied, and never a folder the
user made or one holding the user's own operations; a folder the earlier load made that still holds
the user's operations is the new load's too (`fusion_part._clear_generated`, `_into_folders`)."""

from __future__ import annotations

import itertools
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from toolpathplanner_tests.mock_adsk import MockCollection, setup_adsk_modules


@pytest.fixture
def fusion_part():
    """fusion_part, imported here, not at collection, as test_fusion_previews imports it."""
    if 'adsk.core' not in sys.modules:
        adsk, _, _ = setup_adsk_modules()
        # The vendored importer, which fusion_part imports, needs adsk.cam: no call here reaches it.
        adsk.cam = sys.modules['adsk.cam'] = Mock()
    from toolpathplanner_lib import fusion_part as module
    return module


class Attributes:
    def __init__(self):
        self.values = {}

    def add(self, group, name, value):
        self.values[(group, name)] = value
        return value

    def itemByName(self, group, name):
        return self.values.get((group, name))


class Op:
    """An operation, in its setup or a folder of it (`place`)."""

    def __init__(self, setup, name):
        self.setup, self.name, self.place = setup, name, setup
        self.attributes = Attributes()
        self.operationId = name
        self.strategy = 'face'
        self.strategy = 'face'

    def moveInto(self, folder):
        self.place = folder
        return True

    def moveAfter(self, item):
        return True

    def deleteMe(self):
        self.setup.ops.remove(self)
        return True


class Folder:
    def __init__(self, setup, name):
        self.setup, self.name = setup, name
        self.attributes = Attributes()
        self.folders = MockCollection()

    @property
    def children(self):
        return MockCollection(op for op in self.setup.ops if op.place is self)

    def moveAfter(self, item):
        return True

    def deleteMe(self):
        self.setup.folder_list.remove(self)
        return True


class Folders(MockCollection):
    """A setup's top folders (`CAMFolders`), which adds one."""

    def __init__(self, setup):
        super().__init__()
        self.setup = setup

    def addFolder(self, name):
        folder = Folder(self.setup, name)
        self.add(folder)
        return folder


_setup_ids = itertools.count(7)


class Setup:
    def __init__(self, name):
        self.name = name
        self.operationId = next(_setup_ids)
        self.ops: list = []
        self.folders = Folders(self)

    @property
    def folder_list(self):
        return self.folders._items

    def _add_folder(self, name):
        return self.folders.addFolder(name)

    @property
    def allOperations(self):
        return MockCollection(self.ops)

    def made(self, *names):
        """Operations an import made in it, in order."""
        ops = [Op(self, name) for name in names]
        self.ops.extend(ops)
        return ops

    def named(self, name):
        return [folder for folder in self.folder_list if folder.name == name]


def design():
    groups = SimpleNamespace(count=0, item=lambda i: None)
    return SimpleNamespace(rootComponent=SimpleNamespace(customGraphicsGroups=groups))


def load(fusion_part, setup, plan_id):
    """A load into the user's `setup`, as `load_cam` makes it: what an earlier load put there taken
    out, the import's operations made (the top, the side in Frame 2, the top again), laid in their
    folders, and marked as the load's."""
    fusion_part._clear_generated(design(), [setup])
    before = {setup.operationId: {op.operationId for op in setup.ops}}
    ops = setup.made(f'{plan_id} top', f'{plan_id} side', f'{plan_id} top again')
    fusion_part._into_folders(setup, ops, [None, 'Frame 2', None])
    fusion_part._mark_generated([setup], before, plan_id)
    return ops


def test_loading_again_leaves_one_set_of_frame_folders(fusion_part):
    setup = Setup('Op1')
    load(fusion_part, setup, 'p1')
    load(fusion_part, setup, 'p2')
    load(fusion_part, setup, 'p3')
    assert [folder.name for folder in setup.folder_list] == ['Frame 2']
    assert [op.name for op in setup.named('Frame 2')[0].children] == ['p3 side']
    assert [op.name for op in setup.ops] == ['p3 top', 'p3 side', 'p3 top again']


def test_the_users_own_folders_and_operations_stay(fusion_part):
    setup = Setup('Op1')
    mine = setup.made('my drill')[0]
    empty = setup._add_folder('Frame 2')
    load(fusion_part, setup, 'p1')
    load(fusion_part, setup, 'p2')
    # The user's empty folder, though named as a frame's, stays; the load's own is one more.
    assert empty in setup.folder_list
    assert len(setup.named('Frame 2')) == 2
    assert mine in setup.ops and mine.place is setup


def test_a_load_folder_holding_the_users_operation_stays_and_is_used_again(fusion_part):
    setup = Setup('Op1')
    load(fusion_part, setup, 'p1')
    frame = setup.named('Frame 2')[0]
    mine = setup.made('my chamfer')[0]
    mine.moveInto(frame)
    load(fusion_part, setup, 'p2')
    assert setup.named('Frame 2') == [frame]
    assert [op.name for op in frame.children] == ['my chamfer', 'p2 side']


def test_two_of_your_setups_named_alike_each_lay_out_their_own_operations(fusion_part):
    # The importer fills each export setup's own stated setup (`fusion.stated_for`); its summary
    # row names it, and both are named "Op1".
    top, side = Setup('Op1'), Setup('Op1')
    up, east = [0, 0, 1], [1, 0, 0]
    stated = [{'planned': up, 'name': 'Op1', 'wcs': None, 'setup': top},
              {'planned': east, 'name': 'Op1', 'wcs': None, 'setup': side}]
    job = {'setups': [{'process': 'Milling', 'direction': up}, {'process': 'Milling', 'direction': east}],
           'actions': []}
    before = {top.operationId: set(), side.operationId: set()}
    top.made('top face')
    side.made('side face')
    summary = [{'setup': 'Setup 1', 'passes': [], 'fusion_setup': 'Op1'},
               {'setup': 'Setup 2', 'passes': [], 'fusion_setup': 'Op1'}]
    made = fusion_part._lay_out(design(), job, summary, {}, stated, before)
    assert [op.name for op in made] == ['top face', 'side face']
