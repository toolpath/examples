"""Which page the palette loads: the built React app, or, where it hasn't been built yet (a fresh
clone: `app/dist/` is gitignored), a static page that says how to build it.

No `adsk` imports: importable under pytest as-is.
"""

from __future__ import annotations

import os
import urllib.parse

# The placeholder's file, beside the palette command's code.
NOT_BUILT = os.path.join('code', 'toolpathplanner_commands', 'commandPalette', 'resources',
                         'not_built.html')


def built_page(addin_root: str) -> str:
    return os.path.join(addin_root, 'app', 'dist', 'index.html')


def is_built(addin_root: str) -> bool:
    return os.path.isfile(built_page(addin_root))


def build_folder(addin_root: str) -> str:
    """Where the build commands run: the pnpm workspace above the add-in (the examples repo), else
    the add-in's own folder."""
    parent = os.path.dirname(os.path.abspath(addin_root))
    if os.path.isfile(os.path.join(parent, 'pnpm-workspace.yaml')):
        return parent
    return os.path.abspath(addin_root)


def file_url(path: str, query: dict[str, str]) -> str:
    """A `file:///` URL Fusion's palette can load, on macOS and Windows."""
    return ('file:///' + os.path.abspath(path).replace('\\', '/').lstrip('/')
            + '?' + urllib.parse.urlencode(query))


def palette_url(addin_root: str, theme: str) -> str:
    """The built app with Fusion's theme; until it is built, the page saying how, with the folder
    to build in."""
    if is_built(addin_root):
        return file_url(built_page(addin_root), {'theme': theme})
    return file_url(os.path.join(addin_root, NOT_BUILT),
                    {'theme': theme, 'folder': build_folder(addin_root)})


def showing_not_built(url: str) -> bool:
    return 'not_built.html' in url
