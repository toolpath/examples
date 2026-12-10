"""The toolbar button brings back a palette left too small to see."""

from __future__ import annotations

from toolpathplanner_lib.palette_size import placed_left, screen_in_palette_units, squashed, width_for


def test_a_palette_docked_to_a_sliver_is_squashed():
    assert squashed(22, 266, 480, 360) is True


def test_a_palette_short_of_its_minimum_height_is_squashed():
    assert squashed(1000, 100, 480, 360) is True


def test_a_palette_at_or_over_its_minimum_is_left_where_it_is():
    assert squashed(480, 360, 480, 360) is False
    assert squashed(1000, 700, 480, 360) is False


# Settings narrow, Plan and Review wide (Paul, 2026-12-08).

def test_settings_shrinks_a_wide_palette_and_keeps_its_width_for_plan():
    assert width_for('narrow', 1000, None, 400, 1000) == (400, 1000)
    assert width_for('narrow', 1240, 1000, 400, 1000) == (400, 1240)


def test_settings_leaves_a_palette_already_narrow():
    assert width_for('narrow', 400, None, 400, 1000) == (None, None)


def test_plan_widens_to_the_width_kept_else_the_default():
    assert width_for('wide', 400, 1240, 400, 1000) == (1240, 1240)
    assert width_for('wide', 400, None, 400, 1000) == (1000, None)


def test_plan_leaves_a_palette_already_wide_enough():
    assert width_for('wide', 1300, None, 400, 1000) == (None, None)


# Growing and shrinking where it is: the side nearer the screen's edge stays (Paul, 2026-12-08).
SCREEN = (0, 1728)


def test_a_palette_on_the_left_grows_rightward():
    assert placed_left(200, 400, 1000, *SCREEN) == 200


def test_a_palette_on_the_right_grows_leftward_and_shrinks_back_rightward():
    assert placed_left(1300, 400, 1000, *SCREEN) == 700
    assert placed_left(700, 1000, 400, *SCREEN) == 1300


def test_a_palette_is_kept_on_its_screen():
    # Left of centre but too near the right edge to grow 600 px there.
    assert placed_left(800, 100, 1000, *SCREEN) == 728
    # Too wide for the screen: its left side at the screen's.
    assert placed_left(100, 400, 2000, *SCREEN) == 0


def test_a_second_screen_to_the_left_has_negative_coordinates():
    assert placed_left(-500, 400, 1000, -1920, 1920) == -1100


def test_the_screen_is_measured_from_the_window_in_the_palettes_units():
    # Page and palette agree: the screen is where the page says.
    where = {'screenLeft': 0, 'screenWidth': 1728, 'windowLeft': 200, 'windowWidth': 400}
    assert screen_in_palette_units(200, 400, where) == (0, 1728)
    # Windows at 150 %: the palette counts device pixels, the page CSS pixels.
    where = {'screenLeft': 0, 'screenWidth': 1280, 'windowLeft': 200, 'windowWidth': 400}
    assert screen_in_palette_units(300, 600, where) == (0, 1920)


def test_no_screen_where_the_page_could_not_say():
    assert screen_in_palette_units(200, 400, None) is None
    assert screen_in_palette_units(200, 400, {'screenLeft': 0, 'screenWidth': 0, 'windowLeft': 0, 'windowWidth': 0}) is None
