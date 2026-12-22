"""The palette's folders one to one in Fusion: which of the plan's setups the export bears out,
the names made setups take, and which of a 3+2 setup's operations go into each frame's Fusion
folder, by the direction each pass's tool points from."""

from __future__ import annotations

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

setup_adsk_modules()

from toolpathplanner_lib.fusion_layout import (  # noqa: E402
    folder_of,
    made_apart,
    operation_folders,
    pass_folders,
    setups_for,
)

UP, DOWN, SIDE = [0, 0, 1], [0, 0, -1], [1, 0, 0]
TILT = [0.5, 0, 0.8660254037844386]


def frame(z):
    return {'origin': [0, 0, 0], 'x_axis': [1, 0, 0] if z != SIDE else [0, 1, 0], 'z_axis': z}


def milling(z):
    return {'process': 'Milling', 'wcs': frame(z)}


SETUPS = [milling(DOWN), milling(UP), milling(SIDE)]

# The 3+2 setup Op 20, held up, with frames tilted and to the side.
OP_20 = {
    'setup': 1, 'direction': UP, 'name': 'Op 20',
    'folders': [{'name': 'Frame 2', 'direction': TILT}, {'name': 'Frame 3', 'direction': SIDE}],
}


def test_a_setup_where_the_layout_stated_it_takes_its_name_and_its_frames_folders():
    laid, notes = setups_for({'setups': [{'setup': 0, 'direction': DOWN, 'name': 'Op 10', 'folders': []}, OP_20]},
                             SETUPS)
    assert laid == {
        0: {'name': 'Op 10', 'folders': []},
        1: {'name': 'Op 20', 'folders': [{'name': 'Frame 2', 'direction': TILT}, {'name': 'Frame 3', 'direction': SIDE}]},
    }
    assert notes == []


def test_a_3plus2_setup_facing_elsewhere_in_the_plan_is_not_laid_out_and_says_so():
    laid, notes = setups_for({'setups': [dict(OP_20, direction=SIDE)]}, SETUPS)
    assert laid == {}
    assert notes == [
        "Op 20 is loaded with its frames' operations in no folders: Toolpath's plan doesn't have it where it was stated"
    ]


def test_a_3_axis_setup_facing_elsewhere_keeps_the_importers_name_without_a_word():
    assert setups_for({'setups': [{'setup': 2, 'direction': UP, 'name': 'Moved', 'folders': []}]}, SETUPS) == ({}, [])


def test_a_setup_past_the_plan_or_a_turning_one_is_not_laid_out():
    turned = [SETUPS[0], {'process': 'Turning', 'wcs': frame(UP)}, SETUPS[2]]
    assert setups_for({'setups': [dict(OP_20, setup=9)]}, SETUPS)[0] == {}
    assert setups_for({'setups': [OP_20]}, turned)[0] == {}


def test_no_layout_lays_out_nothing():
    assert setups_for(None, SETUPS) == ({}, [])


def test_a_pass_goes_into_the_folder_its_tool_points_from_and_its_setups_own_direction_into_none():
    folders = OP_20['folders']
    assert folder_of(TILT, folders) == 'Frame 2'
    assert folder_of([0.0, 0.0, 1.0], folders) is None
    assert folder_of(DOWN, folders) is None


def test_each_pass_of_a_setup_goes_by_its_tool_frame_and_an_action_naming_none_by_its_setups():
    job = {
        'setups': SETUPS,
        'tool_frames': [{'frame': frame(UP)}, {'frame': frame(TILT)}, {'frame': frame(SIDE)}],
        'actions': [
            {'setup': 0},
            {'setup': 1, 'tool_frame': 0},
            {'setup': 1, 'tool_frame': 2},
            {'setup': 2, 'tool_frame': 2},
            {'setup': 1, 'tool_frame': 1},
            {'setup': 1},
        ],
    }
    assert pass_folders(job, 1, OP_20['folders']) == [None, 'Frame 3', 'Frame 2', None]
    assert pass_folders(job, 0, []) == [None]


def row(kind, count):
    return {'kind': kind, 'operations': [{'name': f'op {k}'} for k in range(count)]}


def test_each_operation_goes_in_its_passs_folder_after_the_notes_heading_the_setup():
    rows = [row(None, 1), row('Roughing', 2), row('Finishing', 1), row('Drilling', 0), row('Chamfer', 1)]
    assert operation_folders([(rows, [None, 'Frame 2', 'Frame 3', 'Frame 2'])]) == [
        None, None, None, 'Frame 2', 'Frame 2',
    ]


def test_two_setups_filling_one_fusion_setup_head_it_with_both_notes_then_take_their_passes_in_turn():
    first = [row(None, 1), row('Roughing', 2)]
    second = [row(None, 1), row('Drilling', 1)]
    assert operation_folders([(first, ['Frame 2']), (second, [None])]) == [None, None, 'Frame 2', 'Frame 2', None]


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
