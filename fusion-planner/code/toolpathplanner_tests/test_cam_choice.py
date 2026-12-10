import pytest

from toolpathplanner_lib.cam_choice import actions_kept


def _actions(*setups):
    return [{'setup': s, 'name': f'{s}.{i}'} for s in setups for i in range(3)]


def test_takes_out_by_setup_and_place_within_it_not_by_place_in_the_job():
    actions = _actions(0, 1)
    kept = actions_kept(actions, [[1, 0], [0, 2]])
    assert [a['name'] for a in kept] == ['0.0', '0.1', '1.1', '1.2']


def test_nothing_left_out_keeps_every_action_in_order():
    actions = _actions(0, 1)
    assert actions_kept(actions, []) == actions


def test_a_place_the_plan_lacks_is_refused_rather_than_ignored():
    with pytest.raises(ValueError, match='no operation 2.4'):
        actions_kept(_actions(0, 1), [[1, 3]])


def test_counts_places_per_setup_even_where_setups_interleave():
    actions = [{'setup': 0, 'name': 'a'}, {'setup': 1, 'name': 'b'}, {'setup': 0, 'name': 'c'}]
    assert [a['name'] for a in actions_kept(actions, [[0, 1]])] == ['a', 'b']
