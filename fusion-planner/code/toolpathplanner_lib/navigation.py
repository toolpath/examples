"""How the user moves the view in Fusion, in the palette's 3D view's words.

Fusion keeps it in Preferences > General: the pan, zoom and orbit shortcuts (one of six CAD
schemes), constrained or free orbit, and whether the wheel's zoom is reversed. The palette's view
follows them, so the part turns the same way in both windows. Pure: the values come in as the
numbers Fusion's API answers (`adsk.core.PanZoomOrbitShortcuts`, `adsk.core.DefaultOrbits`).
"""

from __future__ import annotations

# adsk.core.PanZoomOrbitShortcuts, in order, as @toolpath/viewer names its control schemes.
_SCHEMES = ('fusion', 'alias', 'inventor', 'solidworks', 'tinkercad', 'powermill')

# adsk.core.DefaultOrbits
_FREE_ORBIT = 1


def navigation_of(shortcuts: int, default_orbit: int, zoom_reversed: bool) -> dict:
    """The view's controls for Fusion's preference values; Fusion's own scheme for one not known."""
    scheme = _SCHEMES[shortcuts] if 0 <= shortcuts < len(_SCHEMES) else 'fusion'
    return {
        'controls': scheme,
        'freeOrbit': default_orbit == _FREE_ORBIT,
        'zoomReversed': bool(zoom_reversed),
    }


def read_navigation() -> dict:
    """The current user's, read from Fusion."""
    import adsk.core

    prefs = adsk.core.Application.get().preferences.generalPreferences
    return navigation_of(prefs.panZoomOrbitShortcuts, prefs.defaultOrbit, prefs.isZoomDirectionReversed)
