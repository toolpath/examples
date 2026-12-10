"""Whether Fusion is dark, so the palette is too.

Fusion keeps its look in Preferences > General: Light Gray, Dark Blue, Classic, or Match device
theme. Only Dark Blue is dark; Match device theme is whatever the operating system is (as the
Toolpath add-in reads it, FusionTP's `theme_utils.py`). Fusion raises no event when it changes,
so the palette asks again every few seconds (`THEME_CHECK_S`).
"""

from __future__ import annotations

import subprocess
import sys
from typing import Callable

# How often the palette checks Fusion's theme: FusionTP's interval.
THEME_CHECK_S = 2.0

# adsk.core.UserInterfaceThemes' Match device theme, which the API names no constant for (FusionTP).
MATCH_DEVICE_THEME = 4


def theme_is_dark(theme: int, dark_blue: int, system_dark: Callable[[], bool]) -> bool:
    """Dark for Dark Blue, the system's for Match device theme, else light (Light Gray, Classic)."""
    if theme == dark_blue:
        return True
    if theme == MATCH_DEVICE_THEME:
        return system_dark()
    return False


def system_dark(platform: str = sys.platform, run: Callable[..., subprocess.CompletedProcess] = subprocess.run) -> bool:
    """Whether the operating system is in dark mode; light where it can't be told."""
    try:
        if platform == 'darwin':
            # "Dark" while dark; light has no such default, and `defaults` fails.
            out = run(['defaults', 'read', '-g', 'AppleInterfaceStyle'], capture_output=True, text=True, timeout=2)
            return out.stdout.strip().lower() == 'dark'
        if platform == 'win32':
            import winreg  # type: ignore[import-not-found]
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Themes\Personalize')
            try:
                value, _ = winreg.QueryValueEx(key, 'AppsUseLightTheme')
            finally:
                winreg.CloseKey(key)
            return value == 0
    except Exception:
        pass
    return False


def read_dark() -> bool:
    """Whether Fusion is dark now, read from its preferences (on the main thread)."""
    import adsk.core
    theme = adsk.core.Application.get().preferences.generalPreferences.userInterfaceTheme
    return theme_is_dark(theme, adsk.core.UserInterfaceThemes.DarkBlueUserInterfaceTheme, system_dark)
