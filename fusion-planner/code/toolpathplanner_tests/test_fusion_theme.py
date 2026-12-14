"""The palette is dark when Fusion is: Dark Blue, or Match device theme on a dark system."""

from __future__ import annotations

import subprocess

from toolpathplanner_lib.fusion_theme import MATCH_DEVICE_THEME, system_dark, theme_is_dark

DARK_BLUE = 1
LIGHT_GRAY = 0
CLASSIC = 2


def _never() -> bool:
    raise AssertionError('the system is asked only for Match device theme')


def test_dark_blue_is_dark_and_the_others_light_without_asking_the_system():
    assert theme_is_dark(DARK_BLUE, DARK_BLUE, _never) is True
    assert theme_is_dark(LIGHT_GRAY, DARK_BLUE, _never) is False
    assert theme_is_dark(CLASSIC, DARK_BLUE, _never) is False


def test_match_device_theme_is_the_systems():
    assert theme_is_dark(MATCH_DEVICE_THEME, DARK_BLUE, lambda: True) is True
    assert theme_is_dark(MATCH_DEVICE_THEME, DARK_BLUE, lambda: False) is False


def _answers(stdout: str, returncode: int = 0):
    asked: list = []

    def run(args, **_):
        asked.append(args)
        return subprocess.CompletedProcess(args, returncode, stdout=stdout, stderr='')

    return run, asked


def test_macos_is_dark_when_its_interface_style_says_dark():
    run, asked = _answers('Dark\n')
    assert system_dark('darwin', run) is True
    assert asked == [['defaults', 'read', '-g', 'AppleInterfaceStyle']]


def test_macos_is_light_when_it_has_no_interface_style():
    run, _ = _answers('', returncode=1)
    assert system_dark('darwin', run) is False


def test_the_system_is_light_where_asking_fails():
    def fails(*_args, **_kwargs):
        raise OSError('no defaults')

    assert system_dark('darwin', fails) is False
    assert system_dark('linux', fails) is False
