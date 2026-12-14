"""The palette's folders one to one in Fusion: which held folders the export bears out, the names
made setups take, and which operations go into each tilt's Fusion folder."""

from __future__ import annotations

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

setup_adsk_modules()

from toolpathplanner_lib.fusion_layout import holds_for, made_apart, member_slices, setup_names  # noqa: E402

UP, DOWN, SIDE = [0, 0, 1], [0, 0, -1], [1, 0, 0]
TILT = [0.5, 0, 0.8660254037844386]


def milling(z):
    return {'process': 'Milling', 'wcs': {'origin': [0, 0, 0], 'x_axis': [1, 0, 0], 'z_axis': z}}


SETUPS = [milling(DOWN), milling(UP), milling(TILT), milling(SIDE)]

HOLD = {
    'setups': [1, 2, 3], 'directions': [UP, TILT, SIDE], 'direction': UP, 'name': 'Op 20',
    'folders': [None, 'Tilt A', 'Side'],
}


def test_a_held_folder_whose_setups_are_where_it_stated_them_is_held():
    holds, notes = holds_for({'holds': [HOLD]}, SETUPS)
    assert holds == [{'setups': [1, 2, 3], 'direction': UP, 'name': 'Op 20', 'folders': [None, 'Tilt A', 'Side']}]
    assert notes == []


def test_a_held_folder_whose_setup_faces_elsewhere_in_the_plan_is_not_held_and_says_so():
    holds, notes = holds_for({'holds': [dict(HOLD, directions=[UP, SIDE, TILT])]}, SETUPS)
    assert holds == []
    assert notes == [
        "Op 20 is loaded as a setup per direction: Toolpath's plan doesn't have its setups where it stated them"
    ]


def test_a_held_folder_naming_a_setup_past_the_plan_or_a_turning_one_is_not_held():
    turned = SETUPS[:2] + [{'process': 'Turning', 'wcs': {'z_axis': TILT}}, milling(SIDE)]
    assert holds_for({'holds': [dict(HOLD, setups=[1, 2, 9])]}, SETUPS)[0] == []
    assert holds_for({'holds': [HOLD]}, turned)[0] == []


def test_no_layout_holds_nothing():
    assert holds_for(None, SETUPS) == ([], [])


def test_a_made_setup_takes_its_folders_name_only_where_it_faces_the_folders_way():
    layout = {'setupNames': ['Op 10', 'Op 20', 'Moved'], 'setupDirections': [DOWN, UP, SIDE]}
    assert setup_names(layout, SETUPS) == {0: 'Op 10', 1: 'Op 20'}


def row(kind, count):
    return {'kind': kind, 'operations': [{'name': f'op {k}'} for k in range(count)]}


def test_each_members_operations_follow_the_notes_heading_the_setup_in_member_order():
    members = [
        [row(None, 1), row('Roughing', 2), row('Finishing', 1)],
        [row('Drilling', 3)],
        [row(None, 1), row('Chamfer', 0)],
    ]
    assert member_slices(members) == [(2, 5), (5, 8), (8, 8)]


def test_a_load_into_the_users_setups_names_each_setup_it_made_beside_them_once():
    summary = [
        {'setup': 'Setup1', 'fusion_setup': 'Setup1'},
        {'setup': '1 +Z', 'fusion_setup': '1 +Z'},
        {'setup': '1 +Z', 'fusion_setup': '1 +Z'},
        {'setup': '2 +X', 'fusion_setup': '2 +X'},
    ]
    assert made_apart(summary, {'Setup1'}) == (
        'Made 1 +Z, 2 +X beside your setups: none of yours machines from their directions'
    )


def test_a_load_whose_every_setup_went_into_the_users_says_nothing():
    assert made_apart([{'setup': 'a', 'fusion_setup': 'Setup1'}], {'Setup1'}) is None
