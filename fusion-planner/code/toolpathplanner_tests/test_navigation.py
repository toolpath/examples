"""Fusion's navigation preferences, as the palette's 3D view takes them."""

from __future__ import annotations

import pytest

from toolpathplanner_lib.navigation import navigation_of


@pytest.mark.parametrize(
    ('shortcuts', 'scheme'),
    [(0, 'fusion'), (1, 'alias'), (2, 'inventor'), (3, 'solidworks'), (4, 'tinkercad'), (5, 'powermill')],
)
def test_each_fusion_scheme_names_the_viewers(shortcuts, scheme):
    assert navigation_of(shortcuts, 1, False)['controls'] == scheme


def test_a_scheme_fusion_adds_later_falls_back_to_fusions_own():
    assert navigation_of(9, 1, False)['controls'] == 'fusion'


def test_orbit_and_zoom_direction_carry_over():
    assert navigation_of(3, 1, True) == {'controls': 'solidworks', 'freeOrbit': True, 'zoomReversed': True}
    assert navigation_of(0, 0, False) == {'controls': 'fusion', 'freeOrbit': False, 'zoomReversed': False}
