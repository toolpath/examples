"""Whether the palette is too small to use, apart from Fusion."""

from __future__ import annotations


def width_for(
    mode: str, current: int, wide_kept: int | None, narrow: int, wide: int
) -> tuple[int | None, int | None]:
    """The width to give the palette for a step, or None to leave it, and the wide width to keep.

    `narrow` (Settings) shrinks a wider palette to `narrow`, keeping the width it had, which `wide`
    (Plan, Review) goes back to; else to `wide`. A palette already as narrow, or as wide, is left
    as the user has it.
    """
    if mode == 'narrow':
        return (None, wide_kept) if current <= narrow else (narrow, current)
    target = wide_kept or wide
    return (None, wide_kept) if current >= target else (target, wide_kept)


def screen_in_palette_units(
    palette_left: int, palette_width: int, where: dict | None
) -> tuple[float, float] | None:
    """The screen the palette is on, as (left, width) in the palette's own units, from what its
    page says: `screenLeft`, `screenWidth` (the screen's usable area), `windowLeft`, `windowWidth`
    (the page's window), in the page's units. Measured from the window, so the two need not share an
    origin or a scale (Windows display scaling). None where the page couldn't say."""
    if not where:
        return None
    try:
        screen_left = float(where['screenLeft'])
        screen_width = float(where['screenWidth'])
        window_left = float(where['windowLeft'])
        window_width = float(where['windowWidth'])
    except (KeyError, TypeError, ValueError):
        return None
    if screen_width <= 0 or window_width <= 0 or palette_width <= 0:
        return None
    scale = palette_width / window_width
    return palette_left - (window_left - screen_left) * scale, screen_width * scale


def placed_left(left: int, width: int, new_width: int, screen_left: float, screen_width: float) -> int:
    """Where the palette's left side goes as it changes width: the side nearer its screen's edge
    stays put (a palette on the right of the screen grows and shrinks leftward), and it is kept on
    the screen where it fits."""
    screen_right = screen_left + screen_width
    on_right = left + width / 2 > screen_left + screen_width / 2
    new_left = left + width - new_width if on_right else left
    new_left = min(new_left, screen_right - new_width)
    return round(max(new_left, screen_left))


def squashed(width: int, height: int, min_width: int, min_height: int) -> bool:
    """Whether a palette this size can't be used: narrower or shorter than its minimum, as Fusion
    leaves one docked to a sliver."""
    return width < min_width or height < min_height
